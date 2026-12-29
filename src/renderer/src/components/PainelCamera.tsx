import { ArrowLeft, CameraOff, Plus, Trash2 } from './Icones'
import { FILTROS, FORMAS, POSICOES, type EstiloCamera, type Moldura, type NoZoom } from '../lib/camera'
import { LAYOUTS, type LayoutBase, type OpcoesDividida, type TrechoLayout } from '../lib/layouts'
import { PainelBordasPro } from './PainelFundosPro'

interface Props {
  temCamera: boolean
  temVoz: boolean
  estilo: EstiloCamera
  setEstilo: (e: EstiloCamera) => void
  pro: boolean
  abrirPro: () => void
  /** Formato vertical: a tela dividida fica uma em cima da outra. */
  vertical: boolean
  /** Trecho escolhido na faixa "Layouts": o painel vira o editor dele. */
  trecho: TrechoLayout | null
  mudarTrecho: (campo: Partial<TrechoLayout>) => void
  apagarTrecho: () => void
  fecharTrecho: () => void
  adicionarTrecho: () => void
}

/** 0:02,0 (com décimo: os trechos começam em qualquer ponto, não em segundos redondos). */
const tempoCurto = (s: number): string => {
  const d = Math.round(s * 10) / 10
  return `${Math.floor(d / 60)}:${(d % 60).toFixed(1).padStart(4, '0').replace('.', ',')}`
}

const MOLDURAS: [Moldura, string][] = [['nenhuma', 'Nenhuma'], ['solida', 'Sólida'], ['degrade', 'Degradê'], ['anel', 'Anel'], ['neon', 'Neon']]
const NO_ZOOM: [NoZoom, string][] = [['diminuir', 'Diminuir'], ['esconder', 'Esconder'], ['nada', 'Nada']]
const CORES = ['#ffffff', '#ffd23f', '#ff4d8d', '#8b5cf6', '#22d3ee', '#39ff6a', '#ff7a1a', '#000000']

// Combinações prontas de moldura, para começar rápido.
const COMBINACOES: { nome: string; estilo: Partial<EstiloCamera> }[] = [
  { nome: 'Stories', estilo: { forma: 'circulo', moldura: 'anel', corBorda: '#ffb547', corBorda2: '#ff4d8d', espessura: 1.4 } },
  { nome: 'Neon', estilo: { forma: 'squircle', moldura: 'neon', corBorda: '#22d3ee', espessura: 1.2 } },
  { nome: 'Clean', estilo: { forma: 'squircle', moldura: 'solida', corBorda: '#ffffff', espessura: 1 } },
  { nome: 'Marca', estilo: { forma: 'circulo', moldura: 'degrade', corBorda: '#ffb547', corBorda2: '#8b5cf6', espessura: 1.6 } }
]

