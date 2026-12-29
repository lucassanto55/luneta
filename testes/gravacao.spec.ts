// Captura de verdade: o som do sistema (loopback do Chromium) e uma gravação curta da tela (ffmpeg).
import { expect, test } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { abrirLuneta, FFMPEG, inspecionar, type Ambiente } from './preparar'

test.describe.configure({ mode: 'serial' })

let amb: Ambiente
test.beforeAll(async () => { amb = await abrirLuneta() })
test.afterAll(async () => { await amb?.fechar() })

test('som do sistema: o Windows entrega o áudio e ele grava', async () => {
  const bytes = await amb.janela.evaluate(async () => {
    const fluxo = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true })
    fluxo.getVideoTracks().forEach((t) => t.stop())
    const audio = fluxo.getAudioTracks()
    if (!audio.length) return -1
    const partes: Blob[] = []
    const g = new MediaRecorder(new MediaStream(audio), { mimeType: 'audio/webm;codecs=opus' })
    g.ondataavailable = (e) => partes.push(e.data)
    g.start()
    await new Promise((r) => setTimeout(r, 1500))
    await new Promise<void>((r) => { g.onstop = () => r(); g.stop() })
    audio.forEach((t) => t.stop())
    return partes.reduce((n, p) => n + p.size, 0)
  })
  expect(bytes).toBeGreaterThan(0)
})

test('grava 3 segundos da tela e a gravação aparece na lista', async () => {
  const base = join(amb.pasta, 'Documentos', 'Luneta', 'Gravações')
  const antes = new Set(readdirSync(base))
  const erro = await amb.janela.evaluate(async () => {
    try {
      await window.api.iniciarGravacao(null, null, false, 0)
      await new Promise((r) => setTimeout(r, 3000))
      await window.api.pararGravacao()
      return null
    } catch (e) {
      return String(e)
    }
  })
  // Com a tela bloqueada (Windows + L) ou o monitor apagado o Windows não deixa capturar a tela:
  // não é defeito do app (mas o app tem que avisar, e não cair).
  test.skip(!!erro && /bloquead|desligad|Access|DXGI|ddagrab|desktop duplication/i.test(erro), `tela indisponível: ${erro}`)
  expect(erro).toBeNull()
  const nova = readdirSync(base).find((d) => !antes.has(d))
  expect(nova).toBeTruthy()
  const video = join(base, nova!, 'gravacao.mp4')
  await expect.poll(() => existsSync(video)).toBe(true)
  const info = inspecionar(video)
  expect(info.duracao).toBeGreaterThan(2)
  expect(info.duracao).toBeLessThan(5)
  expect(info.largura).toBeGreaterThan(0)
  // 60 quadros por segundo: com a imagem baixada para a memória ficava em ~52 (medido em 21/10).
  const [duracao, quadros] = execFileSync(FFMPEG.replace('ffmpeg.exe', 'ffprobe.exe'), [
    '-v', 'error', '-count_frames', '-select_streams', 'v:0', '-show_entries', 'stream=nb_read_frames,duration', '-of', 'csv=p=0', video
  ], { encoding: 'utf8' }).trim().split(',').map(Number)
  expect(quadros / duracao).toBeGreaterThan(55)
  expect(existsSync(join(base, nova!, 'projeto.json'))).toBe(true)
  // Parou direito: nada do salvamento contínuo fica para trás.
  for (const f of ['gravando.json', 'eventos.jsonl', 'gravacao.finalizando.mp4']) expect(existsSync(join(base, nova!, f))).toBe(false)
})

