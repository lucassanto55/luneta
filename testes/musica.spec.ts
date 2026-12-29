// Música de fundo (aba Áudio): lista com prévia antes de escolher, volume só
// da música (5% no começo), a música toca junto com a prévia e entra no vídeo exportado do começo ao fim.
import { expect, test } from '@playwright/test'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { DURACAO, FFMPEG, abrirLuneta, inspecionar, type Ambiente } from './preparar'

test.describe.configure({ mode: 'serial' })

let amb: Ambiente
test.beforeAll(async () => { amb = await abrirLuneta() })
test.afterAll(async () => { await amb?.fechar() })

const edicao = (): { ajustes?: { musica?: string | null; musicaMuda?: boolean; volumes?: { musica?: number } } } => {
  try { return JSON.parse(readFileSync(join(amb.gravacao, 'edicao.json'), 'utf8')) } catch { return {} }
}

/** Volume médio do áudio do arquivo (dB), medido pelo ffmpeg. */
function volumeMedio(arquivo: string): number {
  const saida = String(spawnSync(FFMPEG, ['-hide_banner', '-i', arquivo, '-af', 'volumedetect', '-vn', '-f', 'null', '-']).stderr ?? '')
  return Number(/mean_volume: (-?[\d.]+) dB/.exec(saida)?.[1] ?? NaN)
}

async function exportarMp4(): Promise<string> {
  const { janela } = amb
  const painel = janela.getByRole('dialog', { name: 'Exportar vídeo' })
  if (!(await painel.isVisible())) await janela.locator('button[aria-expanded]', { hasText: 'Exportar' }).click()
  await painel.getByRole('button', { name: 'Exportar', exact: true }).click()
  await expect(painel.getByRole('button', { name: /Pronto! Mostrar na pasta/ })).toBeVisible({ timeout: 180_000 })
  await janela.locator('button[aria-expanded]', { hasText: 'Exportar' }).click()
  return join(amb.gravacao, 'Luneta.mp4')
}

test('aba Áudio: lista as músicas da Luneta, toca a prévia e escolhe uma', async () => {
  const { janela } = amb
  await janela.locator('.cartao-video').click()
  await expect(janela.locator('canvas.previa')).toBeVisible()
  await janela.getByRole('tab', { name: 'Áudio' }).click()
  await expect(janela.getByRole('radio', { name: 'Sem música' })).toHaveAttribute('aria-checked', 'true')
  for (const nome of ['Calm Currents', 'Tokyo Sunset', 'Drifting Piano', 'Busted Jazz']) {
    await expect(janela.getByRole('radio', { name: nome })).toBeVisible()
  }

  // Prévia antes de escolher: o botão vira "Parar" enquanto toca.
  await janela.getByRole('button', { name: 'Ouvir Calm Currents' }).click()
  await expect(janela.getByRole('button', { name: 'Parar Calm Currents' })).toBeVisible()
  await janela.getByRole('button', { name: 'Parar Calm Currents' }).click()
  await expect(janela.getByRole('button', { name: 'Ouvir Calm Currents' })).toBeVisible()

  await janela.getByRole('radio', { name: 'Tokyo Sunset' }).click()
  await expect(janela.getByRole('radio', { name: 'Tokyo Sunset' })).toHaveAttribute('aria-checked', 'true')
  await expect(janela.locator('.deslizante', { hasText: 'Volume' }).locator('.valor')).toHaveText('5%')
  await expect.poll(() => edicao().ajustes?.musica).toBe('luneta:tokyo-sunset')
  expect(edicao().ajustes?.volumes?.musica).toBeCloseTo(0.05)
})

test('a música toca junto com a prévia e para quando o vídeo para', async () => {
  const { janela } = amb
  const musica = (): Promise<{ tocando: boolean; tempo: number } | null> => janela.evaluate(() => {
    // A música é o último <audio> do editor (depois do microfone).
    const m = [...document.querySelectorAll('audio')].at(-1)
    return m ? { tocando: !m.paused, tempo: m.currentTime } : null
  })
  await expect.poll(async () => (await janela.locator('audio').count())).toBeGreaterThanOrEqual(2)
  await janela.getByRole('button', { name: 'Tocar', exact: true }).click()
  await expect.poll(async () => (await musica())?.tocando).toBe(true)
  await expect.poll(async () => (await musica())?.tempo ?? 0).toBeGreaterThan(0.5)
  await janela.getByRole('button', { name: 'Pausar', exact: true }).click()
  await expect.poll(async () => (await musica())?.tocando).toBe(false)
})

