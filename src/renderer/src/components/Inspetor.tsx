import { Captions, EyeOff, MousePointer2, Music, Palette, Smartphone, Type, Webcam, ZoomIn } from './Icones'
import { FUNDOS, fundoCss, type Ajustes, type MolduraCelular } from '../lib/compositor'

interface Props {
  ajustes: Ajustes
  mudar: <K extends keyof Ajustes>(k: K, valor: Ajustes[K]) => void
  aba: Aba
  setAba: (a: Aba) => void
  /** Os zooms foram editados na linha do tempo (o tempo dos automáticos não vale mais). */
  zoomsEditados: boolean
  aoRefazerZooms: () => void
  /** A gravação tem atalhos de teclado registrados (gravações antigas não têm). */
  temTeclas: boolean
  /** Gravação do celular: aparece a aba Aparelho (moldura) e some a aba Cursor (no celular não há mouse). */
  celular: boolean
  legendas: React.ReactNode
  textos: React.ReactNode
  camera: React.ReactNode
  ocultar: React.ReactNode
  /** Música de fundo (aba Áudio). */
  audio: React.ReactNode
  /** "Sua marca" (Luneta Pro), no fim da aba Fundo. */
  marca: React.ReactNode
  /** Fundos animados da Luneta Pro, logo depois dos papéis de parede. */
  fundosPro: React.ReactNode
}

const ABAS = [
  { id: 'fundo', nome: 'Fundo', Icone: Palette },
  { id: 'zoom', nome: 'Zoom', Icone: ZoomIn },
  { id: 'cursor', nome: 'Cursor', Icone: MousePointer2 },
  { id: 'camera', nome: 'Câmera', Icone: Webcam },
  { id: 'legendas', nome: 'Legendas', Icone: Captions },
  { id: 'textos', nome: 'Textos', Icone: Type },
  { id: 'ocultar', nome: 'Ocultar', Icone: EyeOff },
  { id: 'audio', nome: 'Áudio', Icone: Music },
  { id: 'aparelho', nome: 'Aparelho', Icone: Smartphone }
] as const
export type Aba = (typeof ABAS)[number]['id']

const MOLDURAS: [MolduraCelular, string][] = [['escura', 'Preta'], ['clara', 'Branca'], ['nenhuma', 'Sem moldura']]

