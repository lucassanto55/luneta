// Ocultar dados sensíveis (e-mails, saldos, chaves...). A área é marcada sobre a gravação,
// não sobre o quadro final, então acompanha o zoom e a câmera sem sair do lugar.

export type ModoOcultar = 'desfocar' | 'pixelar' | 'tarja'

export interface AreaOculta {
  id: string
  /** Posição e tamanho em fração da gravação (0 a 1). */
  x: number
  y: number
  w: number
  h: number
  inicio: number
  fim: number
  modo: ModoOcultar
}

export const MODOS_OCULTAR: { id: ModoOcultar; nome: string }[] = [
  { id: 'desfocar', nome: 'Desfocar' },
  { id: 'pixelar', nome: 'Pixelar' },
  { id: 'tarja', nome: 'Tarja' }
]

export function novaArea(x: number, y: number, w: number, h: number, inicio: number, fim: number): AreaOculta {
  return { id: Math.random().toString(36).slice(2, 9), x, y, w, h, inicio, fim, modo: 'desfocar' }
}

/** Como a gravação aparece no quadro final num instante: área do vídeo e recorte da câmera. */
export interface Geometria {
  x0: number
  y0: number
  cw: number
  ch: number
  cam: { x: number; y: number; w: number; h: number }
  /** Pixels do quadro final por pixel da gravação. */
  k: number
}

/** Retângulo da área no quadro final. */
export function areaNaSaida(a: AreaOculta, g: Geometria, W: number, H: number): { x: number; y: number; w: number; h: number } {
  return { x: g.x0 + (a.x * W - g.cam.x) * g.k, y: g.y0 + (a.y * H - g.cam.y) * g.k, w: a.w * W * g.k, h: a.h * H * g.k }
}

// Tela de rascunho reaproveitada entre quadros (criar uma por quadro custaria caro na exportação).
let rascunho: OffscreenCanvas | null = null
function telaRascunho(w: number, h: number): OffscreenCanvasRenderingContext2D {
  rascunho ??= new OffscreenCanvas(w, h)
  if (rascunho.width < w || rascunho.height < h) {
    rascunho.width = Math.max(rascunho.width, w)
    rascunho.height = Math.max(rascunho.height, h)
  }
  return rascunho.getContext('2d')!
}

/**
 * Desenha as áreas ocultas ativas em `t`. Deve ser chamada com o recorte do vídeo já aplicado.
 * Desfocar e pixelar primeiro reduzem a imagem a poucos pixels: a informação some de verdade
 * (não dá para "desembaçar" depois), e ainda é bem mais rápido que um desfoque grande.
 */
export function desenharAreasOcultas(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  fonte: CanvasImageSource,
  W: number,
  H: number,
  areas: AreaOculta[],
  t: number,
  g: Geometria
): void {
  for (const a of areas) {
    if (t < a.inicio || t > a.fim || a.w <= 0 || a.h <= 0) continue
    const r = areaNaSaida(a, g, W, H)
    if (r.x + r.w < g.x0 || r.y + r.h < g.y0 || r.x > g.x0 + g.cw || r.y > g.y0 + g.ch) continue
    ctx.save()
    ctx.beginPath()
    ctx.rect(r.x, r.y, r.w, r.h)
    ctx.clip()
    if (a.modo === 'tarja') {
      ctx.fillStyle = '#0d0f17'
      ctx.fillRect(r.x, r.y, r.w, r.h)
    } else {
      // O bloco é medido na gravação (16 px para pixelar, 10 px + desfoque para desfocar, numa
      // tela de 1080 linhas): com zoom ele cresce junto com o texto, que continua ilegível.
      const blocoFonte = (a.modo === 'pixelar' ? 16 : 10) * (H / 1080)
      const bloco = blocoFonte * g.k
      // Pega um pouco além da área, para a borda do desfoque não "lavar" para dentro.
      const folga = a.modo === 'desfocar' ? 3 * bloco : 0
      const sx = Math.max(0, a.x * W - folga / g.k), sy = Math.max(0, a.y * H - folga / g.k)
      const sw = Math.min(W - sx, a.w * W + (2 * folga) / g.k), sh = Math.min(H - sy, a.h * H + (2 * folga) / g.k)
      if (sw <= 0 || sh <= 0) { ctx.restore(); continue }
      const dx = g.x0 + (sx - g.cam.x) * g.k, dy = g.y0 + (sy - g.cam.y) * g.k, dw = sw * g.k, dh = sh * g.k
      const pw = Math.max(1, Math.ceil(sw / blocoFonte)), ph = Math.max(1, Math.ceil(sh / blocoFonte))
      const r2 = telaRascunho(pw, ph)
      r2.clearRect(0, 0, pw, ph) // a tela de rascunho é reaproveitada: nunca mostrar sobras de outro quadro
      r2.imageSmoothingEnabled = true
      r2.imageSmoothingQuality = 'medium'
      r2.drawImage(fonte, sx, sy, sw, sh, 0, 0, pw, ph)
      if (a.modo === 'pixelar') {
        ctx.imageSmoothingEnabled = false
        ctx.drawImage(rascunho!, 0, 0, pw, ph, dx, dy, dw, dh)
      } else {
        ctx.imageSmoothingEnabled = true
        ctx.filter = `blur(${(bloco * 0.9).toFixed(1)}px)`
        ctx.drawImage(rascunho!, 0, 0, pw, ph, dx, dy, dw, dh)
        ctx.filter = 'none'
      }
    }
    ctx.restore()
  }
}

/** Contornos das áreas na prévia (só no editor), com alças na selecionada. */
export function desenharGuiasOcultar(
  ctx: CanvasRenderingContext2D,
  areas: AreaOculta[],
  selecionada: string | null,
  t: number,
  g: Geometria,
  W: number,
  H: number,
  rascunhoArea: { x: number; y: number; w: number; h: number } | null
): void {
  const dpr = devicePixelRatio
  ctx.save()
  ctx.lineWidth = 1.5 * dpr
  for (const a of areas) {
    const ativa = t >= a.inicio && t <= a.fim
    const r = areaNaSaida(a, g, W, H)
    const sel = a.id === selecionada
    ctx.setLineDash(ativa ? [] : [5 * dpr, 4 * dpr])
    ctx.strokeStyle = sel ? '#8be8ff' : ativa ? 'rgba(255,255,255,0.75)' : 'rgba(255,255,255,0.35)'
    ctx.strokeRect(r.x, r.y, r.w, r.h)
    if (sel) {
      ctx.setLineDash([])
      ctx.fillStyle = '#8be8ff'
      for (const [px, py] of cantos(r)) {
        ctx.beginPath()
        ctx.arc(px, py, 5 * dpr, 0, Math.PI * 2)
        ctx.fill()
      }
    }
  }
  if (rascunhoArea) {
    ctx.setLineDash([6 * dpr, 4 * dpr])
    ctx.strokeStyle = '#8be8ff'
    ctx.fillStyle = 'rgba(139,232,255,0.12)'
    ctx.fillRect(rascunhoArea.x, rascunhoArea.y, rascunhoArea.w, rascunhoArea.h)
    ctx.strokeRect(rascunhoArea.x, rascunhoArea.y, rascunhoArea.w, rascunhoArea.h)
  }
  ctx.restore()
}

export function cantos(r: { x: number; y: number; w: number; h: number }): [number, number][] {
  return [[r.x, r.y], [r.x + r.w, r.y], [r.x, r.y + r.h], [r.x + r.w, r.y + r.h]]
}
