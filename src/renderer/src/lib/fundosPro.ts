// Fundos animados da Luneta Pro (aprovados pelo usuário em 15/10/2026: os 24 desenhos das prévias,
// mais "Sua imagem" e "Cores da sua marca"). Cada um é uma função do tempo: o mesmo `t` sempre dá
// o mesmo quadro (sem Math.random por quadro), então a prévia e a exportação saem iguais.
//
// Os desenhos foram feitos num espaço "virtual" de 264 de altura (o tamanho das prévias). Aqui o
// contexto é escalado para esse espaço; detalhes finos (estrelas, linhas, texto) usam `D`, para
// continuarem finos no vídeo de verdade em vez de engrossar junto com a escala.

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D
export interface OpcoesFundoPro {
  imagem?: CanvasImageSource | null
  imagemW?: number
  imagemH?: number
  cores?: [string, string]
}
type Desenho = (x: Ctx, w: number, h: number, t: number, k: number, o: OpcoesFundoPro) => void

const TAU = Math.PI * 2
const DUR = 12 // segundos de um ciclo: lento de propósito
const D = 0.5 // escala dos detalhes finos
const P = (t: number, m = 1): number => (t / DUR) * TAU * m
const rnd = (s: number): number => { const v = Math.sin(s * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v) }

function estrelas(x: Ctx, w: number, h: number, t: number, n: number, semente: number, brilho = 1, deriva = 0, tam = 1): void {
  for (let i = 0; i < n; i++) {
    const s = semente + i
    const px = (((rnd(s) * w + deriva * t) % w) + w) % w
    const py = rnd(s + 0.5) * h
    const a = (0.25 + 0.6 * rnd(s + 0.9)) * brilho * (0.75 + 0.25 * Math.sin(P(t, 1 + (i % 3)) + i))
    const z = (rnd(s + 0.3) < 0.08 ? 1.6 : 0.9) * tam * D
    x.fillStyle = `rgba(225,232,245,${a})`
    x.beginPath(); x.arc(px, py, z, 0, TAU); x.fill()
  }
}
function brilhoEstrela(x: Ctx, px: number, py: number, r: number, a: number): void {
  r *= D
  const g = x.createRadialGradient(px, py, 0, px, py, r * 4)
  g.addColorStop(0, `rgba(255,255,255,${a})`); g.addColorStop(1, 'rgba(255,255,255,0)')
  x.fillStyle = g; x.fillRect(px - r * 4, py - r * 4, r * 8, r * 8)
  x.strokeStyle = `rgba(255,255,255,${a * 0.6})`; x.lineWidth = 0.8 * D
  x.beginPath(); x.moveTo(px - r * 5, py); x.lineTo(px + r * 5, py); x.moveTo(px, py - r * 5); x.lineTo(px, py + r * 5); x.stroke()
}
function degradeVertical(x: Ctx, w: number, h: number, a: string, b: string): void {
  const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, a); g.addColorStop(1, b)
  x.fillStyle = g; x.fillRect(0, 0, w, h)
}