test('exporta com a música mesmo com o microfone mudo, baixinha (5%)', async () => {
  const { janela } = amb
  await janela.getByRole('button', { name: 'Silenciar Microfone' }).click()
  const mp4 = await exportarMp4()
  const info = inspecionar(mp4)
  expect(info.temAudio).toBe(true)
  expect(Math.abs(info.duracao - DURACAO)).toBeLessThan(0.4)
  // Música a ~-14,5 LUFS com ganho de 5% (-26 dB): bem baixa, mas presente (silêncio daria -91 dB).
  const db = volumeMedio(mp4)
  expect(db).toBeLessThan(-30)
  expect(db).toBeGreaterThan(-60)

  // Mais alta no controle de volume: o vídeo sai mais alto.
  const volume = janela.locator('.deslizante', { hasText: 'Volume' }).locator('input')
  // Controle deslizante: muda o valor como a pessoa arrastando (o React ouve o evento 'input').
  await volume.evaluate((el: HTMLInputElement) => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, '0.5')
    el.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await expect.poll(() => edicao().ajustes?.volumes?.musica).toBeCloseTo(0.5)
  const maisAlto = volumeMedio(await exportarMp4())
  expect(maisAlto - db).toBeGreaterThan(15)
})

test('silenciar a música: o vídeo sai sem som (o microfone também está mudo)', async () => {
  const { janela } = amb
  await janela.getByRole('switch', { name: 'Silenciar a música' }).check({ force: true })
  await expect.poll(() => edicao().ajustes?.musicaMuda).toBe(true)
  const info = inspecionar(await exportarMp4())
  expect(info.temAudio).toBe(false)
})

test('Suas músicas: o que estiver na pasta Documentos\\Luneta\\Músicas aparece na lista', async () => {
  const { janela } = amb
  const pasta = join(amb.pasta, 'Documentos', 'Luneta', 'Músicas')
  mkdirSync(pasta, { recursive: true })
  execFileSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'sine=frequency=880:duration=3', '-c:a', 'libmp3lame', join(pasta, 'Minha vinheta.mp3')])
  await janela.evaluate(() => window.dispatchEvent(new Event('focus')))
  await expect(janela.getByRole('radio', { name: 'Minha vinheta' })).toBeVisible()
  await janela.getByRole('radio', { name: 'Minha vinheta' }).click()
  await expect.poll(() => edicao().ajustes?.musica).toBe('minha:Minha vinheta.mp3')
  // Escolher uma música tira o "silenciar". A vinheta tem 3 s e o vídeo 6 s: ela recomeça e
  // continua tocando no fim do vídeo.
  await expect(janela.getByRole('switch', { name: 'Silenciar a música' })).not.toBeChecked()
  const mp4 = await exportarMp4()
  const trecho = (de: number): number => Number(/mean_volume: (-?[\d.]+) dB/.exec(String(spawnSync(FFMPEG, [
    '-hide_banner', '-ss', String(de), '-t', '1.5', '-i', mp4, '-af', 'volumedetect', '-vn', '-f', 'null', '-'
  ]).stderr ?? ''))?.[1] ?? NaN)
  expect(trecho(0.5)).toBeGreaterThan(-40)
  expect(trecho(4)).toBeGreaterThan(-40)

  // Música apagada da pasta depois de escolhida: a exportação avisa em vez de sair sem ela.
  rmSync(join(pasta, 'Minha vinheta.mp3'))
  await janela.locator('button[aria-expanded]', { hasText: 'Exportar' }).click()
  const painel = janela.getByRole('dialog', { name: 'Exportar vídeo' })
  await painel.getByRole('button', { name: 'Exportar', exact: true }).click()
  await expect(painel.locator('.aviso-erro')).toContainText('música de fundo escolhida não foi encontrada', { timeout: 120_000 })
  await janela.locator('button[aria-expanded]', { hasText: 'Exportar' }).click()
  // Volta para "Sem música".
  await janela.getByRole('radio', { name: 'Sem música' }).click()
  await expect.poll(() => edicao().ajustes?.musica).toBe(null)
})

test('nenhum erro no console', async () => {
  expect(amb.errosConsole.filter((e) => !/127\.0\.0\.1:9|ERR_CONNECTION_REFUSED|Failed to fetch/.test(e))).toEqual([])
})
