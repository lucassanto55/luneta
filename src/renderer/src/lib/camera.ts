// Webcam em balão: formato, moldura, posição, enquadramento do rosto, filtro de luz,
// etiqueta com nome, brilho que pulsa com a voz e o que fazer durante o zoom.

import type { WrappedCanvas } from 'mediabunny'
import { BORDAS_PRO, type GeoBalao } from './bordasPro'
import { DIVIDIDA_PADRAO, type LayoutBase, type OpcoesDividida } from './layouts'

export type FormaCamera = 'circulo' | 'squircle' | 'quadrado' | 'paisagem' | 'retrato' | 'pilula'
export type Moldura = 'nenhuma' | 'solida' | 'degrade' | 'anel' | 'neon'
export type NoZoom = 'diminuir' | 'esconder' | 'nada'
export type FiltroCamera = 'natural' | 'quente' | 'frio' | 'pb' | 'claro'

export interface EstiloCamera {
  ativo: boolean
  /** Layout do vídeo inteiro (os trechos da faixa "Layouts" trocam no meio). */
  layout: LayoutBase
  /** Opções da tela dividida do vídeo inteiro (e dos trechos que não têm as suas). */
  dividida: OpcoesDividida
  forma: FormaCamera
  tamanho: number // altura do balão em fração do lado menor do quadro
  x: number // centro do balão (fração da largura)
  y: number // centro do balão (fração da altura)
  espelhar: boolean
  moldura: Moldura
  corBorda: string
  corBorda2: string // segunda cor (degradê e anel)
  espessura: number // 1 = normal
  sombra: boolean
  noZoom: NoZoom
  pulsarAoFalar: boolean
  /** O balão some quando a pessoa fica um tempo sem falar e volta pouco antes de ela falar. */
  esconderNoSilencio: boolean
  enquadramento: number // 1 = imagem inteira; 2 = aproxima o rosto 2×
  focoX: number // centro do recorte na imagem da câmera (0 a 1)
  focoY: number
  filtro: FiltroCamera
  etiqueta: string // texto embaixo do balão ("Lucas · Luneta"); vazio = sem etiqueta
  bordaPro: string | null // borda animada da Luneta Pro (substitui a moldura); null = nenhuma
}

export const CAMERA_PADRAO: EstiloCamera = {
  ativo: true, layout: 'canto', dividida: DIVIDIDA_PADRAO, forma: 'circulo', tamanho: 0.26, x: 0.88, y: 0.8, espelhar: true,
  moldura: 'solida', corBorda: '#ffffff', corBorda2: '#ff4d8d', espessura: 1, sombra: true,
  noZoom: 'diminuir', pulsarAoFalar: false, esconderNoSilencio: false, enquadramento: 1.15, focoX: 0.5, focoY: 0.45, filtro: 'natural', etiqueta: '', bordaPro: null
}

/** Aceita estilos salvos em versões antigas (forma "arredondado"/"retangulo", borda liga/desliga). */
export function normalizarCamera(e: Partial<EstiloCamera> & { borda?: boolean; encolherNoZoom?: boolean }): EstiloCamera {
  const forma = (e.forma as string) === 'arredondado' ? 'squircle' : (e.forma as string) === 'retangulo' ? 'paisagem' : e.forma
  // "Mostrar câmera no vídeo" desligado virou o layout "Só a tela" (que dá para trocar no meio do vídeo).
  const desligada = e.ativo === false && !e.layout
  return {
    ...CAMERA_PADRAO,
    ...e,
    ativo: desligada ? true : e.ativo ?? true,
    layout: desligada ? 'escondida' : e.layout ?? 'canto',
    dividida: { ...DIVIDIDA_PADRAO, ...e.dividida },
    forma: forma ?? CAMERA_PADRAO.forma,
    moldura: e.moldura ?? (e.borda === false ? 'nenhuma' : 'solida'),
    noZoom: e.noZoom ?? (e.encolherNoZoom === false ? 'nada' : 'diminuir')
  }
}

export const FORMAS: { id: FormaCamera; nome: string; proporcao: number }[] = [
  { id: 'circulo', nome: 'Círculo', proporcao: 1 },
  { id: 'squircle', nome: 'Arredondado', proporcao: 1 },
  { id: 'quadrado', nome: 'Quadrado', proporcao: 1 },
  { id: 'pilula', nome: 'Pílula', proporcao: 1.9 },
  { id: 'paisagem', nome: 'Paisagem', proporcao: 16 / 9 },
  { id: 'retrato', nome: 'Retrato', proporcao: 3 / 4 }
]