test('recupera uma gravação interrompida no meio de um pedaço (sem precisar da tela)', async () => {
  // Monta o que sobra no disco depois de uma queda: vídeo e microfone em MP4 fragmentado cortados
  // no meio do último pedaço, o diário do mouse com a última linha pela metade e a marca.
  const pasta = mkdtempSync(join(tmpdir(), 'luneta-teste-'))
  const dir = join(pasta, 'Documentos', 'Luneta', 'Gravações', '2026-02-01_09-00-00')
  mkdirSync(dir, { recursive: true })
  const frag = ['-movflags', '+frag_keyframe+empty_moov+default_base_moof', '-frag_duration', '2000000']
  execFileSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=size=1920x1080:rate=30:duration=7',
    '-c:v', 'libopenh264', '-b:v', '3M', '-pix_fmt', 'yuv420p', '-g', '60', ...frag, join(dir, 'gravacao.mp4')])
  execFileSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=7', '-c:a', 'aac', ...frag, join(dir, 'audio.m4a')])
  for (const f of ['gravacao.mp4', 'audio.m4a']) {
    const b = readFileSync(join(dir, f))
    writeFileSync(join(dir, f), b.subarray(0, b.length - Math.floor(b.length * 0.08)))
  }
  const linhas = [0, 1, 2].map((i) => JSON.stringify({
    e: [{ t: 0, bruto: 1000 + i * 2000 + 500, tipo: 'mover', x: 400 + i * 300, y: 300 }, { t: 0, bruto: 1000 + i * 2000 + 900, tipo: 'apertar', botao: 'esquerdo', x: 400 + i * 300, y: 300 }],
    k: i === 1 ? [{ bruto: 3400, teclas: ['Ctrl', 'S'] }] : [], d: []
  }))
  writeFileSync(join(dir, 'eventos.jsonl'), linhas.join('\n') + '\n{"e":[{"t":0,"bru')
  writeFileSync(join(dir, 'gravando.json'), JSON.stringify({
    versao: 2, criadoEm: '2026-02-01T12:00:00.000Z', tela: { x: 0, y: 0, largura: 1920, altura: 1080 }, encoder: 'libopenh264',
    timeOrigin: 0, microfone: 'Microfone de teste', nomeCamera: null, sistemaInicioEpoch: null,
    trechos: [{ sufixo: '', inicio: 1000, audioInicio: 1100, cameraInicio: null, fim: null }], pids: [999999]
  }))

  const volta = await abrirLuneta(pasta)
  try {
    const recuperadas = await volta.janela.evaluate(() => window.api.gravacoesRecuperadas())
    expect(recuperadas).toHaveLength(1)
    expect(recuperadas[0].duracaoSeg).toBeGreaterThan(4)
    expect(recuperadas[0].duracaoSeg).toBeLessThan(7.5)
    const p = JSON.parse(readFileSync(join(dir, 'projeto.json'), 'utf8'))
    expect(p.recuperada).toBe(true)
    expect(p.eventos.filter((e: { tipo: string }) => e.tipo === 'apertar').map((e: { t: number }) => e.t)).toEqual([900, 2900, 4900])
    expect(p.teclas).toEqual([{ t: 2400, teclas: ['Ctrl', 'S'] }])
    expect(p.audio).toEqual({ arquivo: 'audio.m4a', microfone: 'Microfone de teste', inicioMs: 50 })
    for (const f of ['gravando.json', 'eventos.jsonl']) expect(existsSync(join(dir, f))).toBe(false)
    expect(existsSync(join(dir, 'miniatura.jpg'))).toBe(true)
    expect(inspecionar(join(dir, 'gravacao.mp4')).duracao).toBeGreaterThan(4)
    await expect(volta.janela.getByRole('status')).toContainText('recuperou')
    // E o editor abre a gravação recuperada normalmente.
    await volta.janela.locator('.cartao-video', { hasText: '' }).first().click()
    await volta.janela.locator('canvas.previa').waitFor()
  } finally {
    await volta.fechar()
  }
})