export default function PainelCamera({
  temCamera, temVoz, estilo: e, setEstilo, pro, abrirPro, vertical, trecho, mudarTrecho, apagarTrecho, fecharTrecho, adicionarTrecho
}: Props): React.JSX.Element {
  const mudar = <K extends keyof EstiloCamera>(k: K, v: EstiloCamera[K]): void => setEstilo({ ...e, [k]: v })

  if (!temCamera) {
    return (
      <div className="legendas-vazio">
        <CameraOff size={22} />
        <strong>Sem câmera nesta gravação</strong>
        <p>Escolha a sua webcam na tela inicial antes de gravar, e ela aparece aqui como um balão.</p>
      </div>
    )
  }

  if (trecho) {
    const tipo = LAYOUTS.find((l) => l.id === trecho.tipo)!
    const dividida = trecho.dividida ?? e.dividida
    const posicao = trecho.posicao ?? { x: e.x, y: e.y }
    return (
      <>
        <button className="botao-fantasma pequeno voltar-layout" onClick={fecharTrecho}>
          <ArrowLeft size={14} /> Fechar o editor de layout
        </button>
        <section className="grupo">
          <h3>Layout de {tempoCurto(trecho.inicio)} a {tempoCurto(trecho.fim)}</h3>
          <Segmentado opcoes={LAYOUTS.map((l) => [l.id, l.nome])} valor={trecho.tipo} aoMudar={(tipo) => mudarTrecho({ tipo })} rotulo="Layout deste trecho" />
          <p className="grupo-dica">{tipo.dica}</p>
        </section>
        {trecho.tipo === 'canto' && (
          <section className="grupo">
            <h3>Posição neste trecho</h3>
            <p className="grupo-dica">Escolha um canto ou arraste o balão direto na prévia.</p>
            <Cantos x={posicao.x} y={posicao.y} aoMudar={(p) => mudarTrecho({ posicao: p })} />
            <Chave rotulo="Tamanho próprio neste trecho" ligado={trecho.tamanho !== undefined}
              aoMudar={(v) => mudarTrecho({ tamanho: v ? e.tamanho : undefined })} />
            {trecho.tamanho !== undefined && (
              <Deslizante rotulo="Tamanho" valor={`${Math.round(trecho.tamanho * 100)}%`} min={0.12} max={0.5} passo={0.01} atual={trecho.tamanho}
                aoMudar={(v) => mudarTrecho({ tamanho: v })} />
            )}
          </section>
        )}
        {trecho.tipo === 'dividida' && (
          <OpcoesDaDivisao opcoes={dividida} vertical={vertical} aoMudar={(d) => mudarTrecho({ dividida: d })} />
        )}
        <section className="grupo">
          <Chave rotulo="Desativar este trecho" ligado={!!trecho.desativado} aoMudar={(v) => mudarTrecho({ desativado: v || undefined })} />
          <p className="grupo-dica">Desativado, o trecho fica na linha do tempo, mas o vídeo segue o layout de fora dele.</p>
          <button className="botao-perigo" onClick={apagarTrecho}><Trash2 size={14} /> Apagar trecho</button>
        </section>
      </>
    )
  }

  const BASES = LAYOUTS.filter((l) => l.id !== 'cheia')
  return (
    <>
      <section className="grupo">
        <h3>Layout</h3>
        <Segmentado opcoes={BASES.map((l) => [l.id as LayoutBase, l.nome])} valor={e.layout} aoMudar={(v) => mudar('layout', v)} rotulo="Layout da câmera no vídeo inteiro" />
        <p className="grupo-dica">{BASES.find((l) => l.id === e.layout)?.dica}</p>
      </section>
      {e.layout === 'dividida' && <OpcoesDaDivisao opcoes={e.dividida} vertical={vertical} aoMudar={(d) => mudar('dividida', d)} />}
      <section className="grupo">
        <h3>Trocar no meio do vídeo</h3>
        <p className="grupo-dica">Ponha a câmera em tela cheia na abertura, divida a tela numa explicação ou esconda a câmera num trecho. A troca é animada sozinha.</p>
        <button className="botao-fantasma pequeno" onClick={adicionarTrecho}><Plus size={14} /> Adicionar layout na agulha</button>
      </section>

      <section className="grupo">
        <h3>Balão</h3>
        <div className="combinacoes">
          {COMBINACOES.map((c) => (
            <button key={c.nome} className="sugestao" onClick={() => setEstilo({ ...e, ...c.estilo })}>{c.nome}</button>
          ))}
        </div>
      </section>

      <section className="grupo">
        <h3>Formato</h3>
        <div className="formas-camera" role="radiogroup" aria-label="Formato do balão">
          {FORMAS.map((f) => (
            <button key={f.id} role="radio" aria-checked={e.forma === f.id} className={e.forma === f.id ? 'ativo' : ''}
              onClick={() => mudar('forma', f.id)} title={f.nome}>
              <span className={'forma-icone forma-' + f.id} aria-hidden />
              <span>{f.nome}</span>
            </button>
          ))}
        </div>
        <Deslizante rotulo="Tamanho" valor={`${Math.round(e.tamanho * 100)}%`} min={0.12} max={0.5} passo={0.01} atual={e.tamanho}
          aoMudar={(v) => mudar('tamanho', v)} />
      </section>

      <section className="grupo">
        <h3>Moldura</h3>
        <Segmentado opcoes={MOLDURAS} valor={e.moldura} aoMudar={(v) => setEstilo({ ...e, moldura: v, bordaPro: null })} rotulo="Moldura" />
        {pro && e.bordaPro && <p className="grupo-dica">A borda animada está no lugar da moldura. Escolha uma moldura para voltar a ela.</p>}
        {e.moldura !== 'nenhuma' && (
          <>
            <Cores rotulo={e.moldura === 'degrade' || e.moldura === 'anel' ? 'Cor 1' : 'Cor'} valor={e.corBorda} aoMudar={(v) => mudar('corBorda', v)} />
            {(e.moldura === 'degrade' || e.moldura === 'anel') && (
              <Cores rotulo="Cor 2" valor={e.corBorda2} aoMudar={(v) => mudar('corBorda2', v)} />
            )}
            <Deslizante rotulo="Espessura" valor={`${e.espessura.toFixed(1)}×`} min={0.4} max={3} passo={0.1} atual={e.espessura}
              aoMudar={(v) => mudar('espessura', v)} />
          </>
        )}
        <Chave rotulo="Sombra" ligado={e.sombra} aoMudar={(v) => mudar('sombra', v)} />
        <Chave rotulo="Pulsar ao falar" ligado={e.pulsarAoFalar && temVoz} aoMudar={(v) => mudar('pulsarAoFalar', v)} desativado={!temVoz} />
        <Chave rotulo="Sumir quando você não está falando" ligado={e.esconderNoSilencio && temVoz} aoMudar={(v) => mudar('esconderNoSilencio', v)} desativado={!temVoz} />
        {!temVoz && <p className="grupo-dica">Para pulsar ou sumir com a voz, grave com microfone.</p>}
      </section>

      <PainelBordasPro pro={pro} abrirPro={abrirPro} valor={pro ? e.bordaPro : null} setValor={(v) => mudar('bordaPro', v)} />

      <section className="grupo">
        <h3>Posição</h3>
        <p className="grupo-dica">Escolha um canto ou arraste o balão direto na prévia.</p>
        <Cantos x={e.x} y={e.y} aoMudar={(p) => setEstilo({ ...e, ...p })} />
        <span className="rotulo-linha">Quando o vídeo dá zoom</span>
        <Segmentado opcoes={NO_ZOOM} valor={e.noZoom} aoMudar={(v) => mudar('noZoom', v)} rotulo="Câmera durante o zoom" />
      </section>

      <section className="grupo">
        <h3>Enquadramento</h3>
        <Deslizante rotulo="Aproximar o rosto" valor={`${e.enquadramento.toFixed(2)}×`} min={1} max={2.5} passo={0.05} atual={e.enquadramento}
          aoMudar={(v) => mudar('enquadramento', v)} />
        <Deslizante rotulo="Horizontal" valor={`${Math.round(e.focoX * 100)}%`} min={0} max={1} passo={0.01} atual={e.focoX}
          aoMudar={(v) => mudar('focoX', v)} />
        <Deslizante rotulo="Vertical" valor={`${Math.round(e.focoY * 100)}%`} min={0} max={1} passo={0.01} atual={e.focoY}
          aoMudar={(v) => mudar('focoY', v)} />
        <Chave rotulo="Espelhar (como no espelho)" ligado={e.espelhar} aoMudar={(v) => mudar('espelhar', v)} />
      </section>

      <section className="grupo">
        <h3>Luz</h3>
        <div className="combinacoes" role="radiogroup" aria-label="Filtro de luz">
          {FILTROS.map((f) => (
            <button key={f.id} role="radio" aria-checked={e.filtro === f.id} className={'sugestao' + (e.filtro === f.id ? ' ativa' : '')}
              onClick={() => mudar('filtro', f.id)}>{f.nome}</button>
          ))}
        </div>
      </section>

      <section className="grupo">
        <h3>Etiqueta com nome</h3>
        <input className="campo-etiqueta" placeholder="Ex.: Lucas · Luneta" value={e.etiqueta} maxLength={40}
          onChange={(ev) => mudar('etiqueta', ev.target.value)} aria-label="Etiqueta com nome" />
      </section>
    </>
  )
}