export const FILTROS: { id: FiltroCamera; nome: string; css: string }[] = [
  { id: 'natural', nome: 'Natural', css: 'none' },
  { id: 'claro', nome: 'Mais claro', css: 'brightness(1.15) contrast(1.05) saturate(1.05)' },
  { id: 'quente', nome: 'Quente', css: 'sepia(0.22) saturate(1.2) brightness(1.04)' },
  { id: 'frio', nome: 'Frio', css: 'saturate(0.85) hue-rotate(10deg) brightness(1.05) contrast(1.05)' },
  { id: 'pb', nome: 'P&B', css: 'grayscale(1) contrast(1.12)' }
]

export const POSICOES: { id: string; nome: string; x: number; y: number }[] = [
  { id: 'sup-esq', nome: 'Em cima, à esquerda', x: 0.12, y: 0.18 },
  { id: 'sup-dir', nome: 'Em cima, à direita', x: 0.88, y: 0.18 },
  { id: 'inf-esq', nome: 'Embaixo, à esquerda', x: 0.12, y: 0.8 },
  { id: 'inf-dir', nome: 'Embaixo, à direita', x: 0.88, y: 0.8 }
]

type Ret = { x: number; y: number; w: number; h: number }
type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D

/** Fator de escala e opacidade do balão conforme o zoom (0 = sem zoom, 1 = zoom máximo). */
export function efeitoZoom(e: EstiloCamera, zoom: number): { escala: number; opacidade: number } {
  if (e.noZoom === 'diminuir') return { escala: 1 - 0.35 * zoom, opacidade: 1 }
  if (e.noZoom === 'esconder') return { escala: 1 - 0.2 * zoom, opacidade: 1 - zoom }
  return { escala: 1, opacidade: 1 }
}

/** Retângulo do balão no quadro final (já com o efeito do zoom e preso dentro do quadro). */
export function retanguloCamera(e: EstiloCamera, outW: number, outH: number, zoom = 0): Ret {
  const lado = Math.min(outW, outH)
  const h = lado * e.tamanho * efeitoZoom(e, zoom).escala
  const w = h * (FORMAS.find((f) => f.id === e.forma)?.proporcao ?? 1)
  const margem = lado * 0.03
  const cx = Math.min(Math.max(e.x * outW, w / 2 + margem), outW - w / 2 - margem)
  const cy = Math.min(Math.max(e.y * outH, h / 2 + margem), outH - h / 2 - margem)
  return { x: cx - w / 2, y: cy - h / 2, w, h }
}

/** Raio dos cantos de cada formato, para desenhar o balão como retângulo arredondado nas trocas de layout. */
export function raioDaForma(forma: FormaCamera, r: Ret): number {
  if (forma === 'circulo') return Math.min(r.w, r.h) / 2
  return forma === 'squircle' ? r.h * 0.3 : forma === 'pilula' ? r.h / 2 : forma === 'quadrado' ? r.h * 0.06 : r.h * 0.1
}

/**
 * A câmera fora do balão comum (tela cheia, tela dividida ou no meio de uma troca de layout):
 * onde fica, o raio dos cantos, a opacidade, quanto da moldura/etiqueta/brilho aparece (1 no
 * balão, 0 em tela cheia) e quanto da sombra.
 */
export interface QuadroCamera { r: Ret; raio: number; alfa: number; enfeite: number; sombra: number }

function contorno(ctx: Ctx, forma: FormaCamera, r: Ret): void {
  ctx.beginPath()
  if (forma === 'circulo') ctx.ellipse(r.x + r.w / 2, r.y + r.h / 2, r.w / 2, r.h / 2, 0, 0, Math.PI * 2)
  else {
    const raio = forma === 'squircle' ? r.h * 0.3 : forma === 'pilula' ? r.h / 2 : forma === 'quadrado' ? r.h * 0.06 : r.h * 0.1
    ctx.roundRect(r.x, r.y, r.w, r.h, raio)
  }
}

const crescer = (r: Ret, d: number): Ret => ({ x: r.x - d, y: r.y - d, w: r.w + 2 * d, h: r.h + 2 * d })