/* --------------------------- 1 a 12 --------------------------- */
const auroraBoreal: Desenho = (x, w, h, t) => {
  x.fillStyle = '#030816'; x.fillRect(0, 0, w, h)
  x.globalCompositeOperation = 'lighter'
  const cores = ['rgba(52,211,153,', 'rgba(56,189,248,', 'rgba(167,139,250,']
  for (let k = 0; k < 3; k++) {
    for (let i = 0; i < w; i += 3) {
      const y0 = h * 0.18 + Math.sin(i * 0.012 + P(t) + k * 2) * 26 + k * 18
      const alt = h * (0.35 + 0.15 * Math.sin(i * 0.02 + P(t, 2) + k))
      const g = x.createLinearGradient(0, y0, 0, y0 + alt)
      g.addColorStop(0, cores[k] + '0)'); g.addColorStop(0.25, cores[k] + '.35)'); g.addColorStop(1, cores[k] + '0)')
      x.fillStyle = g; x.fillRect(i, y0, 3.2, alt)
    }
  }
  x.globalCompositeOperation = 'source-over'
}
const nebulosa: Desenho = (x, w, h, t) => {
  x.fillStyle = '#06041a'; x.fillRect(0, 0, w, h)
  x.globalCompositeOperation = 'lighter'
  for (const [cor, f] of [['#7c3aed', 0], ['#ec4899', 2.1], ['#0ea5e9', 4.2]] as const) {
    const a = P(t) / 2 + f, px = w / 2 + Math.cos(a) * w * 0.22, py = h / 2 + Math.sin(a) * h * 0.22
    const g = x.createRadialGradient(px, py, 0, px, py, w * 0.45); g.addColorStop(0, cor + 'aa'); g.addColorStop(1, cor + '00')
    x.fillStyle = g; x.fillRect(0, 0, w, h)
  }
  x.globalCompositeOperation = 'source-over'
  estrelas(x, w, h, t, 120, 7, 1)
}
const retro: Desenho = (x, w, h, t) => {
  const g = x.createLinearGradient(0, 0, 0, h * 0.6); g.addColorStop(0, '#1a0033'); g.addColorStop(1, '#ff2e88'); x.fillStyle = g; x.fillRect(0, 0, w, h * 0.6)
  const sx = w / 2, sy = h * 0.6, sr = h * 0.28
  const gs = x.createLinearGradient(0, sy - sr, 0, sy); gs.addColorStop(0, '#ffd319'); gs.addColorStop(1, '#ff2975')
  x.save(); x.beginPath(); x.arc(sx, sy, sr, Math.PI, 0); x.clip(); x.fillStyle = gs; x.fillRect(sx - sr, sy - sr, sr * 2, sr)
  x.fillStyle = '#1a0033'; for (let i = 0; i < 6; i++) x.fillRect(sx - sr, sy - sr * 0.45 + i * sr * 0.1, sr * 2, 2 + i * 1.5)
  x.restore()
  x.fillStyle = '#12002a'; x.fillRect(0, h * 0.6, w, h * 0.4)
  x.strokeStyle = 'rgba(255,46,180,.8)'; x.lineWidth = 1.5 * D
  for (let i = -16; i <= 16; i++) { x.beginPath(); x.moveTo(w / 2 + i * 6, h * 0.6); x.lineTo(w / 2 + i * w * 0.12, h); x.stroke() }
  const fase = ((t / DUR) * 8) % 1
  for (let i = 0; i < 8; i++) { const q = (i + fase) / 8, yy = h * 0.6 + q * q * h * 0.4; x.beginPath(); x.moveTo(0, yy); x.lineTo(w, yy); x.stroke() }
}
const lava: Desenho = (x, w, h, t, k) => {
  const g = x.createLinearGradient(0, 0, w, h); g.addColorStop(0, '#1e1b4b'); g.addColorStop(1, '#4c1d95'); x.fillStyle = g; x.fillRect(0, 0, w, h)
  x.filter = `blur(${28 * k}px)`
  ;([['#f472b6', 1, 2], ['#22d3ee', 2, 1], ['#a78bfa', 3, 2], ['#fb923c', 1, 3]] as const).forEach(([cor, a, b], i) => {
    x.fillStyle = cor; x.beginPath(); x.arc(w / 2 + Math.sin(P(t) * a + i) * w * 0.32, h / 2 + Math.cos(P(t) * b + i * 2) * h * 0.3, h * 0.28, 0, TAU); x.fill()
  })
  x.filter = 'none'
}
const constelacao: Desenho = (x, w, h, t) => {
  x.fillStyle = '#050816'; x.fillRect(0, 0, w, h)
  const n = Math.round(34 * Math.max(1, w / 470))
  const pts = Array.from({ length: n }, (_, i) => [rnd(i) * w + Math.sin(P(t) + i) * 18, rnd(i + 9) * h + Math.cos(P(t) + i * 1.3) * 14])
  x.lineWidth = D
  for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) {
    const d = Math.hypot(pts[i][0] - pts[j][0], pts[i][1] - pts[j][1])
    if (d < 110) { x.strokeStyle = `rgba(139,232,255,${(1 - d / 110) * 0.6})`; x.beginPath(); x.moveTo(pts[i][0], pts[i][1]); x.lineTo(pts[j][0], pts[j][1]); x.stroke() }
  }
  x.fillStyle = '#e0f7ff'
  for (const [a, b] of pts) { x.beginPath(); x.arc(a, b, 2.2 * D, 0, TAU); x.fill() }
}
const raios: Desenho = (x, w, h, t) => {
  degradeVertical(x, w, h, '#0b1d3a', '#02040b')
  x.save(); x.translate(w * 0.5, -h * 0.25); x.rotate(Math.sin(P(t)) * 0.12); x.globalCompositeOperation = 'lighter'
  for (let i = 0; i < 9; i++) {
    const a = -0.9 + i * 0.22
    x.fillStyle = `rgba(147,197,253,${0.06 + 0.05 * Math.sin(P(t, 2) + i)})`
    x.beginPath(); x.moveTo(0, 0); x.lineTo(Math.sin(a) * h * 3, Math.cos(a) * h * 3); x.lineTo(Math.sin(a + 0.08) * h * 3, Math.cos(a + 0.08) * h * 3); x.fill()
  }
  x.restore(); x.globalCompositeOperation = 'source-over'
}
const vidroFormas: Desenho = (x, w, h, t, k) => {
  const g = x.createLinearGradient(0, 0, w, h); g.addColorStop(0, '#dbeafe'); g.addColorStop(1, '#ede9fe'); x.fillStyle = g; x.fillRect(0, 0, w, h)
  x.filter = `blur(${6 * k}px)`
  ;([['#60a5fa', 0.18, 0.3, 0.16], ['#c084fc', 0.82, 0.25, 0.13], ['#f9a8d4', 0.75, 0.8, 0.18], ['#5eead4', 0.2, 0.8, 0.12]] as const).forEach(([cor, a, b, r], i) => {
    x.fillStyle = cor; x.beginPath(); x.arc(a * w, b * h + Math.sin(P(t) + i) * 16, r * h, 0, TAU); x.fill()
  })
  x.filter = 'none'
}
const holografico: Desenho = (x, w, h, t) => {
  const g = x.createLinearGradient(0, 0, w, h)
  for (let i = 0; i <= 6; i++) g.addColorStop(i / 6, `hsl(${(i * 60 + (t / DUR) * 360) % 360},85%,72%)`)
  x.fillStyle = g; x.fillRect(0, 0, w, h); x.fillStyle = 'rgba(255,255,255,.25)'; x.fillRect(0, 0, w, h)
}
const granulado: Desenho = (x, w, h, t) => {
  const g = x.createLinearGradient(0, 0, w, h); g.addColorStop(0, '#f97316'); g.addColorStop(0.5 + 0.2 * Math.sin(P(t)), '#db2777'); g.addColorStop(1, '#4c1d95')
  x.fillStyle = g; x.fillRect(0, 0, w, h)
  const s = Math.floor(t * 12)
  for (let i = 0; i < 2400; i++) { x.fillStyle = rnd(i + s * 7) > 0.5 ? 'rgba(255,255,255,.1)' : 'rgba(0,0,0,.1)'; x.fillRect(rnd(i * 3 + s) * w, rnd(i * 5 + s) * h, 1.6 * D, 1.6 * D) }
}
const pontos: Desenho = (x, w, h, t) => {
  x.fillStyle = '#0b1020'; x.fillRect(0, 0, w, h)
  const passo = 16 * 0.75
  for (let i = 0; i < w; i += passo) for (let j = 0; j < h; j += passo) {
    const d = Math.hypot(i - w / 2, j - h / 2), r = (2.4 + 2 * Math.sin(d * 0.04 - P(t, 2))) * 0.75
    x.fillStyle = `rgba(139,232,255,${0.25 + r / 9})`; x.beginPath(); x.arc(i, j, Math.max(0.3, r), 0, TAU); x.fill()
  }
}
const curvas: Desenho = (x, w, h, t) => {
  x.fillStyle = '#0f172a'; x.fillRect(0, 0, w, h); x.lineWidth = 1.4 * D
  for (let n = 1; n < 18; n++) {
    x.strokeStyle = `rgba(${n % 2 ? '185,167,255' : '139,232,255'},.5)`; x.beginPath()
    for (let a = 0; a <= TAU + 0.05; a += 0.05) {
      const r = n * 18 + Math.sin(a * 3 + P(t) + n * 0.4) * 9
      const px = w * 0.55 + Math.cos(a) * r * 1.5, py = h * 0.5 + Math.sin(a) * r
      if (a === 0) x.moveTo(px, py); else x.lineTo(px, py)
    }
    x.stroke()
  }
}
const coresMarca: Desenho = (x, w, h, t, _k, o) => {
  const [c1, c2] = o.cores ?? ['#ff6a00', '#ffb800']
  const a = P(t), g = x.createLinearGradient(w / 2 + Math.cos(a) * w, h / 2 + Math.sin(a) * h, w / 2 - Math.cos(a) * w, h / 2 - Math.sin(a) * h)
  g.addColorStop(0, c1); g.addColorStop(1, c2); x.fillStyle = g; x.fillRect(0, 0, w, h)
}