function Cantos({ x, y, aoMudar }: { x: number; y: number; aoMudar: (p: { x: number; y: number }) => void }): React.JSX.Element {
  return (
    <div className="posicoes-camera" role="radiogroup" aria-label="Posição da câmera">
      {POSICOES.map((p) => {
        const ativo = Math.abs(x - p.x) < 0.02 && Math.abs(y - p.y) < 0.02
        return (
          <button key={p.id} role="radio" aria-checked={ativo} aria-label={p.nome} title={p.nome} className={ativo ? 'ativo' : ''}
            style={{ '--px': `${p.x * 100}%`, '--py': `${p.y * 100}%` } as React.CSSProperties}
            onClick={() => aoMudar({ x: p.x, y: p.y })} />
        )
      })}
    </div>
  )
}

/** Tela dividida: quanto fica para a tela gravada, de que lado fica a câmera e a margem. */
function OpcoesDaDivisao({ opcoes: o, vertical, aoMudar }: { opcoes: OpcoesDividida; vertical: boolean; aoMudar: (o: OpcoesDividida) => void }): React.JSX.Element {
  const tela = Math.round(o.proporcao * 100)
  return (
    <section className="grupo">
      <h3>Tela dividida</h3>
      <Deslizante rotulo="Divisão" valor={`Tela ${tela}% · câmera ${100 - tela}%`} min={0.5} max={0.8} passo={0.01} atual={o.proporcao}
        aoMudar={(v) => aoMudar({ ...o, proporcao: v })} />
      <Chave rotulo={vertical ? 'Câmera em cima' : 'Câmera à esquerda'} ligado={o.inverter} aoMudar={(v) => aoMudar({ ...o, inverter: v })} />
      <Chave rotulo="Margem em volta" ligado={o.margem} aoMudar={(v) => aoMudar({ ...o, margem: v })} />
      <p className="grupo-dica">{o.margem ? 'Usa a margem e os cantos da aba Fundo, em volta e entre as duas.' : 'Tela e câmera ocupam o vídeo inteiro.'}</p>
    </section>
  )
}

