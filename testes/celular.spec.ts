// Gravar o celular Android pelo cabo: o que dá para testar
// sem o aparelho plugado. A lista do adb é lida de um arquivo (LUNETA_ADB_TESTE), trocado no meio
// do teste para simular ligar o cabo e autorizar o computador. A gravação de verdade com o scrcpy
// fica para o teste com o celular (ver docs/relatorios).
import { expect, test } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { avisoDoCelular, gravaSomDoCelular, lerListaAdb } from '../src/shared/aparelhos'
import { FFMPEG, abrirLuneta, inspecionar, type Ambiente } from './preparar'

const VAZIA = 'List of devices attached\r\n\r\n'
const SEM_AUTORIZACAO = 'List of devices attached\r\nZY22K9ABCD             unauthorized usb:1-4 transport_id:3\r\n\r\n'
const PRONTO = 'List of devices attached\r\nZY22K9ABCD             device usb:1-4 product:cancunf_g model:moto_g54_5G device:cancunf transport_id:3\r\n\r\n'

test.describe('lista do adb (sem abrir o app)', () => {
  test('lê a lista: vazia, sem autorização, pronto; deixa de fora rede e emulador', () => {
    expect(lerListaAdb(VAZIA)).toEqual([])
    expect(lerListaAdb('* daemon not running; starting now at tcp:5037\n* daemon started successfully\n' + VAZIA)).toEqual([])
    expect(lerListaAdb(SEM_AUTORIZACAO)).toEqual([{ serial: 'ZY22K9ABCD', nome: 'ZY22K9ABCD', situacao: 'sem-autorizacao' }])
    expect(lerListaAdb(PRONTO)).toEqual([{ serial: 'ZY22K9ABCD', nome: 'moto g54 5G', situacao: 'pronto' }])
    expect(lerListaAdb('List of devices attached\n192.168.0.7:5555 device product:x model:Pixel_7 transport_id:1\nemulator-5554 device\nR58N offline usb:1-1\n'))
      .toEqual([{ serial: 'R58N', nome: 'R58N', situacao: 'desconectado' }])
    expect(lerListaAdb('List of devices attached\nABC123 no permissions (user in plugdev group; are your udev rules wrong?); see [http://developer.android.com/tools/device.html]\n'))
      .toEqual([{ serial: 'ABC123', nome: 'ABC123', situacao: 'sem-permissao' }])
  })

  test('o som do celular só grava do Android 11 em diante, e o aviso diz isso', () => {
    expect(gravaSomDoCelular('10')).toBe(false)
    expect(gravaSomDoCelular('11')).toBe(true)
    expect(gravaSomDoCelular('14')).toBe(true)
    expect(gravaSomDoCelular(null)).toBe(false)
    expect(avisoDoCelular(null).titulo).toBe('Nenhum celular encontrado')
    expect(avisoDoCelular(null).detalhe).toContain('depuração USB')
    expect(avisoDoCelular({ serial: 'a', nome: 'a', situacao: 'sem-autorizacao' }).titulo).toContain('Permitir')
    expect(avisoDoCelular({ serial: 'a', nome: 'a', situacao: 'pronto', android: '10' }).detalhe).toContain('não é gravado')
    expect(avisoDoCelular({ serial: 'a', nome: 'a', situacao: 'pronto', android: '13' }).detalhe).toContain('som do celular também')
  })
})

