// Atalhos de teclado na tela: quando a pessoa aperta Ctrl+C, Enter, Esc..., aparece um
// "teclado" de vidro no vídeo. Repetir o mesmo atalho em seguida vira um contador (×3).

import type { EventoTecla } from '../../../shared/tipos'

export interface EstiloTeclas {
  ativo: boolean
  posicaoY: number // 0 = topo, 1 = base do quadro
  tamanho: number
}

export const TECLAS_PADRAO: EstiloTeclas = { ativo: true, posicaoY: 0.92, tamanho: 1 }

/** Atalho pronto para desenhar: tempo em segundos e quantas vezes seguidas foi apertado. */
export interface Atalho {
  t: number
  teclas: string[]
  vezes: number
}

const VISIVEL = 1.3 // segundos na tela depois do último aperto
const ENTRAR = 0.14
const SAIR = 0.25

/** Junta repetições seguidas do mesmo atalho (ex.: Ctrl+Z, Ctrl+Z, Ctrl+Z → ×3). */
export function prepararAtalhos(eventos: EventoTecla[], deslocamentoSeg: number): Atalho[] {
  const lista: Atalho[] = []
  for (const e of eventos) {
    const t = e.t / 1000 + deslocamentoSeg
    const ultimo = lista.at(-1)
    const igual = ultimo && ultimo.teclas.join('+') === e.teclas.join('+') && t - ultimo.t < VISIVEL
    lista.push({ t, teclas: e.teclas, vezes: igual ? ultimo.vezes + 1 : 1 })
  }
  return lista
}

/** O atalho visível em `t` (o mais recente que ainda não sumiu). */
export function atalhoEm(lista: Atalho[], t: number): Atalho | null {
  // Busca binária: último atalho com início <= t.
  let a = 0, b = lista.length - 1, achado = -1
  while (a <= b) {
    const m = (a + b) >> 1
    if (lista[m].t <= t) { achado = m; a = m + 1 } else b = m - 1
  }
  const at = lista[achado]
  return at && t - at.t < VISIVEL ? at : null
}

const suave = (x: number): number => 1 - (1 - Math.min(Math.max(x, 0), 1)) ** 3

export function desenharTeclas(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  lista: Atalho[],
  estilo: EstiloTeclas,
  t: number,
  outW: number,
  outH: number
): void {
  if (!estilo.ativo) return
  const at = atalhoEm(lista, t)
  if (!at) return
  const idade = t - at.t
  // Entra com um "pop" (só no 1º aperto; repetições só trocam o contador) e sai suave.
  const entrada = at.vezes > 1 ? 1 : suave(idade / ENTRAR)
  const saida = 1 - suave((idade - (VISIVEL - SAIR)) / SAIR)
  const alfa = Math.min(entrada, saida)
  if (alfa <= 0) return

  const u = (Math.min(outW, outH) / 1080) * estilo.tamanho
  const altura = 62 * u, raio = 14 * u, folga = 10 * u, borda = 12 * u
  ctx.save()
  ctx.font = `600 ${27 * u}px "Inter", 'Segoe UI', sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const larguras = at.teclas.map((k) => Math.max(altura, ctx.measureText(k).width + 34 * u))
  const contador = at.vezes > 1 ? `×${at.vezes}` : ''
  const larguraContador = contador ? ctx.measureText(contador).width + 18 * u : 0
  const total = larguras.reduce((s, w) => s + w, 0) + folga * (larguras.length - 1) + larguraContador + borda * 2
  const alturaTotal = altura + borda * 2

  const cx = outW / 2, cy = estilo.posicaoY * outH
  const escala = 0.92 + 0.08 * entrada
  ctx.globalAlpha = alfa
  ctx.translate(cx, cy)
  ctx.scale(escala, escala)
  const x0 = -total / 2, y0 = -alturaTotal / 2

  // Base de vidro escuro.
  ctx.shadowColor = 'rgba(0,0,0,0.45)'
  ctx.shadowBlur = 30 * u
  ctx.shadowOffsetY = 10 * u
  ctx.fillStyle = 'rgba(12,14,24,0.82)'
  ctx.beginPath()
  ctx.roundRect(x0, y0, total, alturaTotal, raio + borda * 0.7)
  ctx.fill()
  ctx.shadowColor = 'transparent'
  ctx.strokeStyle = 'rgba(255,255,255,0.14)'
  ctx.lineWidth = 1.5 * u
  ctx.stroke()

  // Cada tecla: um "botão" com borda inferior mais grossa, como uma tecla de verdade.
  let x = x0 + borda
  const y = y0 + borda
  at.teclas.forEach((k, i) => {
    const w = larguras[i]
    ctx.fillStyle = 'rgba(255,255,255,0.06)'
    ctx.beginPath()
    ctx.roundRect(x, y + 4 * u, w, altura - 4 * u, raio)
    ctx.fill()
    const g = ctx.createLinearGradient(0, y, 0, y + altura)
    g.addColorStop(0, 'rgba(255,255,255,0.2)')
    g.addColorStop(1, 'rgba(255,255,255,0.09)')
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.roundRect(x, y, w, altura - 5 * u, raio)
    ctx.fill()
    ctx.strokeStyle = 'rgba(255,255,255,0.22)'
    ctx.lineWidth = 1 * u
    ctx.stroke()
    ctx.fillStyle = '#f4f7ff'
    ctx.fillText(k, x + w / 2, y + (altura - 5 * u) / 2 + 1 * u)
    x += w + folga
  })
  if (contador) {
    ctx.fillStyle = '#b9a7ff'
    ctx.textAlign = 'left'
    ctx.fillText(contador, x - folga + 12 * u, y + altura / 2)
  }
  ctx.restore()
}

/** Retângulo aproximado ocupado pelas teclas (para arrastar na prévia). */
export function alturaTeclas(estilo: EstiloTeclas, outH: number, outW: number): number {
  return (86 * Math.min(outW, outH) / 1080) * estilo.tamanho / outH
}
