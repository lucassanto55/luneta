import { Clock, Plus, Trash2 } from './Icones'
import { ESTILOS_PRONTOS } from '../lib/legendas'
import { listarEstilos } from '../lib/estilosUsuario'
import { SUGESTOES, novoTexto, type TextoTela } from '../lib/textos'

interface Props {
  textos: TextoTela[]
  setTextos: (fn: (t: TextoTela[]) => TextoTela[]) => void
  agora: number
  dur: number
  irPara: (t: number) => void
}

const fmt = (s: number): string => s.toFixed(1)

export default function PainelTextos({ textos, setTextos, agora, dur, irPara }: Props): React.JSX.Element {
  const meus = listarEstilos()
  const adicionar = (texto: string): void => setTextos((l) => [...l, novoTexto(texto, agora, dur)])
  const mudar = (id: string, campo: Partial<TextoTela>): void =>
    setTextos((l) => l.map((t) => (t.id === id ? { ...t, ...campo } : t)))
  const apagar = (id: string): void => setTextos((l) => l.filter((t) => t.id !== id))

  return (
    <>
      <section className="grupo">
        <h3>Títulos e chamadas</h3>
        <p className="grupo-dica">Entram no momento atual do vídeo e ficam 3 segundos. Arraste na prévia para mudar a altura.</p>
        <div className="sugestoes">
          {SUGESTOES.map((s) => (
            <button key={s} className="sugestao" onClick={() => adicionar(s)}>{s}</button>
          ))}
        </div>
        <button className="botao-fantasma largo" onClick={() => adicionar('Seu texto')}><Plus size={15} /> Texto em branco</button>
      </section>

      {textos.length === 0 ? (
        <p className="grupo-dica centro">Nenhum texto ainda.</p>
      ) : (
        <section className="grupo">
          <ol className="lista-textos">
            {[...textos].sort((a, b) => a.inicio - b.inicio).map((tx) => {
              const visivel = agora >= tx.inicio && agora <= tx.fim
              return (
                <li key={tx.id} className={visivel ? 'visivel' : ''}>
                  <div className="texto-topo">
                    <input className="texto-campo" value={tx.texto} onChange={(e) => mudar(tx.id, { texto: e.target.value })} aria-label="Texto" />
                    <button className="botao-icone" onClick={() => apagar(tx.id)} aria-label="Apagar texto" title="Apagar"><Trash2 size={14} /></button>
                  </div>
                  <div className="texto-tempos">
                    <label>
                      <span>De</span>
                      <input type="number" step={0.1} min={0} max={tx.fim - 0.2} value={fmt(tx.inicio)}
                        onChange={(e) => mudar(tx.id, { inicio: Math.min(Math.max(0, +e.target.value), tx.fim - 0.2) })} />
                    </label>
                    <button className="botao-icone" title="Começar agora" aria-label="Começar no momento atual"
                      onClick={() => mudar(tx.id, { inicio: Math.min(agora, tx.fim - 0.2) })}><Clock size={13} /></button>
                    <label>
                      <span>até</span>
                      <input type="number" step={0.1} min={tx.inicio + 0.2} max={dur} value={fmt(tx.fim)}
                        onChange={(e) => mudar(tx.id, { fim: Math.max(Math.min(dur, +e.target.value), tx.inicio + 0.2) })} />
                    </label>
                    <button className="botao-icone" title="Terminar agora" aria-label="Terminar no momento atual"
                      onClick={() => mudar(tx.id, { fim: Math.max(agora, tx.inicio + 0.2) })}><Clock size={13} /></button>
                    <button className="link-tempo" onClick={() => irPara(tx.inicio)}>ver</button>
                  </div>
                  <div className="texto-estilo">
                    <select value={tx.estilo} onChange={(e) => mudar(tx.id, { estilo: e.target.value })} aria-label="Estilo do texto">
                      <optgroup label="Estilos prontos">
                        {ESTILOS_PRONTOS.map((e) => <option key={e.id} value={e.id}>{e.nome}</option>)}
                      </optgroup>
                      {meus.length > 0 && (
                        <optgroup label="Meus estilos">
                          {meus.map((e) => <option key={e.id} value={e.id}>{e.nome}</option>)}
                        </optgroup>
                      )}
                    </select>
                    <label className="tamanho-texto" title="Tamanho">
                      <span>Tam.</span>
                      <input type="range" min={0.5} max={2.5} step={0.05} value={tx.tamanho}
                        style={{ '--pct': `${((tx.tamanho - 0.5) / 2) * 100}%` } as React.CSSProperties}
                        onChange={(e) => mudar(tx.id, { tamanho: +e.target.value })} />
                    </label>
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
