// Guia de área segura do Reels/TikTok/Shorts: mostra (só na prévia, nunca no vídeo exportado)
// onde a interface do aplicativo cobre o vídeo, para não colocar legenda ou texto embaixo dela.

const ZONAS: { x: number; y: number; w: number; h: number; rotulo: string }[] = [
  { x: 0, y: 0, w: 1, h: 0.1, rotulo: 'Topo do app' },
  { x: 0, y: 0.8, w: 1, h: 0.2, rotulo: 'Nome, legenda do post e música' },
  { x: 0.84, y: 0.36, w: 0.16, h: 0.44, rotulo: 'Botões' }
]

export function desenharAreaSegura(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const u = Math.min(w, h) / 400
  for (const z of ZONAS) {
    ctx.save()
    const x = z.x * w, y = z.y * h, zw = z.w * w, zh = z.h * h
    ctx.fillStyle = 'rgba(255, 59, 92, 0.22)'
    ctx.fillRect(x, y, zw, zh)
    ctx.setLineDash([6 * u, 4 * u])
    ctx.strokeStyle = 'rgba(255, 120, 140, 0.9)'
    ctx.lineWidth = 1.5 * u
    ctx.strokeRect(x + 1, y + 1, zw - 2, zh - 2)
    ctx.setLineDash([])
    ctx.fillStyle = '#fff'
    ctx.font = `600 ${Math.max(9, 10 * u)}px "Segoe UI", sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    const vertical = zh > zw * 1.5
    ctx.translate(x + zw / 2, y + zh / 2)
    if (vertical) ctx.rotate(-Math.PI / 2)
    ctx.fillText(z.rotulo, 0, 0)
    ctx.restore()
  }
}