/* --------------------------- 13 a 24 (escuros) --------------------------- */
const ceuProfundo: Desenho = (x, w, h, t) => {
  degradeVertical(x, w, h, '#030407', '#090b12')
  estrelas(x, w, h, t, 320, 1, 0.5, 2, 0.6)
  estrelas(x, w, h, t, 120, 300, 0.8, 4.5)
  estrelas(x, w, h, t, 26, 700, 1, 8, 1.2)
}
function discoAcrecao(x: Ctx, cx: number, cy: number, R: number, t: number, frente: boolean, aneis = 26, passoAnel = 0.06): void {
  x.save(); x.translate(cx, cy); x.rotate(-0.22); x.scale(1, 0.24)
  x.lineWidth = 3 * D * 1.6
  for (let n = 0; n < aneis; n++) {
    const raio = R * (1.35 + n * passoAnel)
    for (let a = frente ? 0 : Math.PI; a < (frente ? Math.PI : TAU); a += 0.03) {
      const q = 0.5 + 0.5 * Math.cos(a - P(t) * 0.5)
      x.strokeStyle = `rgba(${235 + 20 * q},${200 + 30 * q},${170 + 40 * q},${(0.05 + 0.25 * q) * (1 - n / (aneis + 2))})`
      x.beginPath(); x.arc(0, 0, raio, a, a + 0.035); x.stroke()
    }
  }
  x.restore()
}
const buracoNegro: Desenho = (x, w, h, t) => {
  degradeVertical(x, w, h, '#020203', '#07070a'); estrelas(x, w, h, t, 180, 11, 0.6)
  // Grande e no canto: com a tela gravada no meio, é a borda do quadro que aparece.
  const cx = w * 0.9, cy = h * 0.16, R = h * 0.2
  const halo = x.createRadialGradient(cx, cy, R, cx, cy, R * 3.2); halo.addColorStop(0, 'rgba(255,214,170,.18)'); halo.addColorStop(1, 'rgba(255,214,170,0)')
  x.fillStyle = halo; x.fillRect(0, 0, w, h)
  discoAcrecao(x, cx, cy, R, t, false)
  x.fillStyle = '#000'; x.beginPath(); x.arc(cx, cy, R, 0, TAU); x.fill()
  x.strokeStyle = 'rgba(255,236,210,.85)'; x.lineWidth = 1.6 * D; x.beginPath(); x.arc(cx, cy, R * 1.04, 0, TAU); x.stroke()
  discoAcrecao(x, cx, cy, R, t, true)
}
const marte: Desenho = (x, w, h, t) => {
  degradeVertical(x, w, h, '#050405', '#0a0708'); estrelas(x, w, h, t, 160, 21, 0.55)
  const cx = w * 0.84, cy = h * 0.86, R = h * 0.55
  x.save(); x.beginPath(); x.arc(cx, cy, R, 0, TAU); x.clip()
  const g = x.createRadialGradient(cx - R * 0.4, cy - R * 0.5, R * 0.1, cx, cy, R); g.addColorStop(0, '#c1683f'); g.addColorStop(0.6, '#7a3520'); g.addColorStop(1, '#2a120c')
  x.fillStyle = g; x.fillRect(cx - R, cy - R, R * 2, R * 2)
  for (let i = 0; i < 9; i++) {
    const px = cx - R + ((rnd(i + 40) * 2 * R + t * 4) % (2 * R)), py = cy - R * 0.9 + rnd(i + 41) * R * 1.4
    x.fillStyle = 'rgba(60,22,12,.35)'; x.beginPath(); x.ellipse(px, py, R * (0.08 + rnd(i) * 0.12), R * 0.03, 0.1, 0, TAU); x.fill()
  }
  const s = x.createLinearGradient(cx - R * 0.2, cy - R, cx + R * 0.5, cy + R * 0.2); s.addColorStop(0, 'rgba(0,0,0,0)'); s.addColorStop(1, 'rgba(0,0,0,.85)')
  x.fillStyle = s; x.fillRect(cx - R, cy - R, R * 2, R * 2)
  x.restore()
  x.strokeStyle = 'rgba(255,170,130,.35)'; x.lineWidth = 2 * D; x.beginPath(); x.arc(cx, cy, R + 0.5, Math.PI * 1.05, Math.PI * 1.55); x.stroke()
}
const sistemaSolar: Desenho = (x, w, h, t) => {
  degradeVertical(x, w, h, '#040508', '#0a0c12'); estrelas(x, w, h, t, 120, 31, 0.4)
  const cx = w * 0.18, cy = h * 0.5
  const sol = x.createRadialGradient(cx, cy, 0, cx, cy, 26); sol.addColorStop(0, '#fff3d6'); sol.addColorStop(0.4, '#f5b94a'); sol.addColorStop(1, 'rgba(245,185,74,0)')
  x.fillStyle = sol; x.beginPath(); x.arc(cx, cy, 26, 0, TAU); x.fill()
  const planetas: [number, string, number][] = [[40, '#9ca3af', 2], [60, '#e5c07b', 3], [82, '#7aa2c8', 3.2], [104, '#c1683f', 2.6], [150, '#d6b48a', 6], [196, '#cdbb92', 5], [236, '#9fd3e0', 4], [270, '#6f8fd8', 4]]
  planetas.forEach(([a, cor, r], i) => {
    x.strokeStyle = 'rgba(200,210,230,.12)'; x.lineWidth = D; x.beginPath(); x.ellipse(cx, cy, a * 1.9, a * 0.55, 0, 0, TAU); x.stroke()
    const ang = (P(t) * Math.round(8 / Math.pow(i + 1, 0.9))) / 4 + i
    x.fillStyle = cor; x.beginPath(); x.arc(cx + Math.cos(ang) * a * 1.9, cy + Math.sin(ang) * a * 0.55, r * 0.8, 0, TAU); x.fill()
  })
}
const luneta: Desenho = (x, w, h, t) => {
  degradeVertical(x, w, h, '#05060a', '#0b0e15'); estrelas(x, w, h, t, 140, 41, 0.5)
  brilhoEstrela(x, w * 0.82, h * 0.16, 2.4, 0.55 + 0.35 * Math.sin(P(t, 2)))
  x.save(); x.strokeStyle = 'rgba(205,215,235,.55)'; x.lineWidth = 1.2 * D; x.lineCap = 'round'
  const bx = w * 0.12, by = h * 0.72
  x.beginPath(); x.moveTo(bx, by); x.lineTo(bx - 40, h * 0.98); x.moveTo(bx, by); x.lineTo(bx + 34, h * 0.98); x.moveTo(bx, by); x.lineTo(bx + 4, h * 1.02); x.stroke()
  x.translate(bx, by); x.rotate(-0.62 + Math.sin(P(t)) * 0.04)
  x.beginPath(); x.rect(-30, -9, 150, 18); x.stroke(); x.beginPath(); x.rect(120, -12, 38, 24); x.stroke(); x.beginPath(); x.rect(-52, -5, 22, 10); x.stroke()
  for (let i = 0; i < 4; i++) { x.beginPath(); x.moveTo(-10 + i * 30, -9); x.lineTo(-10 + i * 30, 9); x.stroke() }
  x.setLineDash([2, 6]); x.strokeStyle = 'rgba(205,215,235,.22)'; x.beginPath(); x.moveTo(160, 0); x.lineTo(900, 0); x.stroke(); x.setLineDash([])
  x.restore()
  x.fillStyle = 'rgba(205,215,235,.4)'; x.font = `300 ${9 * D * 1.2}px "Inter"`; x.fillText('AR 05h 35m · DEC −05° 23′', w * 0.66, h * 0.24)
}
const nebulosaDiscreta: Desenho = (x, w, h, t, k) => {
  degradeVertical(x, w, h, '#05060a', '#08090f')
  x.filter = `blur(${26 * k}px)`
  ;([['rgba(120,135,170,.22)', 0.3, 0.35, 0.28], ['rgba(150,135,190,.16)', 0.65, 0.55, 0.3], ['rgba(110,150,170,.14)', 0.5, 0.25, 0.2]] as const).forEach(([cor, a, b, r], i) => {
    x.fillStyle = cor; x.beginPath(); x.ellipse(a * w + Math.sin(P(t) + i) * 12, b * h + Math.cos(P(t) + i) * 8, r * w, r * h * 0.7, i, 0, TAU); x.fill()
  })
  x.filter = 'none'; estrelas(x, w, h, t, 240, 51, 0.7, 1.5, 0.8)
}
const formulas: Desenho = (x, w, h, t) => {
  degradeVertical(x, w, h, '#06070b', '#0a0c11')
  const eq = ['E = mc²', 'F = G·m₁m₂ / r²', 'r = 2GM / c²', 'T² ∝ a³', 'E = hν', 'eⁱᵖ + 1 = 0', '∇·E = ρ / ε₀', 'λ = h / p', 'v = √(GM / r)', 'Δx·Δp ≥ ħ/2', 'S = k·ln W', 'c = λν']
  x.font = `300 ${13 * D * 1.3}px "Inter"`
  eq.forEach((e, i) => {
    const yy = (((rnd(i + 60) * h - t * 2.5) % h) + h) % h, a = 0.16 + 0.09 * Math.sin(P(t) + i)
    x.fillStyle = `rgba(210,220,240,${a})`; x.fillText(e, rnd(i + 61) * (w - 90) + 10, yy)
  })
  x.strokeStyle = 'rgba(210,220,240,.12)'; x.lineWidth = D
  const ox = w * 0.82, oy = h * 0.72
  x.beginPath(); x.ellipse(ox, oy, 70, 30, -0.3, 0, TAU); x.stroke()
  const a = P(t), c = Math.cos(-0.3), s = Math.sin(-0.3)
  x.fillStyle = 'rgba(210,220,240,.5)'; x.beginPath(); x.arc(ox + Math.cos(a) * 70 * c - Math.sin(a) * 30 * s, oy + Math.cos(a) * 70 * s + Math.sin(a) * 30 * c, 2.5 * D, 0, TAU); x.fill()
  x.beginPath(); x.moveTo(w * 0.05, h * 0.9); x.lineTo(w * 0.22, h * 0.9); x.moveTo(w * 0.05, h * 0.9); x.lineTo(w * 0.05, h * 0.64); x.stroke()
  x.beginPath(); for (let i = 0; i <= 40; i++) { const px = w * 0.05 + i * ((w * 0.17) / 40), py = h * 0.9 - Math.exp(i / 14) * 3; if (i) x.lineTo(px, py); else x.moveTo(px, py) } x.stroke()
}
const lua: Desenho = (x, w, h, t) => {
  degradeVertical(x, w, h, '#040508', '#0a0c12'); estrelas(x, w, h, t, 140, 71, 0.5)
  const cx = w * 0.9, cy = h * 0.13, R = h * 0.3
  x.save(); x.beginPath(); x.arc(cx, cy, R, 0, TAU); x.clip()
  const g = x.createRadialGradient(cx - R * 0.3, cy - R * 0.3, R * 0.1, cx, cy, R); g.addColorStop(0, '#e6e9ef'); g.addColorStop(1, '#8d929c'); x.fillStyle = g; x.fillRect(cx - R, cy - R, R * 2, R * 2)
  for (let i = 0; i < 12; i++) { x.fillStyle = 'rgba(90,95,105,.28)'; x.beginPath(); x.arc(cx - R + rnd(i + 80) * 2 * R, cy - R + rnd(i + 81) * 2 * R, R * (0.04 + rnd(i + 82) * 0.1), 0, TAU); x.fill() }
  x.fillStyle = 'rgba(4,5,8,.94)'; x.beginPath(); x.arc(cx - R * (0.55 + 0.12 * Math.sin(P(t))), cy - R * 0.1, R * 1.02, 0, TAU); x.fill()
  x.restore()
}
const saturno: Desenho = (x, w, h, t) => {
  degradeVertical(x, w, h, '#040508', '#0a0b10'); estrelas(x, w, h, t, 140, 91, 0.5, 2)
  const cx = w * 0.88, cy = h * 0.86, R = h * 0.26
  const anel = (frente: boolean): void => {
    x.save(); x.translate(cx, cy); x.rotate(-0.38); x.scale(1, 0.26); x.lineWidth = 2.2 * D * 2
    for (let n = 0; n < 14; n++) {
      x.strokeStyle = `rgba(${200 - n * 3},${190 - n * 4},${165 - n * 5},${n === 7 ? 0.05 : 0.32 - n * 0.012})`
      x.beginPath(); x.arc(0, 0, R * (1.35 + n * 0.045), frente ? 0 : Math.PI, frente ? Math.PI : TAU); x.stroke()
    }
    x.restore()
  }
  anel(false)
  x.save(); x.beginPath(); x.arc(cx, cy, R, 0, TAU); x.clip()
  const g = x.createLinearGradient(cx, cy - R, cx, cy + R); g.addColorStop(0, '#d9c49c'); g.addColorStop(1, '#8a7652'); x.fillStyle = g; x.fillRect(cx - R, cy - R, R * 2, R * 2)
  for (let i = 0; i < 6; i++) { x.fillStyle = 'rgba(120,98,66,.22)'; x.fillRect(cx - R, cy - R + i * R * 0.34 + Math.sin(P(t) + i) * 2, R * 2, R * 0.08) }
  const s = x.createLinearGradient(cx - R, cy, cx + R, cy); s.addColorStop(0.45, 'rgba(0,0,0,0)'); s.addColorStop(1, 'rgba(0,0,0,.75)'); x.fillStyle = s; x.fillRect(cx - R, cy - R, R * 2, R * 2)
  x.restore(); anel(true)
}
const viaLactea: Desenho = (x, w, h, t, k) => {
  degradeVertical(x, w, h, '#030406', '#08090d')
  x.save(); x.translate(w / 2, h / 2); x.rotate(-0.42)
  const banda = x.createLinearGradient(0, -h * 0.35, 0, h * 0.35); banda.addColorStop(0, 'rgba(180,190,215,0)'); banda.addColorStop(0.5, 'rgba(180,190,215,.16)'); banda.addColorStop(1, 'rgba(180,190,215,0)')
  x.fillStyle = banda; x.fillRect(-w, -h * 0.35, w * 2, h * 0.7)
  for (let i = 0; i < 1200; i++) {
    const g1 = (rnd(i + 100) + rnd(i + 101) + rnd(i + 102)) / 3 - 0.5
    const px = ((rnd(i + 103) * w * 2 + t * 3) % (w * 2)) - w, py = g1 * h * 0.8
    x.fillStyle = `rgba(230,235,245,${0.15 + 0.5 * rnd(i + 104)})`; x.fillRect(px, py, D * 1.2, D * 1.2)
  }
  x.filter = `blur(${10 * k}px)`; x.fillStyle = 'rgba(40,30,25,.35)'; x.beginPath(); x.ellipse(0, 4, w * 0.8, h * 0.03, 0, 0, TAU); x.fill(); x.filter = 'none'
  x.restore()
}
const eclipse: Desenho = (x, w, h, t) => {
  degradeVertical(x, w, h, '#020203', '#060608'); estrelas(x, w, h, t, 120, 111, 0.45)
  const cx = w * 0.9, cy = h * 0.15, R = h * 0.2, b = 0.85 + 0.15 * Math.sin(P(t))
  const g = x.createRadialGradient(cx, cy, R, cx, cy, R * 2.6); g.addColorStop(0, `rgba(240,244,255,${0.35 * b})`); g.addColorStop(0.3, `rgba(200,215,255,${0.1 * b})`); g.addColorStop(1, 'rgba(200,215,255,0)')
  x.fillStyle = g; x.fillRect(0, 0, w, h)
  x.lineWidth = D
  for (let i = 0; i < 110; i++) {
    const a = (i / 110) * TAU + P(t) * 0.05, l = R * (0.25 + 0.6 * rnd(i + 120)) * b
    x.strokeStyle = 'rgba(235,240,255,.14)'; x.beginPath(); x.moveTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R); x.lineTo(cx + Math.cos(a) * (R + l), cy + Math.sin(a) * (R + l)); x.stroke()
  }
  x.fillStyle = '#000'; x.beginPath(); x.arc(cx, cy, R, 0, TAU); x.fill()
  x.strokeStyle = 'rgba(255,255,255,.7)'; x.lineWidth = 1.2 * D; x.beginPath(); x.arc(cx, cy, R + 0.3, 0, TAU); x.stroke()
}
const mapaObservacao: Desenho = (x, w, h, t) => {
  degradeVertical(x, w, h, '#05060a', '#0a0c11'); estrelas(x, w, h, t, 100, 131, 0.45)
  const cx = w * 0.82, cy = h * 0.5, R = h * 0.42
  x.strokeStyle = 'rgba(200,210,235,.14)'; x.lineWidth = D
  for (let n = 1; n <= 4; n++) { x.beginPath(); x.arc(cx, cy, (R * n) / 4, 0, TAU); x.stroke() }
  x.save(); x.translate(cx, cy); x.rotate(P(t) * 0.06)
  for (let i = 0; i < 72; i++) { const a = (i / 72) * TAU, l = i % 6 ? 5 : 12; x.beginPath(); x.moveTo(Math.cos(a) * R, Math.sin(a) * R); x.lineTo(Math.cos(a) * (R - l), Math.sin(a) * (R - l)); x.stroke() }
  x.restore()
  brilhoEstrela(x, cx + Math.cos(P(t)) * R * 0.5, cy + Math.sin(P(t)) * R * 0.5, 1.6, 0.7)
}
const suaImagem: Desenho = (x, w, h, t, _k, o) => {
  const img = o.imagem
  if (!img || !o.imagemW || !o.imagemH) { degradeVertical(x, w, h, '#0b0d14', '#151927'); return }
  // Cobre o quadro inteiro, com uma aproximação lenta (efeito "Ken Burns") e um véu escuro suave.
  const z = 1.04 + 0.03 * Math.sin(P(t))
  const escala = Math.max(w / o.imagemW, h / o.imagemH) * z
  const iw = o.imagemW * escala, ih = o.imagemH * escala
  x.drawImage(img, (w - iw) / 2 + Math.sin(P(t)) * w * 0.01, (h - ih) / 2, iw, ih)
  x.fillStyle = 'rgba(4,5,11,.22)'; x.fillRect(0, 0, w, h)
}

