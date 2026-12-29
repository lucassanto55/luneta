// Marca d'água da versão grátis: "Feito com Luneta" num selo no canto inferior direito da gravação.
// Discreta (não atrapalha o vídeo), mas visível: cada vídeo publicado divulga a Luneta.

const SIMBOLO = `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 100 100">
<defs>
<linearGradient id="l" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#8be8ff"/><stop offset="1" stop-color="#b9a7ff"/></linearGradient>
<linearGradient id="u" x1=".2" y1="0" x2=".8" y2="1"><stop offset="0" stop-color="#ecfbff"/><stop offset=".55" stop-color="#9fe6ff"/><stop offset="1" stop-color="#a99bff"/></linearGradient>
<mask id="c"><rect width="100" height="100" fill="#fff"/><circle cx="58" cy="44" r="18" fill="#000"/></mask>
</defs>
<circle cx="50" cy="50" r="40" fill="none" stroke="url(#l)" stroke-width="7"/>
<circle cx="47" cy="52" r="21" fill="url(#u)" mask="url(#c)"/>
<circle cx="64" cy="46" r="4" fill="#fff"/>
</svg>`

let imagem: HTMLImageElement | null = null
let carregando: Promise<void> | null = null

/** Carrega o símbolo (precisa estar pronto antes de exportar). */
export function carregarMarca(): Promise<void> {
  carregando ??= new Promise((ok) => {
    const img = new Image()
    img.onload = () => { imagem = img; ok() }
    img.onerror = () => ok() // sem o símbolo, o texto ainda sai
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(SIMBOLO)
  })
  return carregando
}

/**
 * Desenha o selo dentro da área da gravação (canto inferior direito da tela gravada), não no fundo:
 * cortar a moldura do vídeo não tira a marca sem cortar também o conteúdo.
 */
export function desenharMarcaDagua(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  outW: number,
  outH: number,
  area: { x0: number; y0: number; cw: number; ch: number } = { x0: 0, y0: 0, cw: outW, ch: outH }
): void {
  const u = Math.min(outW, outH) / 1080
  const altura = 60 * u, folga = 18 * u, margem = 18 * u, simbolo = 34 * u
  ctx.save()
  ctx.font = `600 ${25 * u}px "Inter", 'Segoe UI', sans-serif`
  ctx.textBaseline = 'middle'
  const texto = 'Feito com Luneta'
  const largura = folga + simbolo + 11 * u + ctx.measureText(texto).width + folga
  const x = Math.max(0, area.x0 + area.cw - margem - largura), y = Math.max(0, area.y0 + area.ch - margem - altura)
  ctx.globalAlpha = 0.92
  ctx.fillStyle = 'rgba(10,12,22,0.62)'
  ctx.beginPath()
  ctx.roundRect(x, y, largura, altura, altura / 2)
  ctx.fill()
  ctx.strokeStyle = 'rgba(255,255,255,0.18)'
  ctx.lineWidth = 1.2 * u
  ctx.stroke()
  if (imagem) ctx.drawImage(imagem, x + folga, y + (altura - simbolo) / 2, simbolo, simbolo)
  ctx.fillStyle = '#f2f6ff'
  ctx.fillText(texto, x + folga + simbolo + 11 * u, y + altura / 2 + 1 * u)
  ctx.restore()
}
