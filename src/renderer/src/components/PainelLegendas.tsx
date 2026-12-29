import { useEffect, useRef, useState } from 'react'
import { Languages, Loader2, MicOff, RefreshCw, Save, Scissors, Sparkles, X } from './Icones'
import type { Idioma, ProgressoLegendas } from '../../../shared/tipos'
import type { OpcoesSilencio } from '../lib/cortes'
import { apagarEstilo, listarEstilos, salvarEstilo, type EstiloSalvo } from '../lib/estilosUsuario'
import { naFila } from '../lib/filaDeDesenho'
import { FONTES, carregarFontes } from '../lib/fontes'
import {
  ESTILOS_PRONTOS, aplicarEstiloPronto, desenharLegenda, type EstiloLegenda, type Frase
} from '../lib/legendas'

interface Props {
  temAudio: boolean
  frases: Frase[] | null
  estilo: EstiloLegenda
  setEstilo: (e: EstiloLegenda) => void
  progresso: ProgressoLegendas | null
  erro: string | null
  gerar: (idioma: Idioma) => void
  editar: (frase: Frase, texto: string) => void
  irPara: (t: number) => void
  agora: number
  idioma: Idioma
  setIdioma: (i: Idioma) => void
  idiomasProntos: Record<Idioma, boolean>
  silencio: OpcoesSilencio
  setSilencio: (s: OpcoesSilencio) => void
  removidos: { quantidade: number; segundos: number }
  pro: boolean
  abrirPro: () => void
}

const tempo = (s: number): string => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
const CORES = ['#ffffff', '#ffd23f', '#39ff6a', '#22d3ee', '#ff4d8d', '#8b5cf6', '#ff7a1a', '#000000']

// Frase de exemplo para as miniaturas dos estilos (a 2ª palavra aparece "sendo falada").
const EXEMPLO: Frase = {
  inicio: 0, fim: 1.5,
  palavras: [{ inicio: 0, fim: 0.5, texto: 'Seu' }, { inicio: 0.5, fim: 1, texto: 'vídeo' }, { inicio: 1, fim: 1.5, texto: 'brilha' }]
}

function Miniatura({ estilo, ativo, nome, aoClicar, fontesProntas }: {
  estilo: EstiloLegenda; ativo: boolean; nome: string; aoClicar: () => void; fontesProntas: boolean
}): React.JSX.Element {
  const ref = useRef<HTMLCanvasElement>(null)
  // O estilo chega como objeto novo a cada atualização do painel (10×/s tocando): só redesenha
  // quando ele muda de verdade, e só com as fontes prontas (antes desenhava tudo duas vezes).
  const chave = JSON.stringify(estilo)
  useEffect(() => {
    if (!fontesProntas) return
    return naFila(() => {
      const c = ref.current
      if (!c) return
      const estilo: EstiloLegenda = JSON.parse(chave)
      const ctx = c.getContext('2d')!
      const g = ctx.createLinearGradient(0, 0, c.width, c.height)
      g.addColorStop(0, '#2b2b38')
      g.addColorStop(1, '#16161d')
      ctx.fillStyle = g
      ctx.fillRect(0, 0, c.width, c.height)
      // Desenha a frase de exemplo no instante em que a 2ª palavra é falada. O tamanho é
      // ampliado porque a miniatura é bem menor que um vídeo de verdade.
      desenharLegenda(ctx, [EXEMPLO], { ...estilo, ativo: true, posicaoY: 0.5, palavrasPorFrase: 3, tamanho: estilo.tamanho * 2.6 }, 0.7, c.width, c.height)
    })
  }, [chave, fontesProntas])
  return (
    <button className={'estilo-pronto' + (ativo ? ' ativo' : '')} onClick={aoClicar} aria-pressed={ativo}>
      <canvas ref={ref} width={320} height={180} />
      <span>{nome}</span>
    </button>
  )
}

/** Texto do andamento. Na primeira vez a Luneta baixa o reconhecimento de voz (181 MB). */
function andamento(p: ProgressoLegendas, ouvindo: string): string {
  const pct = `${Math.round(p.fracao * 100)}%`
  return p.etapa === 'modelo' ? `Baixando o reconhecimento de voz (só na primeira vez)… ${pct}` : `${ouvindo}… ${pct}`
}