/** Ordem e nomes iguais às prévias aprovadas (números 1 a 24), mais os dois pessoais. */
export const FUNDOS_PRO: { id: string; nome: string; desenhar: Desenho }[] = [
  { id: 'pro-aurora-boreal', nome: 'Aurora boreal', desenhar: auroraBoreal },
  { id: 'pro-nebulosa', nome: 'Nebulosa', desenhar: nebulosa },
  { id: 'pro-retro', nome: 'Retrô anos 80', desenhar: retro },
  { id: 'pro-lava', nome: 'Lava líquida', desenhar: lava },
  { id: 'pro-constelacao', nome: 'Constelação', desenhar: constelacao },
  { id: 'pro-raios', nome: 'Raios de luz', desenhar: raios },
  { id: 'pro-vidro', nome: 'Vidro e formas', desenhar: vidroFormas },
  { id: 'pro-holografico', nome: 'Holográfico', desenhar: holografico },
  { id: 'pro-granulado', nome: 'Granulado quente', desenhar: granulado },
  { id: 'pro-pontos', nome: 'Pontos que pulsam', desenhar: pontos },
  { id: 'pro-curvas', nome: 'Curvas de nível', desenhar: curvas },
  { id: 'pro-cores', nome: 'Cores da sua marca', desenhar: coresMarca },
  { id: 'pro-ceu-profundo', nome: 'Céu profundo', desenhar: ceuProfundo },
  { id: 'pro-buraco-negro', nome: 'Buraco negro', desenhar: buracoNegro },
  { id: 'pro-marte', nome: 'Marte', desenhar: marte },
  { id: 'pro-sistema-solar', nome: 'Sistema Solar', desenhar: sistemaSolar },
  { id: 'pro-luneta', nome: 'Luneta', desenhar: luneta },
  { id: 'pro-nebulosa-discreta', nome: 'Nebulosa discreta', desenhar: nebulosaDiscreta },
  { id: 'pro-formulas', nome: 'Fórmulas', desenhar: formulas },
  { id: 'pro-lua', nome: 'Lua', desenhar: lua },
  { id: 'pro-saturno', nome: 'Saturno', desenhar: saturno },
  { id: 'pro-via-lactea', nome: 'Via Láctea', desenhar: viaLactea },
  { id: 'pro-eclipse', nome: 'Eclipse', desenhar: eclipse },
  { id: 'pro-mapa', nome: 'Mapa de observação', desenhar: mapaObservacao },
  { id: 'pro-sua-imagem', nome: 'Sua imagem', desenhar: suaImagem }
]

export const ehFundoPro = (id: string): boolean => id.startsWith('pro-')

/** Desenha um fundo da Pro no tamanho final (W×H), no instante `t` (segundos). */
export function desenharFundoPro(ctx: Ctx, id: string, W: number, H: number, t: number, o: OpcoesFundoPro = {}): void {
  const f = FUNDOS_PRO.find((x) => x.id === id) ?? FUNDOS_PRO[0]
  const k = H / 264
  ctx.save()
  ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.clip()
  ctx.scale(k, k)
  f.desenhar(ctx, W / k, 264, t, k, o)
  ctx.restore()
}
