// Monta uma gravação de mentira (vídeo, áudio e cliques) numa pasta temporária e abre a
// Luneta apontando para ela. Nada encosta nas gravações nem na licença de quem roda os testes.
import { _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

export const RAIZ_APP = resolve(__dirname, '..')
export const FFMPEG = resolve(RAIZ_APP, '..', 'ferramentas', 'ffmpeg-master-latest-win64-lgpl', 'bin', 'ffmpeg.exe')
export const DURACAO = 6

export interface Ambiente {
  pasta: string
  gravacao: string
  app: ElectronApplication
  janela: Page
  errosConsole: string[]
  fechar: () => Promise<void>
}

const ffmpeg = (args: string[]): void => {
  execFileSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y', ...args])
}

/** Cor da câmera de teste (magenta puro): fácil de achar nos pixels da prévia e do vídeo exportado. */
export const COR_CAMERA = [255, 0, 255] as const

/**
 * Cria a gravação: 6 s de imagem de teste em 1920×1080, um tom no "microfone" e dois cliques.
 * `comCamera`: também uma webcam de cor sólida (para os layouts da câmera).
 */
function criarGravacao(pasta: string, comCamera = false): string {
  const dir = join(pasta, 'Documentos', 'Luneta', 'Gravações', '2026-01-15_10-00-00')
  mkdirSync(dir, { recursive: true })
  ffmpeg(['-f', 'lavfi', '-i', `testsrc2=size=1920x1080:rate=30:duration=${DURACAO}`, '-c:v', 'libopenh264', '-b:v', '4M', '-pix_fmt', 'yuv420p', join(dir, 'gravacao.mp4')])
  ffmpeg(['-f', 'lavfi', '-i', `sine=frequency=440:duration=${DURACAO}`, '-c:a', 'aac', join(dir, 'audio.m4a')])
  if (comCamera) {
    ffmpeg(['-f', 'lavfi', '-i', `color=c=0xff00ff:size=640x480:rate=30:duration=${DURACAO}`, '-c:v', 'libopenh264', '-b:v', '1M', '-pix_fmt', 'yuv420p', join(dir, 'camera.mp4')])
  }
  const eventos: unknown[] = []
  for (let t = 0; t <= DURACAO * 1000; t += 50) {
    eventos.push({ t, tipo: 'mover', x: Math.round(300 + (t / (DURACAO * 1000)) * 1300), y: Math.round(300 + Math.sin(t / 900) * 200) })
  }
  const clique = (t: number, x: number, y: number): void => {
    eventos.push({ t, tipo: 'apertar', botao: 'esquerdo', x, y }, { t: t + 90, tipo: 'soltar', botao: 'esquerdo', x, y })
  }
  clique(1500, 640, 420)
  clique(4200, 1400, 760)
  eventos.sort((a, b) => (a as { t: number }).t - (b as { t: number }).t)
  writeFileSync(join(dir, 'projeto.json'), JSON.stringify({
    versao: 1,
    criadoEm: '2026-01-15T13:00:00.000Z',
    tela: { x: 0, y: 0, largura: 1920, altura: 1080 },
    encoder: 'libopenh264',
    duracaoSeg: DURACAO,
    eventos,
    audio: { arquivo: 'audio.m4a', microfone: 'Microfone de teste', inicioMs: 0 },
    ...(comCamera ? { camera: { arquivo: 'camera.mp4', dispositivo: 'Câmera de teste', inicioMs: 0 } } : {}),
    teclas: [{ t: 2500, teclas: ['Ctrl', 'C'] }],
    digitacao: [],
    marcadores: [3000]
  }))
  return dir
}

/**
 * Gravação do celular (como a Luneta monta depois do scrcpy): tela em pé 540×1200, o som do
 * celular em celular-som.m4a (no lugar do som do sistema) e nenhum evento de mouse.
 */
function criarGravacaoCelular(pasta: string): string {
  const dir = join(pasta, 'Documentos', 'Luneta', 'Gravações', '2026-01-15_10-00-00')
  mkdirSync(dir, { recursive: true })
  ffmpeg(['-f', 'lavfi', '-i', `testsrc2=size=540x1200:rate=30:duration=${DURACAO}`, '-c:v', 'libopenh264', '-b:v', '3M', '-pix_fmt', 'yuv420p', join(dir, 'gravacao.mp4')])
  ffmpeg(['-f', 'lavfi', '-i', `sine=frequency=660:duration=${DURACAO}`, '-c:a', 'aac', join(dir, 'celular-som.m4a')])
  writeFileSync(join(dir, 'projeto.json'), JSON.stringify({
    versao: 1, criadoEm: '2026-01-15T13:00:00.000Z', tela: { x: 0, y: 0, largura: 540, altura: 1200 }, encoder: 'libopenh264',
    duracaoSeg: DURACAO, eventos: [], teclas: [], digitacao: [],
    sistema: { arquivo: 'celular-som.m4a', inicioMs: 0 },
    celular: { nome: 'moto g54 5G', android: '14' }
  }))
  return dir
}

/**
 * `pastaExistente`: reabre a Luneta na mesma pasta de teste (para testar a recuperação depois de uma queda).
 * `celular`: a gravação de teste é do celular. `env`: variáveis a mais para o app (ex.: LUNETA_ADB_TESTE).
 * `args`: opções a mais do Electron (ex.: --force-device-scale-factor=2 para fotos nítidas).
 */
export async function abrirLuneta(
  pastaExistente?: string, opcoes: { comCamera?: boolean; celular?: boolean; env?: Record<string, string>; args?: string[] } = {}
): Promise<Ambiente> {
  const pasta = pastaExistente ?? mkdtempSync(join(tmpdir(), 'luneta-teste-'))
  const gravacao = pastaExistente ? join(pasta, 'Documentos', 'Luneta', 'Gravações', '2026-01-15_10-00-00') : opcoes.celular ? criarGravacaoCelular(pasta) : criarGravacao(pasta, opcoes.comCamera)
  const app = await electron.launch({
    args: [...(opcoes.args ?? []), RAIZ_APP],
    cwd: RAIZ_APP,
    env: {
      ...process.env,
      LUNETA_PASTA_TESTE: pasta,
      // Servidor inexistente: os testes nunca falam com lunetaapp.com.
      LUNETA_SERVIDOR: 'http://127.0.0.1:9',
      ...opcoes.env
    }
  })
  const janela = await app.firstWindow()
  const errosConsole: string[] = []
  janela.on('console', (m) => { if (m.type() === 'error') errosConsole.push(m.text()) })
  janela.on('pageerror', (e) => errosConsole.push(String(e)))
  await janela.waitForLoadState('domcontentloaded')
  return {
    pasta, gravacao, app, janela, errosConsole,
    fechar: async () => {
      await app.close().catch(() => {})
      rmSync(pasta, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 })
    }
  }
}

/** Duração (s), tamanho do vídeo e se há áudio, lidos pelo próprio ffmpeg. */
export function inspecionar(arquivo: string): { duracao: number; largura: number; altura: number; temAudio: boolean } {
  let saida = ''
  try {
    execFileSync(FFMPEG, ['-hide_banner', '-i', arquivo], { stdio: 'pipe' })
  } catch (e) {
    saida = String((e as { stderr?: Buffer }).stderr ?? '') // sem saída definida, o ffmpeg "falha", mas descreve o arquivo
  }
  const d = saida.match(/Duration: (\d+):(\d+):([\d.]+)/)
  const v = saida.match(/Video: .*?, (\d{2,5})x(\d{2,5})/)
  return {
    duracao: d ? Number(d[1]) * 3600 + Number(d[2]) * 60 + Number(d[3]) : NaN,
    largura: v ? Number(v[1]) : 0,
    altura: v ? Number(v[2]) : 0,
    temAudio: /Audio: /.test(saida)
  }
}