test.describe('tela inicial', () => {
  test.describe.configure({ mode: 'serial' })
  let amb: Ambiente
  let pastaAdb: string
  let listaAdb: string
  test.beforeAll(async () => {
    pastaAdb = mkdtempSync(join(tmpdir(), 'luneta-adb-'))
    listaAdb = join(pastaAdb, 'adb-devices.txt')
    writeFileSync(listaAdb, VAZIA)
    amb = await abrirLuneta(undefined, { env: { LUNETA_ADB_TESTE: listaAdb } })
  })
  test.afterAll(async () => {
    await amb?.fechar()
    rmSync(pastaAdb, { recursive: true, force: true })
  })

  test('sem celular: mostra os passos da depuração USB e não começa a gravar', async () => {
    const { janela } = amb
    const fontes = janela.getByRole('region', { name: 'O que gravar' })
    // A escolha Tela do computador / Celular fica à vista no alto das fontes; o botão grande diz o que vai gravar.
    await fontes.getByRole('radio', { name: 'Celular' }).click()
    await expect(fontes.getByRole('radio', { name: 'Celular' })).toHaveAttribute('aria-checked', 'true')
    await expect(janela.getByRole('button', { name: /Gravar o celular/ })).toBeVisible()
    await expect(fontes.getByText('Nenhum celular encontrado')).toBeVisible()
    const passos = fontes.getByRole('list', { name: 'Como ativar a depuração USB' })
    await expect(passos.getByRole('listitem')).toHaveCount(3)
    await expect(passos).toContainText('Depuração USB')
    await fontes.screenshot({ path: join(tmpdir(), 'luneta-celular-sem.png') })
    // O som do sistema vira o som do celular (sem chave: vem junto com a tela do celular).
    await expect(fontes.getByText('Som do celular')).toBeVisible()
    await expect(fontes.getByRole('switch', { name: 'Gravar som do sistema' })).toHaveCount(0)

    await janela.getByRole('button', { name: /Gravar o celular/ }).click()
    await expect(janela.getByRole('alert')).toContainText('Nenhum celular encontrado')
    // Não minimizou nem começou nada: a tela inicial continua ali.
    await expect(janela.getByRole('button', { name: /Gravar o celular/ })).toBeEnabled()
  })

  test('ligou o cabo: pede para tocar em Permitir; autorizou: fica pronto, com o nome do celular', async () => {
    const { janela } = amb
    const fontes = janela.getByRole('region', { name: 'O que gravar' })
    writeFileSync(listaAdb, SEM_AUTORIZACAO)
    await expect(fontes.getByText('Toque em "Permitir" no celular')).toBeVisible({ timeout: 6000 })
    await expect(fontes.getByRole('list', { name: 'Como ativar a depuração USB' })).toHaveCount(0)

    writeFileSync(listaAdb, PRONTO)
    await expect(fontes.getByText('Pronto para gravar')).toBeVisible({ timeout: 6000 })
    await expect(fontes.getByText('moto g54 5G')).toBeVisible()
    await expect(fontes.getByText('Gravado junto com a tela do celular')).toBeVisible()
    // Gravar: antes, o cartão de preparo; Esc cancela sem gravar.
    await janela.getByRole('button', { name: /Gravar o celular/ }).click()
    const preparo = janela.getByRole('dialog', { name: 'Gravar moto g54 5G' })
    await expect(preparo).toBeVisible()
    await expect(preparo.getByRole('button', { name: 'Começar a gravar' })).toBeFocused()
    await expect(preparo).toContainText('Desbloqueie o celular')
    await janela.waitForTimeout(600) // a animação de entrada termina
    await janela.screenshot({ path: join(tmpdir(), 'luneta-celular-preparo.png') })
    await janela.keyboard.press('Escape')
    await expect(preparo).toBeHidden()
    if (await janela.getByRole('alert').count()) await janela.getByRole('alert').getByRole('button').first().click()
    await fontes.screenshot({ path: join(tmpdir(), 'luneta-celular-pronto.png') })
  })

  test('a escolha fica guardada e "Tela do computador" volta para a tela', async () => {
    const { janela } = amb
    await janela.reload()
    const fontes = janela.getByRole('region', { name: 'O que gravar' })
    await expect(fontes.getByText('moto g54 5G')).toBeVisible({ timeout: 6000 })
    await fontes.getByRole('radio', { name: 'Tela do computador' }).click()
    await expect(fontes.getByText('Inteira, onde o cursor estiver')).toBeVisible()
    await expect(fontes.getByRole('switch', { name: 'Gravar som do sistema' })).toHaveCount(1)
  })
})

