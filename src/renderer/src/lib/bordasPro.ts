// Bordas animadas da câmera, só da Luneta Pro (aprovadas pelo usuário em 15/10/2026: as 17 das
// prévias). Funcionam em qualquer formato do balão: o que contorna a borda segue o próprio
// contorno; o que fica em volta (partículas, órbitas, discos) usa uma elipse que envolve o balão.
// Tudo é função do tempo, sem sorteio por quadro: a prévia e a exportação saem iguais.

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D
const TAU = Math.PI * 2
const DUR = 12
const P = (t: number, m = 1): number => (t / DUR) * TAU * m
const rnd = (s: number): number => { const v = Math.sin(s * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v) }

/** O balão: centro, semi-eixos, unidade (1 = 1/100 do raio menor) e o contorno crescido de `d` unidades. */
export interface GeoBalao {
  cx: number; cy: number; rx: number; ry: number; k: number
  redondo: boolean
  contorno: (ctx: Ctx, d: number) => void
}
interface Borda {
  id: string
  nome: string
  atras?: (x: Ctx, g: GeoBalao, t: number, voz: number) => void
  frente?: (x: Ctx, g: GeoBalao, t: number, voz: number) => void
}

/** Ponto na borda (crescida de `d` unidades) no ângulo `a`; formatos retos usam uma superelipse. */
function ponto(g: GeoBalao, a: number, d: number): [number, number] {
  const rx = g.rx + d * g.k, ry = g.ry + d * g.k, c = Math.cos(a), s = Math.sin(a)
  if (g.redondo) return [g.cx + c * rx, g.cy + s * ry]
  const n = 5
  return [g.cx + Math.sign(c) * Math.pow(Math.abs(c), 2 / n) * rx, g.cy + Math.sign(s) * Math.pow(Math.abs(s), 2 / n) * ry]
}
function arcoBorda(x: Ctx, g: GeoBalao, d: number, a0: number, a1: number, passo = 0.04): void {
  x.beginPath()
  for (let a = a0; a <= a1 + 1e-6; a += passo) { const [px, py] = ponto(g, a, d); if (a === a0) x.moveTo(px, py); else x.lineTo(px, py) }
}
function brilho(x: Ctx, px: number, py: number, r: number, a: number): void {
  const gr = x.createRadialGradient(px, py, 0, px, py, r * 4); gr.addColorStop(0, `rgba(255,255,255,${a})`); gr.addColorStop(1, 'rgba(255,255,255,0)')
  x.fillStyle = gr; x.fillRect(px - r * 4, py - r * 4, r * 8, r * 8)
  x.strokeStyle = `rgba(255,255,255,${a * 0.6})`; x.lineWidth = Math.max(0.6, r * 0.35)
  x.beginPath(); x.moveTo(px - r * 5, py); x.lineTo(px + r * 5, py); x.moveTo(px, py - r * 5); x.lineTo(px, py + r * 5); x.stroke()
}
const fino = (x: Ctx, g: GeoBalao, cor = 'rgba(220,228,245,.35)', d = 3): void => { x.strokeStyle = cor; x.lineWidth = 1.5 * g.k; g.contorno(x, d); x.stroke() }

/** Disco/anel inclinado em volta do balão; `frente` desenha só a metade de baixo (passa na frente). */
function anelInclinado(x: Ctx, g: GeoBalao, frente: boolean, rot: number, achatar: number, raios: number[], cor: (i: number, a: number) => string, lw: number): void {
  const R = Math.max(g.rx, g.ry)
  x.save(); x.translate(g.cx, g.cy); x.rotate(rot); x.scale(1, achatar); x.lineWidth = lw
  raios.forEach((raio, i) => {
    for (let a = frente ? 0 : Math.PI; a < (frente ? Math.PI : TAU); a += 0.04) {
      x.strokeStyle = cor(i, a); x.beginPath(); x.arc(0, 0, R + raio * g.k, a, a + 0.045); x.stroke()
    }
  })
  x.restore()
}