test('pausar e retomar: a pausa não entra no vídeo, e o marcador fica no tempo certo', async () => {
  const base = join(amb.pasta, 'Documentos', 'Luneta', 'Gravações')
  const antes = new Set(readdirSync(base))
  const r = await amb.janela.evaluate(async () => {
    const espera = (ms: number): Promise<void> => new Promise((ok) => setTimeout(ok, ms))
    try {
      await window.api.iniciarGravacao(null, null, false, 0)
      await espera(2000)
      await window.api.alternarPausa()
      const naPausa = await window.api.estadoGravacao()
      await espera(3000)
      await window.api.alternarPausa()
      await espera(1000)
      await window.api.marcarMomento()
      await espera(1500)
      const antesDeParar = await window.api.estadoGravacao()
      await window.api.pararGravacao()
      return { erro: null, naPausa, antesDeParar }
    } catch (e) {
      return { erro: String(e), naPausa: null, antesDeParar: null }
    }
  })
  test.skip(!!r.erro && /bloquead|desligad|Access|DXGI|ddagrab|desktop duplication/i.test(r.erro), `tela indisponível: ${r.erro}`)
  expect(r.erro).toBeNull()
  expect(r.naPausa!.pausada).toBe(true)
  expect(r.antesDeParar!.pausada).toBe(false)
  // 2 s + 2,5 s gravados; os 3 s de pausa ficam de fora.
  expect(r.antesDeParar!.segundos).toBeGreaterThanOrEqual(3)
  expect(r.antesDeParar!.segundos).toBeLessThanOrEqual(5)
  const nova = readdirSync(base).find((d) => !antes.has(d))!
  const dir = join(base, nova)
  const info = inspecionar(join(dir, 'gravacao.mp4'))
  expect(info.duracao).toBeGreaterThan(3.5)
  expect(info.duracao).toBeLessThan(5.5)
  expect(readdirSync(dir).filter((f) => f.includes('.parte'))).toEqual([])
  const p = JSON.parse(readFileSync(join(dir, 'projeto.json'), 'utf8'))
  expect(p.marcadores).toHaveLength(1)
  expect(p.marcadores[0]).toBeGreaterThan(2500)
  // O 1º trecho termina uma fração depois do clique em pausar (o ffmpeg leva um instante para fechar).
  expect(p.marcadores[0]).toBeLessThan(4300)
  expect(Math.max(...p.eventos.map((e: { t: number }) => e.t))).toBeLessThanOrEqual(info.duracao * 1000 + 50)
  for (const f of ['gravando.json', 'eventos.jsonl']) expect(existsSync(join(dir, f))).toBe(false)
})

test('a Luneta cai no meio da gravação e, ao abrir de novo, recupera o que foi gravado', async () => {
  const queda = await abrirLuneta()
  const base = join(queda.pasta, 'Documentos', 'Luneta', 'Gravações')
  const antes = new Set(readdirSync(base))
  const erro = await queda.janela.evaluate(async () => {
    try { await window.api.iniciarGravacao(null, null, false, 0); return null } catch (e) { return String(e) }
  })
  if (erro) await queda.fechar()
  test.skip(!!erro && /bloquead|desligad|Access|DXGI|ddagrab|desktop duplication/i.test(erro), `tela indisponível: ${erro}`)
  expect(erro).toBeNull()
  await queda.janela.waitForTimeout(5000)
  const nova = readdirSync(base).find((d) => !antes.has(d))!
  expect(existsSync(join(base, nova, 'gravando.json'))).toBe(true)
  // Derruba o processo principal na marra, como um travamento ou "Finalizar tarefa". No Windows o
  // Playwright abre a Luneta por um processo intermediário: o principal de verdade é o filho dele.
  const intermediario = queda.app.process().pid!
  const filtro = `ParentProcessId=${intermediario} AND Name='electron.exe'`
  const principal = execFileSync('powershell', ['-NoProfile', '-Command',
    `(Get-CimInstance Win32_Process -Filter "${filtro}" | Select-Object -First 1).ProcessId`], { encoding: 'utf8' }).trim()
  execFileSync('taskkill', ['/F', '/PID', principal || String(intermediario)])
  queda.app.process().kill()
  await new Promise((r) => setTimeout(r, 1500))
  expect(existsSync(join(base, nova, 'projeto.json'))).toBe(false)

  const volta = await abrirLuneta(queda.pasta)
  try {
    const recuperadas = await volta.janela.evaluate(() => window.api.gravacoesRecuperadas())
    expect(recuperadas).toHaveLength(1)
    expect(recuperadas[0].duracaoSeg).toBeGreaterThan(3)
    // Depois da queda o ffmpeg ainda grava alguns instantes, até perceber que a Luneta morreu.
    expect(recuperadas[0].duracaoSeg).toBeLessThan(12)
    const dir = join(base, nova)
    expect(existsSync(join(dir, 'projeto.json'))).toBe(true)
    expect(existsSync(join(dir, 'gravando.json'))).toBe(false)
    expect(existsSync(join(dir, 'miniatura.jpg'))).toBe(true)
    const info = inspecionar(join(dir, 'gravacao.mp4'))
    expect(info.duracao).toBeGreaterThan(3)
    expect(info.largura).toBeGreaterThan(0)
    const lista = await volta.janela.evaluate(() => window.api.listarGravacoes())
    expect(lista.some((g) => g.pasta.endsWith(nova))).toBe(true)
    // O aviso aparece para a pessoa.
    await expect(volta.janela.getByRole('status')).toContainText('recuperou')
  } finally {
    await volta.fechar()
  }
})

