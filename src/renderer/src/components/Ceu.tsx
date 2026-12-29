import { useEffect, useRef } from 'react'

// O céu de fundo da Luneta: estrelas (algumas piscando), um planeta com atmosfera e uma
// órbita que gira bem devagar. Fica atrás de tudo e não recebe cliques.

interface Props {
  variante: 'inicio' | 'editor'
}

// Gerador determinístico: o céu é sempre o mesmo (não "pula" a cada abertura).
function aleatorio(semente: number): () => number {
  let s = semente
  return () => (s = (s * 16807) % 2147483647) / 2147483647
}

// Uma sequência só para todas: sementes vizinhas dariam primeiros valores quase iguais.
const sorteio = aleatorio(48271)
const PISCANTES = Array.from({ length: 22 }, () => {
  const r = sorteio
  return { x: r() * 100, y: r() * 100, atraso: r() * 6, duracao: 3 + r() * 4, tamanho: 1.5 + r() * 1.5 }
})

export default function Ceu({ variante }: Props): React.JSX.Element {
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const c = ref.current
    if (!c) return
    const desenhar = (): void => {
      const w = (c.width = Math.round(c.clientWidth * devicePixelRatio))
      const h = (c.height = Math.round(c.clientHeight * devicePixelRatio))
      const x = c.getContext('2d')!
      const r = aleatorio(7)
      const quantidade = Math.round((w * h) / 5200)
      for (let i = 0; i < quantidade; i++) {
        const grande = r() < 0.05
        x.globalAlpha = 0.18 + r() * 0.6
        x.fillStyle = r() < 0.16 ? '#b9a7ff' : '#dfe9ff'
        x.beginPath()
        x.arc(r() * w, r() * h, (grande ? 1.4 : 0.25 + r() * 0.8) * devicePixelRatio, 0, Math.PI * 2)
        x.fill()
      }
    }
    desenhar()
    const obs = new ResizeObserver(desenhar)
    obs.observe(c)
    return () => obs.disconnect()
  }, [])

  return (
    <div className={'ceu ceu-' + variante} aria-hidden>
      <canvas ref={ref} className="estrelas" />
      {PISCANTES.map((p, i) => (
        <span key={i} className="estrela-piscante"
          style={{ left: `${p.x}%`, top: `${p.y}%`, width: p.tamanho, height: p.tamanho, animationDelay: `${p.atraso}s`, animationDuration: `${p.duracao}s` }} />
      ))}
      <div className="planeta" />
      <div className="orbita-planeta"><span className="satelite" /></div>
    </div>
  )
}
