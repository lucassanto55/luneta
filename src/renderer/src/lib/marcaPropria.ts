// "Sua marca no vídeo" (Luneta Pro): o logo ou o nome da pessoa num canto da gravação, no lugar
// do selo "Feito com Luneta". Vale para todos os vídeos e fica guardada neste computador.

export type Canto = 'sup-esq' | 'sup-dir' | 'inf-esq' | 'inf-dir'

export interface MarcaPropria {
  ativo: boolean
  /** Logo já reduzido (data URL PNG), ou null para usar só o texto. */
  logo: string | null
  texto: string
  canto: Canto
  /** 0,5 a 2 (1 = tamanho padrão). */
  escala: number
  /** 0,3 a 1. */
  opacidade: number
}

export const MARCA_PADRAO: MarcaPropria = { ativo: false, logo: null, texto: '', canto: 'inf-dir', escala: 1, opacidade: 0.9 }

export const CANTOS: { id: Canto; nome: string }[] = [
  { id: 'sup-esq', nome: 'Em cima, à esquerda' },
  { id: 'sup-dir', nome: 'Em cima, à direita' },
  { id: 'inf-esq', nome: 'Embaixo, à esquerda' },
  { id: 'inf-dir', nome: 'Embaixo, à direita' }
]

const CHAVE = 'luneta:marcaPropria'

export function lerMarca(): MarcaPropria {
  try { return { ...MARCA_PADRAO, ...JSON.parse(localStorage.getItem(CHAVE) ?? '{}') } } catch { return MARCA_PADRAO }
}

export function salvarMarca(m: MarcaPropria): boolean {
  try { localStorage.setItem(CHAVE, JSON.stringify(m)); return true } catch { return false }
}

export const temConteudo = (m: MarcaPropria): boolean => !!m.logo || m.texto.trim().length > 0

/** Lê o arquivo escolhido e devolve o logo reduzido (no máximo 600 px), em PNG. */
export function prepararLogo(arquivo: File): Promise<string> {
  return new Promise((ok, erro) => {
    if (!/^image\/(png|jpeg|svg\+xml|webp)$/.test(arquivo.type)) return erro(new Error('Use uma imagem PNG, JPG, SVG ou WEBP.'))
    if (arquivo.size > 8 * 1024 * 1024) return erro(new Error('A imagem passa de 8 MB.'))
    const url = URL.createObjectURL(arquivo)
    const img = new Image()
    img.onload = () => {
      URL.revokeObjectURL(url)
      const w0 = img.naturalWidth || 600, h0 = img.naturalHeight || 600
      const k = Math.min(1, 600 / Math.max(w0, h0))
      const c = document.createElement('canvas')
      c.width = Math.max(1, Math.round(w0 * k))
      c.height = Math.max(1, Math.round(h0 * k))
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
      ok(c.toDataURL('image/png'))
    }
    img.onerror = () => { URL.revokeObjectURL(url); erro(new Error('Não consegui abrir essa imagem.')) }
    img.src = url
  })
}

export function carregarLogo(dataUrl: string): Promise<HTMLImageElement | null> {
  return new Promise((ok) => {
    const img = new Image()
    img.onload = () => ok(img)
    img.onerror = () => ok(null)
    img.src = dataUrl
  })
}

/** Desenha a marca dentro da área da gravação, no canto escolhido. */
export function desenharMarcaPropria(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  outW: number,
  outH: number,
  area: { x0: number; y0: number; cw: number; ch: number },
  m: MarcaPropria,
  logo: CanvasImageSource | null
): void {
  const u = Math.min(outW, outH) / 1080
  const margem = 22 * u
  const texto = m.texto.trim()
  ctx.save()
  ctx.globalAlpha = Math.min(1, Math.max(0.3, m.opacidade))
  let w = 0, h = 0
  if (logo) {
    const lw = (logo as HTMLImageElement).naturalWidth || (logo as { width: number }).width
    const lh = (logo as HTMLImageElement).naturalHeight || (logo as { height: number }).height
    // Logo ocupa uma área parecida, seja ele largo ou quadrado.
    h = 70 * u * m.escala
    w = (lw / lh) * h
    const maxW = area.cw * 0.32
    if (w > maxW) { w = maxW; h = (lh / lw) * w }
  }
  const fonte = 26 * u * m.escala
  ctx.font = `650 ${fonte}px "Inter", 'Segoe UI', sans-serif`
  const larguraTexto = texto ? ctx.measureText(texto).width : 0
  const vao = logo && texto ? 12 * u * m.escala : 0
  const larguraTotal = w + vao + larguraTexto
  const alturaTotal = Math.max(h, texto ? fonte * 1.3 : 0)
  const esquerda = m.canto.endsWith('esq'), cima = m.canto.startsWith('sup')
  const x = esquerda ? area.x0 + margem : area.x0 + area.cw - margem - larguraTotal
  const y = cima ? area.y0 + margem : area.y0 + area.ch - margem - alturaTotal
  if (logo) ctx.drawImage(logo, x, y + (alturaTotal - h) / 2, w, h)
  if (texto) {
    ctx.textBaseline = 'middle'
    // Contorno leve: o texto continua legível sobre tela clara ou escura.
    ctx.lineJoin = 'round'
    ctx.lineWidth = 5 * u * m.escala
    ctx.strokeStyle = 'rgba(8,10,20,0.55)'
    ctx.strokeText(texto, x + w + vao, y + alturaTotal / 2)
    ctx.fillStyle = '#ffffff'
    ctx.fillText(texto, x + w + vao, y + alturaTotal / 2)
  }
  ctx.restore()
}