export default function Inspetor({
  ajustes, mudar, aba, setAba, zoomsEditados, aoRefazerZooms, temTeclas, celular, legendas, textos, camera, ocultar, audio, marca, fundosPro
}: Props): React.JSX.Element {
  return (
    <aside className="inspetor vidro">
      <div className="abas" role="tablist">
        {ABAS.filter((a) => (celular ? a.id !== 'cursor' : a.id !== 'aparelho')).map(({ id, nome, Icone }) => (
          <button key={id} role="tab" aria-selected={aba === id} className={'aba' + (aba === id ? ' ativa' : '')} onClick={() => setAba(id)}>
            <Icone size={16} />
            {nome}
          </button>
        ))}
      </div>

      <div className="painel-aba" role="tabpanel">
        {aba === 'fundo' && (
          <>
            <Grupo titulo="Papel de parede">
              <div className="fundos" role="radiogroup" aria-label="Fundo">
                {FUNDOS.map((f) => (
                  <button
                    key={f.id}
                    role="radio"
                    aria-checked={ajustes.fundo === f.id}
                    className={'amostra' + (ajustes.fundo === f.id ? ' ativa' : '')}
                    style={{ background: fundoCss(f) }}
                    onClick={() => mudar('fundo', f.id)}
                    title={f.nome}
                    aria-label={f.nome}
                  />
                ))}
              </div>
            </Grupo>
            {fundosPro}
            <Grupo titulo="Moldura">
              <Deslizante rotulo="Margem" valor={`${ajustes.margem}%`} min={0} max={15} passo={1} atual={ajustes.margem} aoMudar={(v) => mudar('margem', v)} />
              <Deslizante rotulo="Cantos" valor={`${ajustes.raio}px`} min={0} max={48} passo={1} atual={ajustes.raio} aoMudar={(v) => mudar('raio', v)} />
              <Chave rotulo="Sombra" ligado={ajustes.sombra} aoMudar={(v) => mudar('sombra', v)} />
            </Grupo>
            {marca}
          </>
        )}

        {aba === 'zoom' && (
          <>
            <Grupo titulo="Zoom automático" dica="Cada clique vira uma aproximação suave; a câmera segue o cursor enquanto está perto.">
              <Deslizante rotulo="Aproximação" valor={`${ajustes.zoom.toFixed(1)}×`} min={1} max={3.5} passo={0.1} atual={ajustes.zoom} aoMudar={(v) => mudar('zoom', v)} />
              {zoomsEditados ? (
                <div className="aviso-zooms">
                  <p>Você editou os zooms na linha do tempo. Mova, estique ou apague os blocos lá; dois cliques na faixa criam um novo.</p>
                  <button className="botao-fantasma largo" onClick={aoRefazerZooms}>Voltar aos zooms automáticos</button>
                </div>
              ) : (
                <Deslizante rotulo="Tempo aproximado" valor={`${ajustes.segurarSeg.toFixed(1)} s`} min={0.5} max={5} passo={0.1} atual={ajustes.segurarSeg} aoMudar={(v) => mudar('segurarSeg', v)} />
              )}
              {/* Por dentro é "suavidade" (1 = câmera rápida, 10 = lenta); na tela, para a direita = mais rápido. */}
              <Deslizante rotulo="Velocidade do zoom" valor={nomeVelocidade(ajustes.suavidade)} min={1} max={10} passo={0.5} atual={11 - ajustes.suavidade} aoMudar={(v) => mudar('suavidade', 11 - v)} />
            </Grupo>
            {/* O usuário não achou a lupa nem o instantâneo (24/10): eles ficam no bloco de zoom da linha do tempo. */}
            <Grupo titulo="Lupa e zoom instantâneo" dica="Clique num bloco azul da faixa Zoom, na linha do tempo, e escolha embaixo da prévia.">
              <ul className="dicas-zoom">
                <li><strong>Lupa:</strong> em vez de aproximar a tela toda, um círculo aumenta só o pedaço perto do cursor.</li>
                <li><strong>Instantâneo:</strong> o zoom entra e sai de uma vez, sem a animação.</li>
              </ul>
            </Grupo>
            <Grupo titulo="Desfoque de movimento" dica="Rastro suave quando a câmera e o cursor andam rápido, como numa filmagem. Parado, nada muda.">
              <Deslizante rotulo="Intensidade" valor={ajustes.desfoqueMovimento === 0 ? 'Desligado' : `${Math.round(ajustes.desfoqueMovimento * 100)}%`}
                min={0} max={1} passo={0.05} atual={ajustes.desfoqueMovimento} aoMudar={(v) => mudar('desfoqueMovimento', v)} />
            </Grupo>
          </>
        )}

        {aba === 'legendas' && legendas}
        {aba === 'textos' && textos}
        {aba === 'camera' && camera}
        {aba === 'ocultar' && ocultar}
        {aba === 'audio' && audio}

        {aba === 'aparelho' && (
          <Grupo titulo="Moldura do celular" dica="O corpo do aparelho em volta da tela gravada. Em qualquer formato, o celular aparece inteiro.">
            <div className="segmentado auto" role="radiogroup" aria-label="Moldura do celular" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
              {MOLDURAS.map(([v, nome]) => (
                <button key={v} role="radio" aria-checked={ajustes.moldura === v} className={ajustes.moldura === v ? 'ativo' : ''} onClick={() => mudar('moldura', v)}>{nome}</button>
              ))}
            </div>
          </Grupo>
        )}

        {aba === 'cursor' && (
          <>
            <Grupo titulo="Cursor">
              <Deslizante rotulo="Tamanho" valor={`${ajustes.cursor.toFixed(1)}×`} min={0.6} max={3} passo={0.1} atual={ajustes.cursor} aoMudar={(v) => mudar('cursor', v)} />
              <Chave rotulo="Efeito nos cliques" ligado={ajustes.efeitoClique} aoMudar={(v) => mudar('efeitoClique', v)} />
              <Chave rotulo="Esconder quando parado" ligado={ajustes.esconderCursorParado} aoMudar={(v) => mudar('esconderCursorParado', v)} />
            </Grupo>
            <Grupo titulo="Atalhos de teclado"
              dica={temTeclas
                ? 'Mostra Ctrl+C, Enter, Esc... na tela. Arraste na prévia para mudar a altura. Por privacidade, o que você digita não é gravado.'
                : 'Esta gravação é de antes dos atalhos. Nas próximas, Ctrl+C, Enter, Esc... aparecem na tela.'}>
              <Chave rotulo="Mostrar atalhos" ligado={ajustes.teclas.ativo && temTeclas} desativado={!temTeclas}
                aoMudar={(v) => mudar('teclas', { ...ajustes.teclas, ativo: v })} />
              {temTeclas && ajustes.teclas.ativo && (
                <Deslizante rotulo="Tamanho" valor={`${ajustes.teclas.tamanho.toFixed(1)}×`} min={0.6} max={2} passo={0.1}
                  atual={ajustes.teclas.tamanho} aoMudar={(v) => mudar('teclas', { ...ajustes.teclas, tamanho: v })} />
              )}
            </Grupo>
            <Grupo titulo="Avançado" dica="Use só se o cursor parecer adiantado ou atrasado em relação ao vídeo.">
              <Deslizante rotulo="Sincronia do mouse" valor={`${ajustes.sincroniaMs} ms`} min={-500} max={500} passo={10} atual={ajustes.sincroniaMs} aoMudar={(v) => mudar('sincroniaMs', v)} />
            </Grupo>
          </>
        )}
      </div>
    </aside>
  )
}