test.describe('editor com uma gravação do celular', () => {
  test.describe.configure({ mode: 'serial' })
  let amb: Ambiente
  test.beforeAll(async () => { amb = await abrirLuneta(undefined, { celular: true }) })
  test.afterAll(async () => { await amb?.fechar() })

  /** Cor da prévia num ponto (fração da largura e da altura). */
  async function cor(fx: number, fy: number): Promise<number[]> {
    return amb.janela.evaluate(([fx, fy]) => {
      const c = document.querySelector<HTMLCanvasElement>('canvas.previa')!
      return [...c.getContext('2d')!.getImageData(Math.round(fx * (c.width - 1)), Math.round(fy * (c.height - 1)), 1, 1).data].slice(0, 3)
    }, [fx, fy])
  }

  test('abre com a moldura do aparelho, sem a aba Cursor e com o volume "Som do celular"', async () => {
    const { janela } = amb
    await janela.locator('.cartao-video').click()
    await janela.locator('canvas.previa').waitFor()
    await expect(janela.getByRole('tab', { name: 'Aparelho' })).toBeVisible()
    await expect(janela.getByRole('tab', { name: 'Cursor' })).toHaveCount(0)
    await expect(janela.getByRole('slider', { name: 'Volume: Som do celular' })).toHaveValue('1')
    await expect(janela.locator('.info-transporte')).toContainText('0 cliques')
    // A fita de miniaturas vem do ffmpeg (por fora da prévia) e fica guardada na pasta.
    await expect(janela.locator('.fita img')).toHaveCount(14, { timeout: 15_000 })
    expect(existsSync(join(amb.gravacao, 'fita.json'))).toBe(true)

    await janela.getByRole('tab', { name: 'Aparelho' }).click()
    const molduras = janela.getByRole('radiogroup', { name: 'Moldura do celular' })
    await expect(molduras.getByRole('radio', { name: 'Preta' })).toHaveAttribute('aria-checked', 'true')

    // 16:9: o celular em pé fica inteiro no meio, com fundo dos lados. Na borda da moldura (logo
    // fora da tela, na altura do meio) a cor é a do corpo preto do aparelho.
    const borda = await janela.evaluate(() => {
      const c = document.querySelector<HTMLCanvasElement>('canvas.previa')!
      // Tela 540×1200 no 16:9: margem de 7% da largura em volta; a moldura soma 3,4% da largura da tela
      // de cada lado: aro de metal (0,9%) por fora e vidro preto (2,5%) até a tela.
      const m = 0.07 * c.width, b = 0.034, aro = 0.009
      const escala = Math.min((c.width - 2 * m) / (540 * (1 + 2 * b)), (c.height - 2 * m) / (1200 + 2 * b * 540))
      const cw = 540 * escala, tela = (c.width - cw) / 2
      return { x: (tela - ((b - aro) / 2) * cw) / c.width, aro: (tela - (b - aro / 2) * cw) / c.width }
    })
    await janela.locator('canvas.previa').screenshot({ path: join(tmpdir(), 'luneta-celular-moldura.png') })
    // Vidro preto em volta da tela; aro de metal escuro (titânio preto).
    await expect.poll(async () => Math.max(...(await cor(borda.x, 0.5))), { timeout: 5000 }).toBeLessThan(40)
    await expect.poll(async () => Math.max(...(await cor(borda.aro, 0.5))), { timeout: 5000 }).toBeLessThan(140)

    // Branca: o aro fica claro (prata) e o vidro continua preto, como no aparelho. Sem moldura: vira o fundo.
    await molduras.getByRole('radio', { name: 'Branca' }).click()
    await expect.poll(async () => Math.min(...(await cor(borda.aro, 0.5))), { timeout: 5000 }).toBeGreaterThan(150)
    expect(Math.max(...(await cor(borda.x, 0.5)))).toBeLessThan(40)
    // Mudanças em menos de 0,4 s viram uma etapa só do desfazer: espera para serem duas.
    await janela.waitForTimeout(500)
    await molduras.getByRole('radio', { name: 'Sem moldura' }).click()
    await expect.poll(async () => {
      const [r, g, b] = await cor(borda.x, 0.5)
      return Math.max(r, g, b) > 40 && Math.min(r, g, b) < 200
    }, { timeout: 5000 }).toBe(true)
    await janela.keyboard.press('Control+Z')
    await expect(molduras.getByRole('radio', { name: 'Branca' })).toHaveAttribute('aria-checked', 'true')
  })

  test('no 9:16 o celular aparece inteiro (não é cortado em cima e embaixo)', async () => {
    const { janela } = amb
    await janela.getByRole('radio', { name: /9:16/ }).first().click()
    // O guia de área segura (ligado no 9:16) pinta a faixa de cima; desliga para olhar a moldura.
    const guia = janela.locator('button.guia')
    if ((await guia.getAttribute('aria-pressed')) === 'true') await guia.click()
    // No vertical a moldura tem de aparecer em cima, dentro do quadro (o vidro preto no alto do aparelho).
    await expect.poll(async () => {
      const topo = await janela.evaluate(() => {
        const c = document.querySelector<HTMLCanvasElement>('canvas.previa')!
        const ctx = c.getContext('2d')!
        // Desce um pouco à esquerda do meio (fora do furo da câmera) até achar o vidro preto.
        for (let y = 0; y < c.height / 3; y++) {
          const [r, g, b] = ctx.getImageData(Math.round(c.width * 0.4), y, 1, 1).data
          if (Math.max(r, g, b) < 25) return y / c.height
        }
        return -1
      })
      return topo > 0.01 && topo < 0.2
    }, { timeout: 5000 }).toBe(true)
  })
})

