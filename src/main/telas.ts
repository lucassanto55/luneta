import { desktopCapturer, screen, type Display } from 'electron'
import { spawn } from 'child_process'
import { caminhoFfmpeg } from './ffmpeg'

const PW = 64, PH = 36
const LIMITE_QUADRO_MS = 6000

/** Retângulo da tela em pixels físicos (o mesmo sistema das coordenadas do mouse no Windows). */
export function retanguloFisico(d: Display): { x: number; y: number; largura: number; altura: number } {
  const r = screen.dipToScreenRect(null, d.bounds)
  return { x: r.x, y: r.y, largura: r.width, altura: r.height }
}

/** Um quadro pequeno, em tons de cinza, da saída DXGI `idx` (ou null se ela não existir). */
function miniaturaSaida(idx: number): Promise<Uint8Array | null> {
  return new Promise((resolve, reject) => {
    const p = spawn(caminhoFfmpeg(), [
      '-hide_banner', '-loglevel', 'error',
      '-filter_complex', `ddagrab=output_idx=${idx}:framerate=5:draw_mouse=0,hwdownload,format=bgra,scale=${PW}:${PH},format=gray`,
      '-frames:v', '1', '-f', 'rawvideo', '-'
    ], { windowsHide: true })
    const partes: Buffer[] = []
    let erro = ''
    // Com o monitor apagado o Windows não entrega quadro nenhum e o ffmpeg esperaria para sempre.
    let demorou = false
    const limite = setTimeout(() => { demorou = true; p.kill() }, LIMITE_QUADRO_MS)
    p.stdout.on('data', (d) => partes.push(d))
    p.stderr.on('data', (d) => (erro += d))
    p.on('close', (codigo) => {
      clearTimeout(limite)
      if (demorou) return reject(new Error('A tela não respondeu. O monitor está desligado ou em descanso? Mexa o mouse e tente de novo.'))
      if (codigo === 0) return resolve(new Uint8Array(Buffer.concat(partes)))
      if (/access denied/i.test(erro)) {
        return reject(new Error('O Windows negou a captura da tela. A tela está bloqueada, desligada ou mostrando um aviso do sistema?'))
      }
      resolve(null)
    })
  })
}

function cinza(bgra: Buffer): Uint8Array {
  const out = new Uint8Array(PW * PH)
  for (let i = 0; i < out.length; i++) out[i] = (bgra[i * 4] * 0.114 + bgra[i * 4 + 1] * 0.587 + bgra[i * 4 + 2] * 0.299) | 0
  return out
}

/**
 * Descobre qual `output_idx` do ddagrab corresponde a cada tela do Windows.
 * O ddagrab não informa a posição da saída, e duas telas podem ter o mesmo tamanho,
 * então comparamos o conteúdo: um quadro de cada saída × a miniatura de cada tela.
 */
export async function mapearSaidas(): Promise<Map<number, number>> {
  const saidas: Uint8Array[] = []
  for (let idx = 0; idx < 8; idx++) {
    const m = await miniaturaSaida(idx)
    if (!m) break
    saidas.push(m)
  }
  const fontes = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: PW, height: PH } })
  const mapa = new Map<number, number>()
  for (const fonte of fontes) {
    const img = fonte.thumbnail.resize({ width: PW, height: PH })
    const alvo = cinza(img.toBitmap())
    let melhor = -1, menorDif = Infinity
    saidas.forEach((s, idx) => {
      let dif = 0
      for (let i = 0; i < s.length; i++) dif += Math.abs(s[i] - alvo[i])
      if (dif < menorDif) { menorDif = dif; melhor = idx }
    })
    if (melhor >= 0) mapa.set(Number(fonte.display_id), melhor)
  }
  // Uma tela só: não há o que comparar.
  if (saidas.length === 1 && screen.getAllDisplays().length === 1) mapa.set(screen.getPrimaryDisplay().id, 0)
  return mapa
}