export function Grupo({ titulo, dica, children }: { titulo: string; dica?: string; children: React.ReactNode }): React.JSX.Element {
  return (
    <section className="grupo">
      <h3>{titulo}</h3>
      {dica && <p className="grupo-dica">{dica}</p>}
      {children}
    </section>
  )
}

/** Nome da velocidade do zoom para a pessoa (o padrão é suavidade 4). */
function nomeVelocidade(suavidade: number): string {
  if (suavidade <= 2) return 'Bem rápida'
  if (suavidade < 4) return 'Rápida'
  if (suavidade === 4) return 'Padrão'
  if (suavidade <= 6.5) return 'Calma'
  return 'Bem lenta'
}

interface DeslizanteProps {
  rotulo: string
  valor: string
  min: number
  max: number
  passo: number
  atual: number
  aoMudar: (v: number) => void
}

export function Deslizante({ rotulo, valor, min, max, passo, atual, aoMudar }: DeslizanteProps): React.JSX.Element {
  const pct = ((atual - min) / (max - min)) * 100
  return (
    <label className="deslizante">
      <span className="deslizante-topo"><span>{rotulo}</span><span className="valor">{valor}</span></span>
      <input type="range" min={min} max={max} step={passo} value={atual} style={{ '--pct': `${pct}%` } as React.CSSProperties}
        onChange={(e) => aoMudar(+e.target.value)} />
    </label>
  )
}

export function Chave({ rotulo, ligado, aoMudar, desativado }: {
  rotulo: string; ligado: boolean; aoMudar: (v: boolean) => void; desativado?: boolean
}): React.JSX.Element {
  return (
    <label className={'chave' + (desativado ? ' desativada' : '')}>
      <span>{rotulo}</span>
      <input type="checkbox" role="switch" checked={ligado} disabled={desativado} onChange={(e) => aoMudar(e.target.checked)} />
      <span className="trilho" aria-hidden><span className="bolinha" /></span>
    </label>
  )
}