function Chave({ rotulo, ligado, aoMudar, desativado }: {
  rotulo: string; ligado: boolean; aoMudar: (v: boolean) => void; desativado?: boolean
}): React.JSX.Element {
  return (
    <label className={'chave' + (desativado ? ' desativada' : '')}>
      <span>{rotulo}</span>
      <input type="checkbox" role="switch" checked={ligado} disabled={desativado} onChange={(ev) => aoMudar(ev.target.checked)} />
      <span className="trilho" aria-hidden><span className="bolinha" /></span>
    </label>
  )
}

function Deslizante({ rotulo, valor, min, max, passo, atual, aoMudar }: {
  rotulo: string; valor: string; min: number; max: number; passo: number; atual: number; aoMudar: (v: number) => void
}): React.JSX.Element {
  return (
    <label className="deslizante">
      <span className="deslizante-topo"><span>{rotulo}</span><span className="valor">{valor}</span></span>
      <input type="range" min={min} max={max} step={passo} value={atual}
        style={{ '--pct': `${((atual - min) / (max - min)) * 100}%` } as React.CSSProperties}
        onChange={(ev) => aoMudar(+ev.target.value)} />
    </label>
  )
}

function Segmentado<T extends string>({ opcoes, valor, aoMudar, rotulo }: {
  opcoes: [T, string][]; valor: T; aoMudar: (v: T) => void; rotulo: string
}): React.JSX.Element {
  return (
    <div className="segmentado auto" role="radiogroup" aria-label={rotulo} style={{ gridTemplateColumns: `repeat(${opcoes.length}, 1fr)` }}>
      {opcoes.map(([v, nome]) => (
        <button key={v} role="radio" aria-checked={valor === v} className={valor === v ? 'ativo' : ''} onClick={() => aoMudar(v)}>{nome}</button>
      ))}
    </div>
  )
}

function Cores({ rotulo, valor, aoMudar }: { rotulo: string; valor: string; aoMudar: (v: string) => void }): React.JSX.Element {
  return (
    <div className="seletor-cor">
      <span>{rotulo}</span>
      <div className="cores">
        {CORES.map((c) => (
          <button key={c} className={'cor' + (valor.toLowerCase() === c ? ' ativa' : '')} style={{ background: c }}
            onClick={() => aoMudar(c)} aria-label={`${rotulo}: ${c}`} />
        ))}
        <label className="cor personalizada" title="Outra cor">
          <input type="color" value={valor} onChange={(ev) => aoMudar(ev.target.value)} aria-label={`${rotulo}: outra cor`} />
        </label>
      </div>
    </div>
  )
}