export const BORDAS_PRO: Borda[] = [
  { id: 'anel-gira', nome: 'Anel que gira', frente: (x, g, t) => {
    const gr = x.createConicGradient(P(t, 3), g.cx, g.cy); ['#8be8ff', '#b9a7ff', '#ff5c8a', '#8be8ff'].forEach((c, i) => gr.addColorStop(i / 3, c))
    x.strokeStyle = gr; x.lineWidth = 6 * g.k; g.contorno(x, 5); x.stroke()
  } },
  { id: 'neon-respira', nome: 'Neon que respira', frente: (x, g, t, voz) => {
    const b = 0.5 + 0.5 * Math.sin(P(t, 3))
    x.shadowColor = '#8be8ff'; x.shadowBlur = (8 + 22 * Math.max(b, voz)) * g.k; x.strokeStyle = '#8be8ff'; x.lineWidth = 3.5 * g.k
    g.contorno(x, 4); x.stroke(); x.stroke(); x.shadowBlur = 0
  } },
  { id: 'cometa', nome: 'Cometa', frente: (x, g, t) => {
    fino(x, g, 'rgba(255,255,255,.14)', 5)
    const a0 = P(t, 4) % TAU; x.lineWidth = 5 * g.k; x.lineCap = 'round'
    for (let i = 0; i < 30; i++) { x.strokeStyle = `rgba(${i > 26 ? '255,255,255' : '139,232,255'},${i / 30})`; arcoBorda(x, g, 5, a0 + i * 0.04, a0 + i * 0.04 + 0.05, 0.025); x.stroke() }
    x.lineCap = 'butt'
  } },
  { id: 'arco-iris', nome: 'Arco-íris', frente: (x, g, t) => {
    const gr = x.createConicGradient(-P(t, 2), g.cx, g.cy); for (let i = 0; i <= 6; i++) gr.addColorStop(i / 6, `hsl(${i * 60},90%,65%)`)
    x.shadowColor = 'rgba(255,255,255,.4)'; x.shadowBlur = 10 * g.k; x.strokeStyle = gr; x.lineWidth = 6 * g.k; g.contorno(x, 5); x.stroke(); x.shadowBlur = 0
  } },
  { id: 'pontilhado', nome: 'Pontilhado', frente: (x, g, t) => {
    x.strokeStyle = '#b9a7ff'; x.lineWidth = 5 * g.k; x.lineCap = 'round'; x.setLineDash([0.1, 13 * g.k]); x.lineDashOffset = -t * 18 * g.k
    g.contorno(x, 9); x.stroke(); x.setLineDash([]); x.lineCap = 'butt'
    fino(x, g, 'rgba(185,167,255,.35)', 2)
  } },
  { id: 'barras-som', nome: 'Barras de som', frente: (x, g, t, voz) => {
    x.lineWidth = 3.2 * g.k; x.lineCap = 'round'
    for (let i = 0; i < 56; i++) {
      const a = (i / 56) * TAU, sint = Math.abs(Math.sin(t * 3.5 + i * 0.7) * Math.sin(t * 1.6 + i * 0.23))
      const v = Math.max(sint * 0.45, voz * (0.6 + 0.4 * rnd(i + Math.floor(t * 15)))), l = 4 + v * 24
      const [x1, y1] = ponto(g, a, 8), [x2, y2] = ponto(g, a, 8 + l)
      x.strokeStyle = `hsl(${190 + v * 80},90%,72%)`; x.beginPath(); x.moveTo(x1, y1); x.lineTo(x2, y2); x.stroke()
    }
    x.lineCap = 'butt'
  } },
  { id: 'planeta-orbita', nome: 'Planeta em órbita', frente: (x, g, t) => {
    x.strokeStyle = 'rgba(185,167,255,.5)'; x.lineWidth = 1.6 * g.k; x.beginPath(); x.ellipse(g.cx, g.cy, g.rx + 14 * g.k, g.ry + 14 * g.k, 0, 0, TAU); x.stroke()
    const a = P(t, 2), pos = (b: number): [number, number] => [g.cx + Math.cos(b) * (g.rx + 14 * g.k), g.cy + Math.sin(b) * (g.ry + 14 * g.k)]
    for (let i = 0; i < 14; i++) { const [px, py] = pos(a - i * 0.06); x.fillStyle = `rgba(139,232,255,${i / 30})`; x.beginPath(); x.arc(px, py, 3.5 * g.k, 0, TAU); x.fill() }
    const [px, py] = pos(a), gr = x.createRadialGradient(px - 3 * g.k, py - 3 * g.k, 0, px, py, 11 * g.k); gr.addColorStop(0, '#fff'); gr.addColorStop(1, '#ff5c8a')
    x.shadowColor = '#ff5c8a'; x.shadowBlur = 16 * g.k; x.fillStyle = gr; x.beginPath(); x.arc(px, py, 10 * g.k, 0, TAU); x.fill(); x.shadowBlur = 0
  } },
  { id: 'aneis-duplos', nome: 'Anéis duplos', frente: (x, g, t) => {
    x.lineWidth = 4 * g.k; x.lineCap = 'round'
    for (let n = 0; n < 3; n++) {
      const a = P(t, 3) + (n * TAU) / 3; x.strokeStyle = '#8be8ff'; x.beginPath(); x.ellipse(g.cx, g.cy, g.rx + 6 * g.k, g.ry + 6 * g.k, 0, a, a + 1.4); x.stroke()
      const b = -P(t, 2) + (n * TAU) / 3; x.strokeStyle = '#ff5c8a'; x.beginPath(); x.ellipse(g.cx, g.cy, g.rx + 15 * g.k, g.ry + 15 * g.k, 0, b, b + 1); x.stroke()
    }
    x.lineCap = 'butt'
  } },
  { id: 'plasma', nome: 'Plasma', frente: (x, g, t) => {
    x.globalCompositeOperation = 'lighter'; x.lineWidth = 3 * g.k
    ;['rgba(236,72,153,.7)', 'rgba(139,92,246,.7)', 'rgba(34,211,238,.7)'].forEach((cor, n) => {
      x.strokeStyle = cor; x.beginPath()
      for (let a = 0; a <= TAU + 0.05; a += 0.05) { const [px, py] = ponto(g, a, 8 + Math.sin(a * 5 + P(t, 3) * (n + 1) + n) * 4); if (a === 0) x.moveTo(px, py); else x.lineTo(px, py) }
      x.stroke()
    })
    x.globalCompositeOperation = 'source-over'
  } },
  { id: 'estrelas-sobem', nome: 'Estrelas que sobem', frente: (x, g, t) => {
    fino(x, g)
    for (let i = 0; i < 22; i++) {
      const f = ((t / DUR) * 2 + rnd(i + 200)) % 1, a = -Math.PI / 2 + (rnd(i + 201) - 0.5) * 2.6, al = Math.sin(f * Math.PI) * 0.9
      const [px, py] = ponto(g, a, 6 + f * 46)
      if (rnd(i + 202) < 0.3) brilho(x, px, py, 1.2 * g.k, al * 0.8)
      else { x.fillStyle = `rgba(235,240,255,${al})`; x.beginPath(); x.arc(px, py, 1.3 * g.k, 0, TAU); x.fill() }
    }
  } },
  { id: 'buraco-negro', nome: 'Buraco negro',
    atras: (x, g, t) => {
      const R = Math.max(g.rx, g.ry), gr = x.createRadialGradient(g.cx, g.cy, R, g.cx, g.cy, R + 40 * g.k)
      gr.addColorStop(0, 'rgba(255,214,170,.25)'); gr.addColorStop(1, 'rgba(255,214,170,0)'); x.fillStyle = gr; x.fillRect(g.cx - R - 50 * g.k, g.cy - R - 50 * g.k, 2 * R + 100 * g.k, 2 * R + 100 * g.k)
      anelInclinado(x, g, false, -0.25, 0.26, Array.from({ length: 10 }, (_, n) => 14 + n * 3.5), (n, a) => { const q = 0.5 + 0.5 * Math.cos(a - P(t) * 0.5); return `rgba(255,${210 + 30 * q},${170 + 50 * q},${(0.06 + 0.32 * q) * (1 - n / 11)})` }, 3 * g.k)
    },
    frente: (x, g, t) => {
      x.strokeStyle = 'rgba(255,236,210,.9)'; x.lineWidth = 2 * g.k; g.contorno(x, 2); x.stroke()
      anelInclinado(x, g, true, -0.25, 0.26, Array.from({ length: 10 }, (_, n) => 14 + n * 3.5), (n, a) => { const q = 0.5 + 0.5 * Math.cos(a - P(t) * 0.5); return `rgba(255,${210 + 30 * q},${170 + 50 * q},${(0.04 + 0.22 * q) * (1 - n / 11)})` }, 3 * g.k)
    } },
  { id: 'sol', nome: 'Sol',
    atras: (x, g, t) => {
      const b = 0.85 + 0.15 * Math.sin(P(t)), R = Math.max(g.rx, g.ry)
      const gr = x.createRadialGradient(g.cx, g.cy, R, g.cx, g.cy, R + 46 * b * g.k); gr.addColorStop(0, 'rgba(255,196,92,.55)'); gr.addColorStop(0.4, 'rgba(255,150,60,.18)'); gr.addColorStop(1, 'rgba(255,150,60,0)')
      x.fillStyle = gr; x.fillRect(g.cx - R - 60 * g.k, g.cy - R - 60 * g.k, 2 * R + 120 * g.k, 2 * R + 120 * g.k)
      x.strokeStyle = 'rgba(255,214,140,.35)'; x.lineWidth = 1.2 * g.k
      for (let i = 0; i < 36; i++) {
        const a = (i / 36) * TAU + P(t) * 0.04, l = (10 + 16 * rnd(i + 210)) * (0.8 + 0.2 * Math.sin(P(t, 2) + i))
        const [x1, y1] = ponto(g, a, 4), [x2, y2] = ponto(g, a, 4 + l); x.beginPath(); x.moveTo(x1, y1); x.lineTo(x2, y2); x.stroke()
      }
    },
    frente: (x, g) => { const gr = x.createConicGradient(0, g.cx, g.cy); gr.addColorStop(0, '#ffd27a'); gr.addColorStop(0.5, '#ff9b4a'); gr.addColorStop(1, '#ffd27a'); x.strokeStyle = gr; x.lineWidth = 3.5 * g.k; g.contorno(x, 2); x.stroke() } },
  { id: 'nebulosa', nome: 'Nebulosa',
    atras: (x, g, t) => {
      x.filter = `blur(${10 * g.k}px)`
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * TAU + P(t) * 0.15, [px, py] = ponto(g, a, 14 + 6 * Math.sin(P(t) + i))
        x.fillStyle = ['rgba(140,150,200,.35)', 'rgba(170,150,210,.3)', 'rgba(120,170,200,.3)'][i % 3]; x.beginPath(); x.ellipse(px, py, 22 * g.k, 12 * g.k, a, 0, TAU); x.fill()
      }
      x.filter = 'none'
      for (let i = 0; i < 14; i++) { const [px, py] = ponto(g, rnd(i + 220) * TAU, 10 + rnd(i + 221) * 30); x.fillStyle = `rgba(235,240,255,${0.4 + 0.4 * Math.sin(P(t, 2) + i)})`; x.fillRect(px, py, 1.4 * g.k, 1.4 * g.k) }
    },
    frente: (x, g) => fino(x, g, 'rgba(190,200,235,.4)') },
  { id: 'orbita-inclinada', nome: 'Órbita inclinada',
    atras: (x, g, t) => orbita(x, g, t, false),
    frente: (x, g, t) => { fino(x, g); orbita(x, g, t, true) } },
  { id: 'anel-saturno', nome: 'Anel de Saturno',
    atras: (x, g, t) => saturno(x, g, t, false),
    frente: (x, g, t) => saturno(x, g, t, true) },
  { id: 'constelacao', nome: 'Constelação', frente: (x, g, t) => {
    fino(x, g, 'rgba(220,228,245,.2)')
    const pts = [-2.6, -2.2, -1.75, -1.3, -0.9, -0.55].map((a, i) => ponto(g, a, 18 + (i % 2) * 12))
    x.strokeStyle = 'rgba(210,220,240,.35)'; x.lineWidth = g.k; x.beginPath(); pts.forEach(([px, py], i) => (i ? x.lineTo(px, py) : x.moveTo(px, py))); x.stroke()
    pts.forEach(([px, py], i) => brilho(x, px, py, 1.3 * g.k, 0.45 + 0.4 * Math.sin(P(t) + i * 1.3)))
  } },
  { id: 'coroa', nome: 'Coroa',
    atras: (x, g, t) => {
      const b = 0.8 + 0.2 * Math.sin(P(t)); x.strokeStyle = 'rgba(235,240,255,.18)'; x.lineWidth = g.k
      for (let i = 0; i < 90; i++) { const a = (i / 90) * TAU, l = (8 + 26 * rnd(i + 230)) * b; const [x1, y1] = ponto(g, a, 2), [x2, y2] = ponto(g, a, 2 + l); x.beginPath(); x.moveTo(x1, y1); x.lineTo(x2, y2); x.stroke() }
    },
    frente: (x, g) => fino(x, g, 'rgba(255,255,255,.75)', 2) }
]

