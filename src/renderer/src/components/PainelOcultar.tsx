import { Clock, MousePointerSquareDashed, Trash2 } from './Icones'
import { MODOS_OCULTAR, type AreaOculta } from '../lib/ocultar'

interface Props {
  areas: AreaOculta[]
  setAreas: (fn: (a: AreaOculta[]) => AreaOculta[]) => void
  selecionada: string | null
  selecionar: (id: string | null) => void
  agora: number
  dur: number
  irPara: (t: number) => void
}

const fmt = (s: number): string => s.toFixed(1)

export default function PainelOcultar({ areas, setAreas, selecionada, selecionar, agora, dur, irPara }: Props): React.JSX.Element {
  const mudar = (id: string, campo: Partial<AreaOculta>): void => setAreas((l) => l.map((a) => (a.id === id ? { ...a, ...campo } : a)))
  const apagar = (id: string): void => {
    setAreas((l) => l.filter((a) => a.id !== id))
    if (selecionada === id) selecionar(null)
  }

  return (
    <>
      <section className="grupo">
        <h3>Dados sensíveis</h3>
        <p className="grupo-dica">
          Arraste na prévia sobre e-mails, senhas, saldos ou chaves. A área acompanha o zoom e começa valendo para o vídeo todo:
          na faixa <strong>Ocultar</strong> da linha do tempo, puxe as pontas para ela aparecer só quando precisa, ou use <strong>Dividir aqui</strong>.
        </p>
        <div className="dica-desenhar"><MousePointerSquareDashed size={18} /> Arraste na prévia para cobrir uma área</div>
      </section>

      {areas.length > 0 && (
        <section className="grupo">
          <ol className="lista-textos">
            {areas.map((a, i) => {
              const visivel = agora >= a.inicio && agora <= a.fim
              return (
                <li key={a.id} className={(visivel ? 'visivel' : '') + (a.id === selecionada ? ' selecionado' : '')} onClick={() => selecionar(a.id)}>
                  <div className="texto-topo">
                    <strong className="area-nome">Área {i + 1}</strong>
                    <button className="botao-icone" onClick={(e) => { e.stopPropagation(); apagar(a.id) }} aria-label={`Apagar área ${i + 1}`} title="Apagar">
                      <Trash2 size={14} />
                    </button>
                  </div>
                  <div className="segmentado" role="radiogroup" aria-label="Como ocultar">
                    {MODOS_OCULTAR.map((m) => (
                      <button key={m.id} role="radio" aria-checked={a.modo === m.id} className={a.modo === m.id ? 'ativo' : ''}
                        onClick={() => mudar(a.id, { modo: m.id })}>{m.nome}</button>
                    ))}
                  </div>
                  <div className="texto-tempos">
                    <label>
                      <span>De</span>
                      <input type="number" step={0.1} min={0} max={a.fim - 0.2} value={fmt(a.inicio)}
                        onChange={(e) => mudar(a.id, { inicio: Math.min(Math.max(0, +e.target.value), a.fim - 0.2) })} />
                    </label>
                    <button className="botao-icone" title="Começar agora" aria-label="Começar no momento atual"
                      onClick={() => mudar(a.id, { inicio: Math.min(agora, a.fim - 0.2) })}><Clock size={13} /></button>
                    <label>
                      <span>até</span>
                      <input type="number" step={0.1} min={a.inicio + 0.2} max={dur} value={fmt(a.fim)}
                        onChange={(e) => mudar(a.id, { fim: Math.max(Math.min(dur, +e.target.value), a.inicio + 0.2) })} />
                    </label>
                    <button className="botao-icone" title="Terminar agora" aria-label="Terminar no momento atual"
                      onClick={() => mudar(a.id, { fim: Math.max(agora, a.inicio + 0.2) })}><Clock size={13} /></button>
                    {a.inicio > 0.05 || a.fim < dur - 0.05
                      ? <button className="link-tempo" onClick={() => mudar(a.id, { inicio: 0, fim: dur })}>vídeo todo</button>
                      : <button className="link-tempo" onClick={() => irPara(a.inicio)}>ver</button>}
                  </div>
                </li>
              )
            })}
          </ol>
        </section>
      )}
    </>
  )
}