export default function PainelLegendas(p: Props): React.JSX.Element {
  const [fontesProntas, setFontesProntas] = useState(false)
  const [meus, setMeus] = useState<EstiloSalvo[]>(listarEstilos)
  const [nomeNovo, setNomeNovo] = useState<string | null>(null)
  useEffect(() => { carregarFontes().then(() => setFontesProntas(true)) }, [])
  const e = p.estilo
  const mudar = <K extends keyof EstiloLegenda>(k: K, v: EstiloLegenda[K]): void => p.setEstilo({ ...e, [k]: v })

  if (!p.temAudio) {
    return (
      <div className="legendas-vazio">
        <MicOff size={22} />
        <strong>Sem áudio nesta gravação</strong>
        <p>Para gerar legendas, escolha um microfone na tela inicial antes de gravar.</p>
      </div>
    )
  }

  if (!p.frases) {
    return (
      <div className="legendas-vazio">
        <Sparkles size={22} />
        <strong>Legendas automáticas em português</strong>
        <p>A Luneta transcreve a sua fala no próprio computador, palavra por palavra. O áudio não sai do seu computador.</p>
        {p.progresso === null ? (
          <button className="botao-brilho largo" onClick={() => p.gerar('pt')}>Gerar legendas</button>
        ) : (
          <>
            <div className="barra-progresso"><span style={{ width: `${Math.max(4, p.progresso.fracao * 100)}%` }} /></div>
            <span className="legendas-status"><Loader2 size={14} className="girando" /> {andamento(p.progresso, 'Ouvindo o áudio')}</span>
          </>
        )}
        {p.erro && <p className="aviso-erro inline">{p.erro}</p>}
      </div>
    )
  }

  // Qual estilo pronto corresponde ao atual (se nenhum, o usuário personalizou).
  const prontoAtual = ESTILOS_PRONTOS.find((x) => {
    const ref = aplicarEstiloPronto(x.id, e)
    return (Object.keys(ref) as (keyof EstiloLegenda)[]).every((k) => ref[k] === e[k])
  })?.id

  return (
    <>
      <section className="grupo">
        <Chave rotulo="Mostrar legendas no vídeo" ligado={e.ativo} aoMudar={(v) => mudar('ativo', v)} />
        <div className="linha-idioma">
          <Languages size={15} />
          <Segmentado opcoes={[['pt', 'Português'], ['en', p.pro ? 'Inglês' : '🔒 Inglês · Pro']]} valor={p.idioma} rotulo="Idioma da legenda"
            aoMudar={(v) => (v === 'en' && !p.pro ? p.abrirPro() : p.idiomasProntos[v] ? p.setIdioma(v) : p.gerar(v))} />
        </div>
        {p.pro && !p.idiomasProntos.en && <p className="grupo-dica">Clique em “Inglês” para traduzir a fala (feito no seu computador).</p>}
        {p.progresso !== null && (
          <span className="legendas-status"><Loader2 size={14} className="girando" /> {andamento(p.progresso, 'Processando o áudio')}</span>
        )}
        {p.erro && <p className="aviso-erro inline">{p.erro}</p>}
      </section>

      <section className="grupo">
        <h3>Estilos prontos</h3>
        <div className="estilos-prontos">
          {ESTILOS_PRONTOS.map((x) => (
            <Miniatura key={x.id} nome={x.nome} estilo={aplicarEstiloPronto(x.id, e)} ativo={prontoAtual === x.id}
              aoClicar={() => p.setEstilo(aplicarEstiloPronto(x.id, e))} fontesProntas={fontesProntas} />
          ))}
        </div>
      </section>

      <section className="grupo">
        <div className="grupo-titulo-linha">
          <h3>Meus estilos</h3>
          {nomeNovo === null && (
            <button className="botao-icone" onClick={() => setNomeNovo('')} title="Salvar o estilo atual" aria-label="Salvar o estilo atual">
              <Save size={14} />
            </button>
          )}
        </div>
        {nomeNovo !== null && (
          <form className="salvar-estilo" onSubmit={(ev) => {
            ev.preventDefault()
            if (nomeNovo.trim()) setMeus(salvarEstilo(nomeNovo.trim(), e))
            setNomeNovo(null)
          }}>
            <input autoFocus placeholder="Nome do estilo (ex.: Minha marca)" value={nomeNovo} onChange={(ev) => setNomeNovo(ev.target.value)} />
            <button className="botao-brilho" type="submit">Salvar</button>
          </form>
        )}
        {meus.length === 0 && nomeNovo === null ? (
          <p className="grupo-dica">Personalize a legenda e clique no disquete para guardar o seu estilo e usar em outros vídeos.</p>
        ) : (
          <div className="estilos-prontos">
            {meus.map((m) => (
              <div key={m.id} className="meu-estilo">
                <Miniatura nome={m.nome} estilo={{ ...m.estilo, ativo: e.ativo }} ativo={JSON.stringify({ ...m.estilo, ativo: e.ativo }) === JSON.stringify(e)}
                  aoClicar={() => p.setEstilo({ ...m.estilo, ativo: e.ativo })} fontesProntas={fontesProntas} />
                <button className="apagar-estilo" onClick={() => setMeus(apagarEstilo(m.id))} aria-label={`Apagar ${m.nome}`} title="Apagar"><X size={12} /></button>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="grupo">
        <h3>Extras automáticos</h3>
        <Chave rotulo="Emojis automáticos 💰✅🔥" ligado={e.emojis} aoMudar={(v) => mudar('emojis', v)} />
        <Chave rotulo="Colorir palavras-chave" ligado={e.palavrasChave} aoMudar={(v) => mudar('palavrasChave', v)} />
        {e.palavrasChave && (
          <>
            <p className="grupo-dica">Números, nomes próprios e palavras de impacto (grátis, segredo, resultado...).</p>
            <Cor rotulo="Cor das palavras-chave" valor={e.corChave} aoMudar={(v) => mudar('corChave', v)} />
          </>
        )}
      </section>

      <section className="grupo">
        <h3><Scissors size={13} /> Cortar silêncios e “ééé”</h3>
        <Chave rotulo="Cortar automaticamente" ligado={p.silencio.ativo} aoMudar={(v) => p.setSilencio({ ...p.silencio, ativo: v })} />
        {p.silencio.ativo && (
          <>
            <Deslizante rotulo="Pausa mínima" valor={`${p.silencio.minimo.toFixed(1)} s`} min={0.5} max={3} passo={0.1} atual={p.silencio.minimo}
              aoMudar={(v) => p.setSilencio({ ...p.silencio, minimo: v })} />
            <Chave rotulo="Cortar vícios (é, hã, hum)" ligado={p.silencio.vicios} aoMudar={(v) => p.setSilencio({ ...p.silencio, vicios: v })} />
            <p className="grupo-dica">
              {p.removidos.quantidade
                ? `${p.removidos.quantidade} trechos cortados, −${p.removidos.segundos.toFixed(1)} s. Pausas com cliques ficam (você está mostrando algo).`
                : 'Nenhuma pausa para cortar com essa configuração.'}
            </p>
          </>
        )}
      </section>

      <section className="grupo">
        <h3>Como aparece</h3>
        <Segmentado
          opcoes={[['frase', 'Frase'], ['palavra', 'Palavra a palavra'], ['revelar', 'Revelando']]}
          valor={e.modo} aoMudar={(v) => mudar('modo', v)} rotulo="Modo da legenda" />
        {e.modo !== 'palavra' && (
          <Deslizante rotulo="Palavras por frase" valor={String(e.palavrasPorFrase)} min={2} max={8} passo={1} atual={e.palavrasPorFrase}
            aoMudar={(v) => mudar('palavrasPorFrase', v)} />
        )}
        <Segmentado opcoes={[['nenhuma', 'Sem animação'], ['pop', 'Pop'], ['subir', 'Subir']]}
          valor={e.animacao} aoMudar={(v) => mudar('animacao', v)} rotulo="Animação" />
      </section>

      <section className="grupo">
        <h3>Fonte</h3>
        <div className="lista-fontes" role="radiogroup" aria-label="Fonte">
          {FONTES.map((f) => (
            <button key={f.id} role="radio" aria-checked={e.fonte === f.id} className={e.fonte === f.id ? 'ativo' : ''}
              style={{ fontFamily: `"${f.familia}"`, fontWeight: f.peso }} onClick={() => mudar('fonte', f.id)}>
              {f.nome}
            </button>
          ))}
        </div>
        <Deslizante rotulo="Tamanho" valor={`${e.tamanho.toFixed(1)}×`} min={0.5} max={2.2} passo={0.05} atual={e.tamanho} aoMudar={(v) => mudar('tamanho', v)} />
        <Deslizante rotulo="Posição na tela" valor={`${Math.round(e.posicaoY * 100)}%`} min={0.1} max={0.92} passo={0.01} atual={e.posicaoY} aoMudar={(v) => mudar('posicaoY', v)} />
        <Chave rotulo="LETRAS MAIÚSCULAS" ligado={e.maiusculas} aoMudar={(v) => mudar('maiusculas', v)} />
      </section>

      <section className="grupo">
        <h3>Cores</h3>
        <Cor rotulo="Texto" valor={e.corTexto} aoMudar={(v) => mudar('corTexto', v)} />
        <Chave rotulo="Destacar a palavra falada" ligado={e.destaque} aoMudar={(v) => mudar('destaque', v)} />
        {e.destaque && <Cor rotulo="Destaque" valor={e.corDestaque} aoMudar={(v) => mudar('corDestaque', v)} />}
      </section>

      <section className="grupo">
        <h3>Contorno e efeitos</h3>
        <Chave rotulo="Contorno" ligado={e.contorno} aoMudar={(v) => mudar('contorno', v)} />
        {e.contorno && (
          <>
            <Cor rotulo="Cor do contorno" valor={e.corContorno} aoMudar={(v) => mudar('corContorno', v)} />
            <Deslizante rotulo="Espessura" valor={`${e.espessura.toFixed(1)}×`} min={0.4} max={2.5} passo={0.1} atual={e.espessura} aoMudar={(v) => mudar('espessura', v)} />
          </>
        )}
        <Chave rotulo="Sombra" ligado={e.sombra} aoMudar={(v) => mudar('sombra', v)} />
        <Chave rotulo="Brilho neon" ligado={e.brilho} aoMudar={(v) => mudar('brilho', v)} />
      </section>

      <section className="grupo">
        <h3>Fundo</h3>
        <Segmentado opcoes={[['nenhum', 'Nenhum'], ['caixa', 'Caixa'], ['pilula', 'Na palavra']]}
          valor={e.fundo} aoMudar={(v) => mudar('fundo', v)} rotulo="Fundo da legenda" />
        {e.fundo !== 'nenhum' && (
          <>
            <Cor rotulo="Cor do fundo" valor={e.corFundo} aoMudar={(v) => mudar('corFundo', v)} />
            <Deslizante rotulo="Opacidade" valor={`${Math.round(e.opacidadeFundo * 100)}%`} min={0.1} max={1} passo={0.05} atual={e.opacidadeFundo}
              aoMudar={(v) => mudar('opacidadeFundo', v)} />
          </>
        )}
      </section>

      <section className="grupo">
        <div className="grupo-titulo-linha">
          <h3>Texto ({p.frases.length} frases)</h3>
          <button className="botao-icone" onClick={() => p.gerar(p.idioma)} title="Gerar de novo" aria-label="Gerar legendas de novo" disabled={p.progresso !== null}>
            {p.progresso !== null ? <Loader2 size={14} className="girando" /> : <RefreshCw size={14} />}
          </button>
        </div>
        <p className="grupo-dica">Clique no tempo para ir até a frase. Corrija o texto à vontade.</p>
        <ol className="lista-frases">
          {p.frases.map((f, i) => {
            const atual = p.agora >= f.inicio && p.agora <= f.fim + 0.2
            const texto = f.palavras.map((w) => w.texto).join(' ')
            return (
              <li key={`${f.inicio}-${texto}`} className={atual ? 'atual' : ''}>
                <button className="tempo-frase" onClick={() => p.irPara(f.inicio)}>{tempo(f.inicio)}</button>
                <input
                  defaultValue={texto}
                  aria-label={`Frase ${i + 1}`}
                  onBlur={(ev) => {
                    const novo = ev.target.value.trim()
                    if (novo && novo !== texto) p.editar(f, novo)
                  }}
                  onKeyDown={(ev) => { if (ev.key === 'Enter') (ev.target as HTMLInputElement).blur() }}
                />
              </li>
            )
          })}
        </ol>
      </section>
    </>
  )
}

function Chave({ rotulo, ligado, aoMudar }: { rotulo: string; ligado: boolean; aoMudar: (v: boolean) => void }): React.JSX.Element {
  return (
    <label className="chave">
      <span>{rotulo}</span>
      <input type="checkbox" role="switch" checked={ligado} onChange={(ev) => aoMudar(ev.target.checked)} />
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

function Cor({ rotulo, valor, aoMudar }: { rotulo: string; valor: string; aoMudar: (v: string) => void }): React.JSX.Element {
  return (
    <div className="seletor-cor">
      <span>{rotulo}</span>
      <div className="cores">
        {CORES.map((c) => (
          <button key={c} className={'cor' + (valor.toLowerCase() === c ? ' ativa' : '')} style={{ background: c }}
            onClick={() => aoMudar(c)} aria-label={`Cor ${c}`} />
        ))}
        <label className="cor personalizada" title="Escolher outra cor" style={{ background: CORES.includes(valor.toLowerCase()) ? undefined : valor }}>
          <input type="color" value={valor} onChange={(ev) => aoMudar(ev.target.value)} aria-label={`${rotulo}: outra cor`} />
        </label>
      </div>
    </div>
  )
}