test.describe('montagem da gravação do celular (sem o aparelho)', () => {
  let amb: Ambiente | undefined
  test.afterAll(async () => { await amb?.fechar() })

  // O scrcpy deixa um celular.mkv (vídeo em pé + som do celular). Uma gravação interrompida no
  // meio passa pela mesma montagem de quando se para normalmente: o .mkv vira gravacao.mp4 e
  // celular-som.m4a, o microfone fica alinhado e o projeto ganha o tamanho do celular.
  test('o .mkv do scrcpy vira o vídeo, o som do celular e o projeto, com o microfone junto', async () => {
    const pasta = mkdtempSync(join(tmpdir(), 'luneta-teste-'))
    const dir = join(pasta, 'Documentos', 'Luneta', 'Gravações', '2026-01-16_09-00-00')
    mkdirSync(dir, { recursive: true })
    const ff = (args: string[]): void => { execFileSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y', ...args]) }
    ff(['-f', 'lavfi', '-i', 'testsrc2=size=540x1200:rate=30:duration=4', '-f', 'lavfi', '-i', 'sine=frequency=660:duration=4',
      '-c:v', 'libopenh264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', join(dir, 'celular.mkv')])
    ff(['-f', 'lavfi', '-i', 'sine=frequency=440:duration=4.2', '-c:a', 'aac', join(dir, 'audio.m4a')])
    writeFileSync(join(dir, 'gravando.json'), JSON.stringify({
      versao: 2, criadoEm: '2026-01-16T12:00:00.000Z', tela: { x: 0, y: 0, largura: 0, altura: 0 }, encoder: 'libopenh264',
      timeOrigin: 0, microfone: 'Microfone de teste', nomeCamera: null, sistemaInicioEpoch: null,
      celular: { serial: 'ZY22K9ABCD', nome: 'moto g54 5G', android: '14' },
      trechos: [{ sufixo: '', inicio: 1000, audioInicio: 850, cameraInicio: null, fim: null }], pids: []
    }))
    amb = await abrirLuneta(pasta)
    await expect.poll(() => existsSync(join(dir, 'projeto.json')), { timeout: 60_000 }).toBe(true)
    const projeto = JSON.parse(readFileSync(join(dir, 'projeto.json'), 'utf8'))
    expect(projeto.tela).toEqual({ x: 0, y: 0, largura: 540, altura: 1200 })
    expect(projeto.celular).toEqual({ nome: 'moto g54 5G', android: '14' })
    expect(projeto.eventos).toEqual([])
    expect(projeto.sistema).toEqual({ arquivo: 'celular-som.m4a', inicioMs: 0 })
    // O microfone começou 150 ms antes do 1º quadro (menos os 50 ms do buffer dele).
    expect(projeto.audio).toMatchObject({ arquivo: 'audio.m4a', inicioMs: -200 })
    expect(projeto.recuperada).toBe(true)
    expect(existsSync(join(dir, 'celular.mkv'))).toBe(false)
    const video = inspecionar(join(dir, 'gravacao.mp4'))
    expect([video.largura, video.altura, video.temAudio]).toEqual([540, 1200, false])
    expect(video.duracao).toBeGreaterThan(3.8)
    const som = inspecionar(join(dir, 'celular-som.m4a'))
    expect(som.temAudio).toBe(true)
    expect(som.duracao).toBeGreaterThan(3.8)
    // E abre no editor como celular.
    await amb.janela.locator('.cartao-video').click()
    await expect(amb.janela.getByRole('tab', { name: 'Aparelho' })).toBeVisible()
  })
})

test.describe('celular girado durante a pausa (sem o aparelho)', () => {
  let amb: Ambiente | undefined
  test.afterAll(async () => { await amb?.fechar() })

  // Cada retomada abre outro scrcpy, travado na orientação daquele momento: se a pessoa girou o
  // celular na pausa, o 2º trecho vem deitado. A montagem recodifica tudo no tamanho do 1º.
  test('trechos de tamanhos diferentes viram um vídeo só, no tamanho do primeiro', async () => {
    const pasta = mkdtempSync(join(tmpdir(), 'luneta-teste-'))
    const dir = join(pasta, 'Documentos', 'Luneta', 'Gravações', '2026-01-16_10-00-00')
    mkdirSync(dir, { recursive: true })
    const ff = (args: string[]): void => { execFileSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y', ...args]) }
    const mkv = (tam: string, nome: string): void => ff(['-f', 'lavfi', '-i', `testsrc2=size=${tam}:rate=30:duration=2`, '-f', 'lavfi', '-i', 'sine=frequency=660:duration=2',
      '-c:v', 'libopenh264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', join(dir, nome)])
    mkv('540x1200', 'celular.mkv')
    mkv('1200x540', 'celular.parte2.mkv')
    writeFileSync(join(dir, 'gravando.json'), JSON.stringify({
      versao: 2, criadoEm: '2026-01-16T13:00:00.000Z', tela: { x: 0, y: 0, largura: 0, altura: 0 }, encoder: 'libopenh264',
      timeOrigin: 0, microfone: null, nomeCamera: null, sistemaInicioEpoch: null,
      celular: { serial: 'ZY22K9ABCD', nome: 'moto g54 5G', android: '14' },
      trechos: [{ sufixo: '', inicio: 1000, audioInicio: null, cameraInicio: null, fim: 3000 }, { sufixo: '.parte2', inicio: 9000, audioInicio: null, cameraInicio: null, fim: null }], pids: []
    }))
    amb = await abrirLuneta(pasta)
    await expect.poll(() => existsSync(join(dir, 'projeto.json')), { timeout: 90_000 }).toBe(true)
    const video = inspecionar(join(dir, 'gravacao.mp4'))
    expect([video.largura, video.altura]).toEqual([540, 1200])
    expect(video.duracao).toBeGreaterThan(3.8)
    expect(inspecionar(join(dir, 'celular-som.m4a')).duracao).toBeGreaterThan(3.8)
    const tempos = JSON.parse(readFileSync(join(dir, 'celular-tempos.json'), 'utf8'))
    expect(tempos.map((t: { tamanho: unknown }) => t.tamanho)).toEqual([{ largura: 540, altura: 1200 }, { largura: 1200, altura: 540 }])
  })
})

test.describe('câmera numa gravação com pausas (sem o aparelho)', () => {
  let amb: Ambiente | undefined
  test.afterAll(async () => { await amb?.fechar() })

  // A câmera abre ~0,5 s antes da tela em cada trecho. Antes, os trechos eram só emendados e a
  // câmera tinha de pular a cada emenda (no editor, o balão piscava). Agora o arquivo da câmera já
  // anda junto com o vídeo: sem o pedaço de antes (verde aqui), 1º trecho vermelho, 2º azul.
  test('a câmera fica no ritmo do vídeo, sem pulos nas emendas', async () => {
    const pasta = mkdtempSync(join(tmpdir(), 'luneta-teste-'))
    const dir = join(pasta, 'Documentos', 'Luneta', 'Gravações', '2026-01-16_11-00-00')
    mkdirSync(dir, { recursive: true })
    const ff = (args: string[]): void => { execFileSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y', ...args]) }
    for (const suf of ['', '.parte2']) {
      ff(['-f', 'lavfi', '-i', 'testsrc2=size=540x1200:rate=30:duration=2', '-f', 'lavfi', '-i', 'sine=frequency=660:duration=2',
        '-c:v', 'libopenh264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', join(dir, `celular${suf}.mkv`)])
      ff(['-f', 'lavfi', '-i', `color=c=${suf ? 'blue' : 'red'}:s=320x240:r=30:d=3`, '-vf', "drawbox=enable='lt(t,0.5)':c=green:t=fill",
        '-c:v', 'libopenh264', '-pix_fmt', 'yuv420p', join(dir, `camera${suf}.mp4`)])
    }
    writeFileSync(join(dir, 'gravando.json'), JSON.stringify({
      versao: 2, criadoEm: '2026-01-16T14:00:00.000Z', tela: { x: 0, y: 0, largura: 0, altura: 0 }, encoder: 'libopenh264',
      timeOrigin: 0, microfone: null, nomeCamera: 'Câmera de teste', sistemaInicioEpoch: null,
      celular: { serial: 'ZY22K9ABCD', nome: 'moto g54 5G', android: '14' },
      trechos: [
        { sufixo: '', inicio: 1000, audioInicio: null, cameraInicio: 500, fim: 3000 },
        { sufixo: '.parte2', inicio: 9000, audioInicio: null, cameraInicio: 8500, fim: null }
      ], pids: []
    }))
    amb = await abrirLuneta(pasta)
    await expect.poll(() => existsSync(join(dir, 'projeto.json')), { timeout: 90_000 }).toBe(true)
    const projeto = JSON.parse(readFileSync(join(dir, 'projeto.json'), 'utf8'))
    expect(projeto.camera.inicioMs).toBe(0)
    expect(projeto.camera.trechos.map((t: { videoSeg: number; cameraSeg: number }) => t.cameraSeg - t.videoSeg)).toEqual([0, 0])
    expect(inspecionar(join(dir, 'camera.mp4')).duracao).toBeCloseTo(4, 0)
    const cor = (s: number): number[] => [...execFileSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-ss', String(s), '-i', join(dir, 'camera.mp4'),
      '-frames:v', '1', '-vf', 'scale=1:1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'])]
    const [r1, g1, b1] = cor(0.1)
    expect(r1 > 150 && g1 < 90 && b1 < 90).toBe(true) // vermelho (o verde de antes da tela ficou de fora)
    const [r2, g2, b2] = cor(2.2)
    expect(b2 > 150 && r2 < 90 && g2 < 90).toBe(true) // azul: o 2º trecho começa junto com o vídeo dele
  })
})

test.describe('montagem interrompida no meio (sem o aparelho)', () => {
  let amb: Ambiente | undefined
  test.afterAll(async () => { await amb?.fechar() })

  // Como no teste do usuário (24/10): a Luneta foi fechada à força e, ao reabrir, a montagem começou,
  // juntou o vídeo e parou no meio do microfone. Antes, os pedaços já juntados tinham sido apagados
  // e a 2ª montagem saía com vídeo inteiro, mas som e câmera só da 1ª parte.
  test('ao reabrir, monta tudo de novo, inteiro, e apaga as sobras', async () => {
    const pasta = mkdtempSync(join(tmpdir(), 'luneta-teste-'))
    const dir = join(pasta, 'Documentos', 'Luneta', 'Gravações', '2026-01-16_12-00-00')
    mkdirSync(dir, { recursive: true })
    const ff = (args: string[]): void => { execFileSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y', ...args]) }
    for (const suf of ['', '.parte2']) {
      ff(['-f', 'lavfi', '-i', 'testsrc2=size=540x1200:rate=30:duration=2', '-f', 'lavfi', '-i', 'sine=frequency=660:duration=2',
        '-c:v', 'libopenh264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', join(dir, `celular${suf}.mkv`)])
      ff(['-f', 'lavfi', '-i', 'sine=frequency=440:duration=2.3', '-c:a', 'aac', join(dir, `audio${suf}.m4a`)])
      ff(['-f', 'lavfi', '-i', 'color=c=red:s=320x240:r=30:d=2.5', '-c:v', 'libopenh264', '-pix_fmt', 'yuv420p', join(dir, `camera${suf}.mp4`)])
    }
    // O que a 1ª montagem deixou: o vídeo já juntado (aqui, 10 s de mentira) e o microfone pela metade.
    ff(['-f', 'lavfi', '-i', 'testsrc2=size=540x1200:rate=30:duration=10', '-c:v', 'libopenh264', '-pix_fmt', 'yuv420p', join(dir, 'gravacao.mp4')])
    writeFileSync(join(dir, 'audio.juntando.m4a'), 'pela metade')
    writeFileSync(join(dir, 'gravando.json'), JSON.stringify({
      versao: 2, criadoEm: '2026-01-16T15:00:00.000Z', tela: { x: 0, y: 0, largura: 0, altura: 0 }, encoder: 'libopenh264',
      timeOrigin: 0, microfone: 'Microfone de teste', nomeCamera: 'Câmera de teste', sistemaInicioEpoch: null,
      celular: { serial: 'ZY22K9ABCD', nome: 'moto g54 5G', android: '14' },
      trechos: [
        { sufixo: '', inicio: 1000, audioInicio: 850, cameraInicio: 600, fim: 3000 },
        { sufixo: '.parte2', inicio: 9000, audioInicio: 8850, cameraInicio: 8600, fim: null }
      ], pids: []
    }))
    amb = await abrirLuneta(pasta)
    await expect.poll(() => existsSync(join(dir, 'projeto.json')), { timeout: 90_000 }).toBe(true)
    await expect.poll(() => readdirSync(dir).sort().join(','), { timeout: 10_000 })
      .toBe(['audio.m4a', 'camera.mp4', 'celular-som.m4a', 'celular-tempos.json', 'gravacao.mp4', 'miniatura.jpg', 'projeto.json'].join(','))
    expect(inspecionar(join(dir, 'gravacao.mp4')).duracao).toBeCloseTo(4, 0)
    expect(inspecionar(join(dir, 'audio.m4a')).duracao).toBeCloseTo(4, 0)
    expect(inspecionar(join(dir, 'celular-som.m4a')).duracao).toBeCloseTo(4, 0)
    expect(inspecionar(join(dir, 'camera.mp4')).duracao).toBeCloseTo(4, 0)
  })
})

test.describe('câmera que parou antes da tela de um trecho (sem o aparelho)', () => {
  let amb: Ambiente | undefined
  test.afterAll(async () => { await amb?.fechar() })

  // No 2º trecho a câmera só gravou 0,3 s e parou antes de a tela começar (0,5 s depois dela): não
  // sobra imagem. Esse trecho fica sem câmera (preto e balão escondido), sem encurtar o resto.
  test('o trecho sem imagem fica sem câmera e a câmera continua do tamanho do vídeo', async () => {
    const pasta = mkdtempSync(join(tmpdir(), 'luneta-teste-'))
    const dir = join(pasta, 'Documentos', 'Luneta', 'Gravações', '2026-01-16_13-00-00')
    mkdirSync(dir, { recursive: true })
    const ff = (args: string[]): void => { execFileSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y', ...args]) }
    for (const suf of ['', '.parte2']) {
      ff(['-f', 'lavfi', '-i', 'testsrc2=size=540x1200:rate=30:duration=2', '-f', 'lavfi', '-i', 'sine=frequency=660:duration=2',
        '-c:v', 'libopenh264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', join(dir, `celular${suf}.mkv`)])
      ff(['-f', 'lavfi', '-i', `color=c=red:s=320x240:r=30:d=${suf ? 0.3 : 3}`, '-c:v', 'libopenh264', '-pix_fmt', 'yuv420p', join(dir, `camera${suf}.mp4`)])
    }
    writeFileSync(join(dir, 'gravando.json'), JSON.stringify({
      versao: 2, criadoEm: '2026-01-16T16:00:00.000Z', tela: { x: 0, y: 0, largura: 0, altura: 0 }, encoder: 'libopenh264',
      timeOrigin: 0, microfone: null, nomeCamera: 'Câmera de teste', sistemaInicioEpoch: null,
      celular: { serial: 'ZY22K9ABCD', nome: 'moto g54 5G', android: '14' },
      trechos: [
        { sufixo: '', inicio: 1000, audioInicio: null, cameraInicio: 500, fim: 3000 },
        { sufixo: '.parte2', inicio: 9000, audioInicio: null, cameraInicio: 8500, fim: null }
      ], pids: []
    }))
    amb = await abrirLuneta(pasta)
    await expect.poll(() => existsSync(join(dir, 'projeto.json')), { timeout: 90_000 }).toBe(true)
    const projeto = JSON.parse(readFileSync(join(dir, 'projeto.json'), 'utf8'))
    expect(projeto.camera.trechos.map((t: { cameraSeg: number | null }) => t.cameraSeg)).toEqual([0, null])
    expect(inspecionar(join(dir, 'camera.mp4')).duracao).toBeCloseTo(4, 0)
  })
})