function orbita(x: Ctx, g: GeoBalao, t: number, frente: boolean): void {
  const A = Math.max(g.rx, g.ry) + 34 * g.k, B = 16 * g.k, a = P(t, 2), s = Math.sin(a)
  x.save(); x.translate(g.cx, g.cy); x.rotate(-0.42)
  x.strokeStyle = 'rgba(200,210,235,.4)'; x.lineWidth = g.k; x.beginPath(); x.ellipse(0, 0, A, B, 0, frente ? 0 : Math.PI, frente ? Math.PI : TAU); x.stroke()
  if (s > 0 === frente) {
    const px = Math.cos(a) * A, py = s * B, gr = x.createRadialGradient(px - 2 * g.k, py - 2 * g.k, 0, px, py, 8 * g.k)
    gr.addColorStop(0, '#f2f4f8'); gr.addColorStop(1, '#8a92a3'); x.fillStyle = gr; x.beginPath(); x.arc(px, py, 7 * g.k, 0, TAU); x.fill()
  }
  x.restore()
}
function saturno(x: Ctx, g: GeoBalao, t: number, frente: boolean): void {
  anelInclinado(x, g, frente, -0.32, 0.22, Array.from({ length: 9 }, (_, n) => 22 + n * 4.2),
    (n) => `rgba(${215 - n * 4},${200 - n * 5},${170 - n * 6},${(n === 4 ? 0.06 : 0.42 - n * 0.03) * (0.9 + 0.1 * Math.sin(P(t) + n))})`, 3 * g.k)
}

export const ehBordaPro = (id: string | null | undefined): boolean => !!id && BORDAS_PRO.some((b) => b.id === id)
