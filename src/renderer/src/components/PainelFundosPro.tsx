import { useEffect, useRef } from 'react'
import { ImagePlus, Lock, Trash2 } from './Icones'
import { FUNDOS_PRO, desenharFundoPro } from '../lib/fundosPro'
import { BORDAS_PRO, type GeoBalao } from '../lib/bordasPro'
import { naFila } from '../lib/filaDeDesenho'

/** Miniatura de um fundo da Pro (desenhada uma vez, num instante bonito do ciclo). */
function MiniFundo({ id, cores }: { id: string; cores: [string, string] }): React.JSX.Element {
  const ref = useRef<HTMLCanvasElement>(null)
  // Compara as cores pelo valor: o editor redesenha a cada quadro enquanto toca e manda uma lista
  // nova toda vez; sem isso as 24 miniaturas eram redesenhadas a cada quadro.
  const [cor1, cor2] = cores
  useEffect(() => naFila(() => {
    const c = ref.current?.getContext('2d')
    if (c) desenharFundoPro(c, id, 192, 108, 3, { cores: [cor1, cor2] })
  }), [id, cor1, cor2])
  return <canvas ref={ref} width={192} height={108} aria-hidden />
}

/** Miniatura de uma borda da Pro em volta de um balão com uma pessoa genérica. */
function MiniBorda({ id }: { id: string }): React.JSX.Element {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => naFila(() => {
    const c = ref.current?.getContext('2d')
    const b = BORDAS_PRO.find((x) => x.id === id)
    if (!c || !b) return
    const cx = 60, cy = 60, r = 30
    const geo: GeoBalao = { cx, cy, rx: r, ry: r, k: r / 100, redondo: true, contorno: (ctx, d) => { ctx.beginPath(); ctx.arc(cx, cy, r + (d * r) / 100, 0, Math.PI * 2) } }
    c.clearRect(0, 0, 120, 120)
    c.save(); b.atras?.(c, geo, 3, 0.4); c.restore()
    c.save(); c.beginPath(); c.arc(cx, cy, r, 0, Math.PI * 2); c.clip()
    c.fillStyle = '#2b3245'; c.fillRect(cx - r, cy - r, r * 2, r * 2)
    c.fillStyle = '#c7cfdf'; c.beginPath(); c.arc(cx, cy - r * 0.18, r * 0.34, 0, Math.PI * 2); c.fill()
    c.beginPath(); c.ellipse(cx, cy + r * 0.85, r * 0.62, r * 0.55, 0, 0, Math.PI * 2); c.fill(); c.restore()
    c.save(); b.frente?.(c, geo, 3, 0.4); c.restore()
  }), [id])
  return <canvas ref={ref} width={120} height={120} aria-hidden />
}

interface PropsFundos {
  pro: boolean
  abrirPro: () => void
  fundo: string
  setFundo: (id: string) => void
  cores: [string, string]
  setCores: (c: [string, string]) => void
  temImagem: boolean
  escolherImagem: (arquivo: File) => void
  tirarImagem: () => void
}

/** "Fundos animados" da Luneta Pro, na aba Fundo do editor. */
export function PainelFundosPro(p: PropsFundos): React.JSX.Element {
  const arquivo = useRef<HTMLInputElement>(null)
  return (
    <section className="grupo">
      <h3>Fundos animados · Pro</h3>
      {!p.pro && <p className="grupo-dica">Fundos que se mexem devagar atrás da gravação. Disponíveis na Luneta Pro.</p>}
      <div className="grade-pro" role="radiogroup" aria-label="Fundos animados">
        {FUNDOS_PRO.map((f, i) => (
          <button key={f.id} role="radio" aria-checked={p.fundo === f.id} aria-label={f.nome} title={p.pro ? f.nome : `${f.nome} (Luneta Pro)`}
            className={'amostra-pro' + (p.fundo === f.id ? ' ativa' : '')}
            onClick={() => (p.pro ? p.setFundo(f.id) : p.abrirPro())}>
            {f.id === 'pro-sua-imagem' ? <span className="amostra-imagem"><ImagePlus size={18} /></span> : <MiniFundo id={f.id} cores={p.cores} />}
            <span className="amostra-nome">{i + 1 <= 24 ? `${i + 1}. ` : ''}{f.nome}</span>
            {!p.pro && <span className="cadeado" aria-hidden><Lock size={11} /></span>}
          </button>
        ))}
      </div>
      {p.pro && p.fundo === 'pro-cores' && (
        <div className="linha-cores-marca">
          <label>Cor 1 <input type="color" value={p.cores[0]} onChange={(e) => p.setCores([e.target.value, p.cores[1]])} /></label>
          <label>Cor 2 <input type="color" value={p.cores[1]} onChange={(e) => p.setCores([p.cores[0], e.target.value])} /></label>
        </div>
      )}
      {p.pro && p.fundo === 'pro-sua-imagem' && (
        <div className="linha-cores-marca">
          <input ref={arquivo} type="file" accept="image/png,image/jpeg,image/webp" hidden
            onChange={(e) => { const a = e.target.files?.[0]; if (a) p.escolherImagem(a); e.target.value = '' }} />
          <button className="botao-fantasma" onClick={() => arquivo.current?.click()}><ImagePlus size={14} /> {p.temImagem ? 'Trocar imagem' : 'Escolher imagem'}</button>
          {p.temImagem && <button className="botao-fantasma" onClick={p.tirarImagem}><Trash2 size={14} /> Tirar</button>}
        </div>
      )}
    </section>
  )
}

interface PropsBordas {
  pro: boolean
  abrirPro: () => void
  valor: string | null
  setValor: (id: string | null) => void
}

/** "Bordas animadas" da Luneta Pro, na aba Câmera. Escolher uma substitui a moldura comum. */
export function PainelBordasPro(p: PropsBordas): React.JSX.Element {
  return (
    <section className="grupo">
      <h3>Bordas animadas · Pro</h3>
      {!p.pro && <p className="grupo-dica">Bordas que se mexem em volta da câmera. Disponíveis na Luneta Pro.</p>}
      <div className="grade-pro bordas" role="radiogroup" aria-label="Bordas animadas">
        {p.pro && (
          <button role="radio" aria-checked={!p.valor} className={'amostra-pro' + (!p.valor ? ' ativa' : '')} onClick={() => p.setValor(null)}>
            <span className="amostra-imagem">Nenhuma</span><span className="amostra-nome">Usar a moldura</span>
          </button>
        )}
        {BORDAS_PRO.map((b, i) => (
          <button key={b.id} role="radio" aria-checked={p.valor === b.id} aria-label={b.nome} title={p.pro ? b.nome : `${b.nome} (Luneta Pro)`}
            className={'amostra-pro' + (p.valor === b.id ? ' ativa' : '')}
            onClick={() => (p.pro ? p.setValor(b.id) : p.abrirPro())}>
            <MiniBorda id={b.id} />
            <span className="amostra-nome">{i + 1}. {b.nome}</span>
            {!p.pro && <span className="cadeado" aria-hidden><Lock size={11} /></span>}
          </button>
        ))}
      </div>
    </section>
  )
}