/**
 * Desenha o balão. `zoom` vai de 0 (sem zoom) a 1 (zoom máximo do clique); `t` é o tempo
 * (anima o anel); `voz` vai de 0 a 1 conforme a pessoa fala (faz a moldura pulsar).
 */
export function desenharCamera(
  ctx: Ctx, fonte: CanvasImageSource, fw: number, fh: number, e: EstiloCamera,
  outW: number, outH: number, zoom: number, t = 0, voz = 0, pro = true, presenca = 1, quadro?: QuadroCamera
): void {
  const opacidade = quadro ? quadro.alfa : efeitoZoom(e, zoom).opacidade * presenca
  if (opacidade <= 0.01) return
  // Moldura, borda, brilho e etiqueta são do balão: somem aos poucos quando a câmera vira tela cheia ou metade do vídeo.
  const enfeite = quadro ? quadro.enfeite : 1
  const comEnfeite = enfeite > 0.01
  const pulso = e.pulsarAoFalar ? voz * enfeite : 0
  const base = quadro ? quadro.r : retanguloCamera(e, outW, outH, zoom)
  const r = crescer(base, base.h * 0.025 * pulso) // cresce de leve enquanto a pessoa fala
  const u = Math.min(outW, outH) / 1080
  const esp = Math.max(1.5, 5 * u * e.espessura)
  // O formato do balão; fora dele (tela cheia, dividida, trocas de layout), retângulo arredondado.
  const desenho = (c: Ctx, x: Ret): void => {
    if (!quadro) { contorno(c, e.forma, x); return }
    c.beginPath()
    c.roundRect(x.x, x.y, x.w, x.h, Math.max(0, Math.min(quadro.raio + (x.w - base.w) / 2, x.w / 2, x.h / 2)))
  }

  // Recorte da imagem da câmera: proporção do balão, aproximado e centrado no rosto.
  const alvo = r.w / r.h
  let sw = fw, sh = fh
  if (fw / fh > alvo) sw = fh * alvo
  else sh = fw / alvo
  sw /= e.enquadramento
  sh /= e.enquadramento
  const sx = Math.min(Math.max(e.focoX * fw - sw / 2, 0), fw - sw)
  const sy = Math.min(Math.max(e.focoY * fh - sh / 2, 0), fh - sh)

  ctx.save()
  ctx.globalAlpha = opacidade

  // Borda animada da Pro: substitui a moldura comum (só com a licença Pro).
  const borda = pro && e.bordaPro && comEnfeite ? BORDAS_PRO.find((b) => b.id === e.bordaPro) : undefined
  const kb = Math.min(r.w, r.h) / 200
  const geo: GeoBalao | null = borda
    ? { cx: r.x + r.w / 2, cy: r.y + r.h / 2, rx: r.w / 2, ry: r.h / 2, k: kb,
      // Ainda redondo: o círculo de sempre, também quando o balão tem posição própria num trecho.
      redondo: e.forma === 'circulo' && (!quadro || quadro.raio >= Math.min(base.w, base.h) / 2 - 0.5), contorno: (c, d) => desenho(c, crescer(r, d * kb)) }
    : null
  const moldura: Moldura = borda || !comEnfeite ? 'nenhuma' : e.moldura
  const alfaEnfeite = opacidade * enfeite

  // O anel fica separado do rosto por uma pequena folga (como nos stories).
  const fora = moldura === 'anel' ? crescer(r, esp * 1.6) : r

  const sombra = quadro ? quadro.sombra : 1
  if (e.sombra && sombra > 0.01) {
    ctx.save()
    ctx.globalAlpha = opacidade * sombra
    ctx.shadowColor = 'rgba(0,0,0,0.45)'
    ctx.shadowBlur = 40 * u
    ctx.shadowOffsetY = 12 * u
    ctx.fillStyle = '#000'
    desenho(ctx, fora)
    ctx.fill()
    ctx.restore()
  }

  ctx.globalAlpha = alfaEnfeite
  if (borda?.atras && geo) { ctx.save(); borda.atras(ctx, geo, t, voz); ctx.restore() }

  if (moldura === 'anel') {
    // Anel em degradê girando devagar, com uma folga escura entre o anel e a imagem.
    const g = ctx.createConicGradient(t * 1.2, r.x + r.w / 2, r.y + r.h / 2)
    g.addColorStop(0, e.corBorda)
    g.addColorStop(0.5, e.corBorda2)
    g.addColorStop(1, e.corBorda)
    ctx.fillStyle = g
    desenho(ctx, fora)
    ctx.fill()
    ctx.fillStyle = '#0b0b10'
    desenho(ctx, crescer(r, esp * 0.6))
    ctx.fill()
  }
  ctx.globalAlpha = opacidade

  // Imagem da câmera
  ctx.save()
  desenho(ctx, r)
  ctx.clip()
  const filtro = FILTROS.find((f) => f.id === e.filtro)?.css ?? 'none'
  if (filtro !== 'none') ctx.filter = filtro
  if (e.espelhar) {
    ctx.translate(r.x * 2 + r.w, 0)
    ctx.scale(-1, 1)
  }
  ctx.drawImage(fonte, sx, sy, sw, sh, r.x, r.y, r.w, r.h)
  ctx.restore()
  if (!comEnfeite) { ctx.restore(); return }
  ctx.globalAlpha = alfaEnfeite

  if (borda?.frente && geo) { ctx.save(); borda.frente(ctx, geo, t, voz); ctx.restore() }

  // Molduras desenhadas por cima da borda
  if (moldura === 'solida' || moldura === 'degrade' || moldura === 'neon') {
    desenho(ctx, r)
    ctx.lineWidth = esp
    if (moldura === 'degrade') {
      const g = ctx.createLinearGradient(r.x, r.y, r.x + r.w, r.y + r.h)
      g.addColorStop(0, e.corBorda)
      g.addColorStop(1, e.corBorda2)
      ctx.strokeStyle = g
    } else ctx.strokeStyle = e.corBorda
    if (moldura === 'neon') {
      ctx.shadowColor = e.corBorda
      ctx.shadowBlur = (18 + 30 * pulso) * u
      ctx.stroke()
      ctx.shadowBlur = (8 + 12 * pulso) * u
    }
    ctx.stroke()
  }

  // Brilho da voz: um halo extra que acende enquanto a pessoa fala (qualquer moldura).
  if (pulso > 0.05 && moldura !== 'neon' && !borda) {
    ctx.save()
    desenho(ctx, fora)
    ctx.lineWidth = esp * 0.8
    ctx.strokeStyle = moldura === 'nenhuma' ? 'rgba(255,255,255,0.9)' : e.corBorda
    ctx.shadowColor = moldura === 'nenhuma' ? '#ffffff' : e.corBorda
    ctx.shadowBlur = 30 * u * pulso
    ctx.globalAlpha = opacidade * pulso
    ctx.stroke()
    ctx.restore()
  }

  // Etiqueta com nome, em forma de pílula logo abaixo do balão.
  if (e.etiqueta.trim()) {
    const tam = Math.max(12, 26 * u * Math.min(1.4, e.tamanho / 0.26))
    ctx.font = `600 ${tam}px "DS Inter", "Segoe UI", sans-serif`
    const texto = e.etiqueta.trim()
    const largura = ctx.measureText(texto).width + tam * 1.4
    const altura = tam * 1.7
    const cx = fora.x + fora.w / 2
    let y = fora.y + fora.h + tam * 0.45
    if (y + altura > outH - tam * 0.3) y = fora.y - altura - tam * 0.45 // sem espaço embaixo: vai para cima
    ctx.shadowColor = 'rgba(0,0,0,0.35)'
    ctx.shadowBlur = 16 * u
    ctx.fillStyle = 'rgba(12,12,18,0.82)'
    ctx.beginPath()
    ctx.roundRect(cx - largura / 2, y, largura, altura, altura / 2)
    ctx.fill()
    ctx.shadowColor = 'transparent'
    ctx.fillStyle = '#ffffff'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(texto, cx, y + altura / 2 + tam * 0.03)
  }
  ctx.restore()
}