test('só uma área: escolhe arrastando e a gravação sai só com aquele pedaço da tela', async () => {
  const { app, janela } = amb
  // 1. Escolher: a camada abre por cima da tela; arrasta de (200,150) a (840,510) e confirma com Enter.
  const escolha = janela.evaluate(() => window.api.escolherArea())
  const camada = await app.waitForEvent('window', (p) => p.url().includes('#area'))
  await camada.locator('.seletor-area').waitFor()
  await camada.mouse.move(200, 150)
  await camada.mouse.down()
  await camada.mouse.move(520, 330, { steps: 5 })
  await camada.mouse.move(840, 510, { steps: 5 })
  await camada.mouse.up()
  await expect(camada.getByRole('button', { name: 'Gravar esta área' })).toBeVisible()
  // Enter confirma e a camada fecha na hora (às vezes antes de o Playwright terminar de apertar).
  await camada.keyboard.press('Enter').catch(() => {})
  const area = await escolha
  expect(area).toMatchObject({ x: 200, y: 150, largura: 640, altura: 360 })

  // 2. Gravar só a área.
  const base = join(amb.pasta, 'Documentos', 'Luneta', 'Gravações')
  const antes = new Set(readdirSync(base))
  const r = await janela.evaluate(async (a) => {
    try {
      await window.api.iniciarGravacao(null, null, false, 0, false, a)
      await new Promise((ok) => setTimeout(ok, 2500))
      await window.api.pararGravacao()
      return { erro: null }
    } catch (e) {
      return { erro: String(e) }
    }
  }, area)
  test.skip(!!r.erro && /bloquead|desligad|Access|DXGI|ddagrab|desktop duplication/i.test(r.erro), `tela indisponível: ${r.erro}`)
  expect(r.erro).toBeNull()
  const nova = readdirSync(base).find((d) => !antes.has(d))!
  const info = inspecionar(join(base, nova, 'gravacao.mp4'))
  const par = (n: number): number => Math.floor(n / 2) * 2
  // A escala é a da tela onde a área foi escolhida (a do mouse), não a da janela da Luneta: com dois
  // monitores de escalas diferentes (notebook a 125% e monitor externo a 100%), elas diferem.
  const escala = await app.evaluate(({ screen }, id) => screen.getAllDisplays().find((d) => d.id === id)?.scaleFactor ?? 1, area!.telaId)
  expect(info.largura).toBe(par(Math.round(640 * escala)))
  expect(info.altura).toBe(par(Math.round(360 * escala)))
  const p = JSON.parse(readFileSync(join(base, nova, 'projeto.json'), 'utf8'))
  expect(p.tela.largura).toBe(info.largura)
})