/** Volume da voz (0 a 1) a cada 1/30 s, para a moldura pulsar quando a pessoa fala. */
export async function envelopeDaVoz(dados: ArrayBuffer): Promise<Float32Array> {
  const ctx = new OfflineAudioContext(1, 1, 48000)
  const audio = await ctx.decodeAudioData(dados.slice(0))
  const canal = audio.getChannelData(0)
  const passo = Math.round(audio.sampleRate / 30)
  const niveis = new Float32Array(Math.ceil(canal.length / passo))
  for (let i = 0; i < niveis.length; i++) {
    let soma = 0
    const fim = Math.min(canal.length, (i + 1) * passo)
    for (let j = i * passo; j < fim; j++) soma += canal[j] * canal[j]
    niveis[i] = Math.sqrt(soma / Math.max(1, fim - i * passo))
  }
  // Normaliza pelo percentil 95 (um grito isolado não deixa o resto apagado) e suaviza.
  const ordenados = Float32Array.from(niveis).sort()
  const ref = ordenados[Math.floor(ordenados.length * 0.95)] || 1
  let anterior = 0
  for (let i = 0; i < niveis.length; i++) {
    const n = Math.min(1, Math.max(0, (niveis[i] / ref - 0.15) / 0.85))
    anterior = n > anterior ? n : anterior * 0.8 + n * 0.2 // sobe rápido, desce devagar
    niveis[i] = anterior
  }
  return niveis
}

/**
 * Lê os quadros da câmera em sequência durante a exportação (bem mais rápido que procurar
 * cada quadro). Os pedidos precisam vir em ordem crescente de tempo, como a exportação faz.
 */
export class LeitorCamera {
  private atual: WrappedCanvas | null = null
  private proximo: WrappedCanvas | null = null
  private acabou = false

  private constructor(private gerador: AsyncGenerator<WrappedCanvas, void, unknown>, readonly largura: number, readonly altura: number) {}

  static async abrir(dados: ArrayBuffer): Promise<LeitorCamera | null> {
    // A biblioteca de vídeo só carrega quando a câmera é aberta (não pesa na abertura do app).
    const { ALL_FORMATS, BufferSource, CanvasSink, Input } = await import('mediabunny')
    const input = new Input({ source: new BufferSource(dados), formats: ALL_FORMATS })
    const trilha = await input.getPrimaryVideoTrack()
    if (!trilha) return null
    // Pool de 4 telas reaproveitadas: guardamos a atual e a próxima, então 4 é folgado.
    const sink = new CanvasSink(trilha, { poolSize: 4 })
    const [largura, altura] = await Promise.all([trilha.getDisplayWidth(), trilha.getDisplayHeight()])
    return new LeitorCamera(sink.canvases(), largura, altura)
  }

  /** Quadro da câmera no instante `t` (tempo da câmera, em segundos), ou null fora do vídeo dela. */
  async em(t: number): Promise<CanvasImageSource | null> {
    if (t < 0) return null
    while (!this.acabou) {
      if (!this.proximo) {
        const r = await this.gerador.next()
        if (r.done) { this.acabou = true; break }
        this.proximo = r.value
      }
      if (this.proximo.timestamp <= t) {
        this.atual = this.proximo
        this.proximo = null
      } else break
    }
    if (this.acabou && this.atual && t > this.atual.timestamp + this.atual.duration + 0.5) return null
    return this.atual?.canvas ?? null
  }

  async fechar(): Promise<void> {
    await this.gerador.return()
  }
}

const presencas = new WeakMap<Float32Array, Float32Array>()

/**
 * Para "sumir quando você não está falando": presença do balão (0 a 1) a cada 1/30 s, calculada
 * do volume da voz. Some depois de 2 s sem fala e reaparece 0,3 s antes de a pessoa voltar a
 * falar (a gravação já existe inteira, então dá para olhar um pouco à frente). Muda em 0,3 s.
 */
export function presencaDaVoz(niveis: Float32Array): Float32Array {
  const pronta = presencas.get(niveis)
  if (pronta) return pronta
  const n = niveis.length
  const ANTES = 60, DEPOIS = 9, RAMPA = 9 // 2 s de silêncio, 0,3 s de antecipação e de transição
  const soma = new Int32Array(n + 1)
  for (let i = 0; i < n; i++) soma[i + 1] = soma[i] + (niveis[i] > 0.1 ? 1 : 0)
  const p = new Float32Array(n)
  let atual = 1
  for (let i = 0; i < n; i++) {
    const de = Math.max(0, i - ANTES), ate = Math.min(n, i + DEPOIS + 1)
    const alvo = soma[ate] - soma[de] > 0 ? 1 : 0
    atual += Math.min(Math.max(alvo - atual, -1 / RAMPA), 1 / RAMPA)
    p[i] = atual
  }
  presencas.set(niveis, p)
  return p
}
