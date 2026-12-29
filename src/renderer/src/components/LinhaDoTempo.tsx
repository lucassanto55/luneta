import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Captions, Columns2, Crosshair, EyeOff, FastForward, Flag, Maximize2, Minus, MonitorOff, MousePointerClick, PictureInPicture2, Plus, Rows2, Scissors, Search, Type, Zap, ZoomIn } from './Icones'
import type { Corte, Trecho } from '../../../shared/tipos'
import type { TextoTela } from '../lib/textos'
import type { Frase } from '../lib/legendas'
import type { Acelerado } from '../lib/cortes'
import type { TrechoZoom } from '../lib/compositor'
import { MODOS_OCULTAR, type AreaOculta } from '../lib/ocultar'
import { LAYOUTS, type TipoLayout, type TrechoLayout } from '../lib/layouts'

/** Bloco selecionado na linha do tempo (as ações dele aparecem acima, no transporte). */
export type Selecao = { tipo: 'zoom' | 'acelerado' | 'cortado' | 'oculta' | 'layout'; id: string }

/** Trecho do meio do vídeo que a pessoa mandou cortar. */
export interface Cortado extends Trecho { id: string }

interface Props {
  /** Pasta da gravação (as miniaturas da fita vêm de lá). */
  pasta: string
  dur: number
  agora: number
  /** Recebe o tempo a cada quadro enquanto toca (a agulha anda sem redesenhar a linha inteira). */
  assinarTempo?: (f: (t: number) => void) => () => void
  corte: Corte
  aoMudarCorte: (c: Corte) => void
  aoPular: (t: number) => void
  zooms: TrechoZoom[]
  /** Aproximação geral (para os zooms que não têm a sua). */
  zoomPadrao: number
  cliques: number[]
  /** Marcadores postos durante a gravação (s): bandeirinhas na régua; clicar pula para o momento. */
  marcadores?: number[]
  aoMudarZooms: (fn: (l: TrechoZoom[]) => TrechoZoom[]) => void
  aoAdicionarZoom: (t: number) => void
  /** Trechos da faixa "Layouts" (null: a gravação não tem câmera, a faixa nem aparece). */
  layouts: TrechoLayout[] | null
  aoMudarLayouts: (fn: (l: TrechoLayout[]) => TrechoLayout[]) => void
  aoAdicionarLayout: (t: number) => void
  /** No vertical a tela dividida fica uma em cima da outra (o ícone acompanha). */
  vertical: boolean
  frases: Frase[] | null
  removidos: Trecho[]
  textos: TextoTela[]
  acelerados: Acelerado[]
  aoMudarAcelerados: (fn: (l: Acelerado[]) => Acelerado[]) => void
  cortados: Cortado[]
  aoMudarCortados: (fn: (l: Cortado[]) => Cortado[]) => void
  areas: AreaOculta[]
  aoMudarAreas: (fn: (l: AreaOculta[]) => AreaOculta[]) => void
  selecionado: Selecao | null
  aoSelecionar: (s: Selecao | null) => void
}

const QUADROS = 14

/** Ícone de cada layout na faixa "Layouts". */
const ICONE_LAYOUT: Record<TipoLayout, typeof Maximize2> = { canto: PictureInPicture2, dividida: Columns2, cheia: Maximize2, escondida: MonitorOff }
const ESCALA_MAX = 24

/**
 * Miniaturas do vídeo ao longo do tempo (a "fita" da faixa de vídeo). Quem faz é o processo
 * principal, com o ffmpeg (ver main/fita.ts): aqui não se abre outra cópia do vídeo, que disputava
 * a placa de vídeo com o play logo depois de gravar.
 */
function useFita(pasta: string, dur: number): string[] {
  const [fita, setFita] = useState<string[]>([])
  useEffect(() => {
    let vivo = true
    window.api.fitaDaGravacao(pasta, QUADROS, dur).then((f) => { if (vivo) setFita(f) }).catch(() => {})
    return () => { vivo = false }
  }, [pasta, dur])
  return fita
}

/** Intervalo entre as marcas da régua: o menor que deixa ~70 px entre os rótulos. */
function passoDaRegua(dur: number, larguraPx: number): number {
  const pxPorSeg = larguraPx / Math.max(dur, 0.1)
  return [0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600].find((p) => p * pxPorSeg >= 70) ?? 600
}

function rotulo(s: number, passo: number): string {
  const seg = s % 60
  return `${Math.floor(s / 60)}:${passo < 1 ? seg.toFixed(1).padStart(4, '0') : String(Math.round(seg)).padStart(2, '0')}`
}

/** Distribui os blocos que se sobrepõem em camadas, como as trilhas de um editor de vídeo. */
function emCamadas<T extends Trecho>(itens: T[]): T[][] {
  const camadas: T[][] = []
  for (const it of [...itens].sort((a, b) => a.inicio - b.inicio)) {
    const livre = camadas.find((c) => c[c.length - 1].fim <= it.inicio + 1e-3)
    if (livre) livre.push(it)
    else camadas.push([it])
  }
  return camadas
}

export default function LinhaDoTempo({
  pasta, dur, agora, assinarTempo, corte, aoMudarCorte, aoPular, zooms, zoomPadrao, cliques, marcadores = [], aoMudarZooms, aoAdicionarZoom, layouts, aoMudarLayouts, aoAdicionarLayout, vertical, frases, removidos, textos,
  acelerados, aoMudarAcelerados, cortados, aoMudarCortados, areas, aoMudarAreas, selecionado, aoSelecionar
}: Props): React.JSX.Element {
  const fita = useFita(pasta, dur)
  const area = useRef<HTMLDivElement>(null)
  const rolagem = useRef<HTMLDivElement>(null)
  const ultimoToque = useRef(0)
  const ultimoToqueLayout = useRef(0)
  const arrastando = useRef(false)
  const agulha = useRef<HTMLSpanElement>(null)
  useEffect(() => assinarTempo?.((t) => { if (agulha.current) agulha.current.style.left = `${(t / dur) * 100}%` }), [assinarTempo, dur])
  const ancora = useRef<{ t: number; x: number } | null>(null)
  const [escala, setEscala] = useState(1)
  const [largura, setLargura] = useState(800)
  const pct = (t: number): string => `${(t / dur) * 100}%`

  const camadasOcultar = useMemo(() => emCamadas(areas), [areas])
  const numeroArea = useMemo(() => new Map(areas.map((a, i) => [a.id, i + 1])), [areas])

  const tempoNoPonto = (clientX: number): number => {
    const r = area.current!.getBoundingClientRect()
    return Math.min(Math.max(((clientX - r.left) / r.width) * dur, 0), dur)
  }

  // Largura real da faixa (muda com a janela e com o zoom): a régua escolhe as marcas por ela.
  useLayoutEffect(() => {
    const el = area.current
    if (!el) return
    const obs = new ResizeObserver(() => setLargura(el.clientWidth))
    obs.observe(el)
    return () => obs.disconnect()
  }, [])

  /** Muda o zoom da linha do tempo mantendo parado o instante sob o mouse (ou a agulha). */
  function mudarEscala(nova: number, clientX?: number): void {
    const r = rolagem.current
    if (!r) return
    const n = Math.min(ESCALA_MAX, Math.max(1, nova))
    const caixa = r.getBoundingClientRect()
    const t = clientX !== undefined ? tempoNoPonto(clientX) : agora
    let x = clientX !== undefined ? clientX - caixa.left : (agora / dur) * r.scrollWidth - r.scrollLeft
    if (x < 0 || x > r.clientWidth) x = r.clientWidth / 2
    ancora.current = { t, x }
    setEscala(n)
  }
  useLayoutEffect(() => {
    const r = rolagem.current, a = ancora.current
    if (!r || !a) return
    ancora.current = null
    r.scrollLeft = (a.t / dur) * r.scrollWidth - a.x
  }, [escala, dur])

  // Ctrl + roda do mouse = zoom (precisa de ouvinte não passivo para impedir o zoom da página).
  useEffect(() => {
    const r = rolagem.current
    if (!r) return
    const roda = (e: WheelEvent): void => {
      if (!e.ctrlKey) return
      e.preventDefault()
      mudarEscala(escala * (e.deltaY < 0 ? 1.25 : 0.8), e.clientX)
    }
    r.addEventListener('wheel', roda, { passive: false })
    return () => r.removeEventListener('wheel', roda)
  })

  // Com zoom, a agulha não sai da vista enquanto o vídeo toca (mas não briga com quem está arrastando).
  useEffect(() => {
    const r = rolagem.current
    if (!r || escala === 1 || arrastando.current) return
    const x = (agora / dur) * r.scrollWidth
    if (x < r.scrollLeft + 8 || x > r.scrollLeft + r.clientWidth - 24) r.scrollLeft = x - r.clientWidth * 0.2
  }, [agora, dur, escala])

  function arrastar(e: React.PointerEvent, aoMover: (t: number) => void): void {
    e.stopPropagation()
    const alvo = e.currentTarget as HTMLElement
    alvo.setPointerCapture(e.pointerId)
    arrastando.current = true
    aoMover(tempoNoPonto(e.clientX))
    const mover = (ev: PointerEvent): void => aoMover(tempoNoPonto(ev.clientX))
    const soltar = (): void => {
      arrastando.current = false
      alvo.removeEventListener('pointermove', mover)
      alvo.removeEventListener('pointerup', soltar)
      alvo.removeEventListener('pointercancel', soltar)
    }
    alvo.addEventListener('pointermove', mover)
    alvo.addEventListener('pointerup', soltar)
    // O Windows pode cancelar o gesto (Alt+Tab, aviso do sistema): sem isto o bloco grudava no mouse.
    alvo.addEventListener('pointercancel', soltar)
  }

  /**
   * Arrastar um bloco (zoom, acelerado, corte ou área oculta): pelo meio move, pelas pontas muda o
   * início ou o fim. Puxando uma ponta, a agulha vai junto: a prévia mostra o quadro exato do corte.
   */
  function editarTrecho(e: React.PointerEvent, item: Trecho & { id: string }, tipo: Selecao['tipo'], modo: 'mover' | 'inicio' | 'fim'): void {
    e.stopPropagation()
    aoSelecionar({ tipo, id: item.id })
    const t0 = tempoNoPonto(e.clientX)
    const alvo = e.currentTarget as HTMLElement
    alvo.setPointerCapture(e.pointerId)
    arrastando.current = true
    const mover = (ev: PointerEvent): void => {
      const d = tempoNoPonto(ev.clientX) - t0
      const largura = item.fim - item.inicio
      const novo = modo === 'mover'
        ? { inicio: Math.min(Math.max(0, item.inicio + d), dur - largura), fim: 0 }
        : modo === 'inicio'
          ? { inicio: Math.min(Math.max(0, item.inicio + d), item.fim - 0.2), fim: item.fim }
          : { inicio: item.inicio, fim: Math.max(Math.min(dur, item.fim + d), item.inicio + 0.2) }
      if (modo === 'mover') novo.fim = novo.inicio + largura
      else aoPular(modo === 'inicio' ? novo.inicio : novo.fim)
      const aplicar = <T extends { id: string }>(l: T[]): T[] => l.map((x) => (x.id === item.id ? { ...x, ...novo } : x))
      if (tipo === 'zoom') aoMudarZooms(aplicar)
      else if (tipo === 'layout') aoMudarLayouts(aplicar)
      else if (tipo === 'acelerado') aoMudarAcelerados(aplicar)
      else if (tipo === 'cortado') aoMudarCortados(aplicar)
      else aoMudarAreas(aplicar)
    }
    const soltar = (): void => {
      arrastando.current = false
      alvo.removeEventListener('pointermove', mover)
      alvo.removeEventListener('pointerup', soltar)
      alvo.removeEventListener('pointercancel', soltar)
    }
    alvo.addEventListener('pointermove', mover)
    alvo.addEventListener('pointerup', soltar)
    // O Windows pode cancelar o gesto (Alt+Tab, aviso do sistema): sem isto o bloco grudava no mouse.
    alvo.addEventListener('pointercancel', soltar)
  }

  /** Pontas de um bloco arrastável. */
  const alcas = (item: Trecho & { id: string }, tipo: Selecao['tipo']): React.JSX.Element[] => [
    <span key="i" className="borda-bloco borda-inicio" onPointerDown={(e) => editarTrecho(e, item, tipo, 'inicio')} aria-hidden />,
    <span key="f" className="borda-bloco borda-fim" onPointerDown={(e) => editarTrecho(e, item, tipo, 'fim')} aria-hidden />
  ]

  const moverAlca = (qual: keyof Corte) => (t: number): void => {
    const novo = qual === 'inicio' ? { ...corte, inicio: Math.min(t, corte.fim - 0.5) } : { ...corte, fim: Math.max(t, corte.inicio + 0.5) }
    aoMudarCorte(novo)
    aoPular(novo[qual])
  }

  const passo = passoDaRegua(dur, largura)
  const marcas = Array.from({ length: Math.floor(dur / passo) + 1 }, (_, i) => i * passo)
  const sel = (tipo: Selecao['tipo'], id: string): boolean => selecionado?.tipo === tipo && selecionado.id === id

  // Nome de cada faixa, na coluna da esquerda (mesma ordem e altura das faixas da direita).
  const nomes: { chave: string; nome: string; classe: string }[] = [
    { chave: 'video', nome: 'Vídeo', classe: 'alt-video' },
    { chave: 'zoom', nome: 'Zoom', classe: 'alt-zoom' },
    ...(layouts ? [{ chave: 'layouts', nome: 'Layouts', classe: 'alt-26' }] : []),
    ...camadasOcultar.map((_, k) => ({ chave: 'o' + k, nome: k === 0 ? 'Ocultar' : '', classe: 'alt-26' })),
    ...(cortados.length ? [{ chave: 'cortes', nome: 'Cortes', classe: 'alt-26' }] : []),
    ...(acelerados.length ? [{ chave: 'vel', nome: 'Velocidade', classe: 'alt-26' }] : []),
    ...(frases?.length ? [{ chave: 'leg', nome: 'Legendas', classe: 'alt-24' }] : []),
    ...(textos.length ? [{ chave: 'txt', nome: 'Textos', classe: 'alt-24' }] : [])
  ]

  return (
    <div className="quadro-tempo">
      <div className="nomes-faixas">
        <div className="zoom-tempo">
          <button className="botao-icone" onClick={() => mudarEscala(escala / 1.5)} disabled={escala <= 1} title="Afastar a linha do tempo (Ctrl + roda do mouse)" aria-label="Afastar a linha do tempo"><Minus size={12} /></button>
          <span>{escala < 10 ? escala.toFixed(1).replace('.0', '') : Math.round(escala)}×</span>
          <button className="botao-icone" onClick={() => mudarEscala(escala * 1.5)} disabled={escala >= ESCALA_MAX} title="Aproximar a linha do tempo (Ctrl + roda do mouse)" aria-label="Aproximar a linha do tempo"><Plus size={12} /></button>
        </div>
        {nomes.map((n) => <div key={n.chave} className={'nome-faixa ' + n.classe} aria-hidden>{n.nome}</div>)}
      </div>

      <div className="rolagem-tempo" ref={rolagem} style={{ overflowX: escala > 1 ? 'auto' : 'hidden' }}>
        <div className="linha-tempo" ref={area} style={{ width: `${escala * 100}%` }} onPointerDown={(e) => arrastar(e, aoPular)}>
          <div className="regua" aria-hidden>
            {marcas.map((s) => (
              <span key={s} style={{ left: pct(s) }}>{rotulo(s, passo)}</span>
            ))}
          </div>
          {marcadores.map((t, i) => (
            <button key={i} className="marcador-tempo" style={{ left: pct(t) }} title={`Marcador ${i + 1}: pular para este momento`}
              aria-label={`Pular para o marcador ${i + 1}`} onPointerDown={(e) => { e.stopPropagation(); aoPular(t) }}>
              <Flag size={10} fill="currentColor" />
            </button>
          ))}

          <div className="faixa faixa-video">
            <div className="fita">
              {fita.map((src, i) => <img key={i} src={src} alt="" draggable={false} />)}
            </div>
            <span className="fora-do-corte" style={{ left: 0, width: pct(corte.inicio) }} />
            <span className="fora-do-corte" style={{ left: pct(corte.fim), right: 0 }} />
            {cortados.map((r) => (
              <span key={r.id} className="removido cortado" style={{ left: pct(r.inicio), width: pct(r.fim - r.inicio) }} />
            ))}
            {removidos.map((r, i) => (
              <span key={i} className="removido" style={{ left: pct(r.inicio), width: pct(r.fim - r.inicio) }} title="Silêncio cortado" />
            ))}
            <span className="moldura-corte" style={{ left: pct(corte.inicio), width: pct(corte.fim - corte.inicio) }} />
            {(['inicio', 'fim'] as const).map((qual) => (
              <span
                key={qual}
                className={'alca alca-' + qual}
                style={{ left: pct(corte[qual]) }}
                onPointerDown={(e) => arrastar(e, moverAlca(qual))}
                role="slider"
                tabIndex={0}
                aria-label={qual === 'inicio' ? 'Início do corte' : 'Fim do corte'}
                aria-valuemin={0}
                aria-valuemax={dur}
                aria-valuenow={corte[qual]}
                onKeyDown={(e) => {
                  const p = e.key === 'ArrowLeft' ? -0.1 : e.key === 'ArrowRight' ? 0.1 : 0
                  if (p) { e.preventDefault(); moverAlca(qual)(corte[qual] + p) }
                }}
              />
            ))}
          </div>

          <div className="faixa faixa-zoom" title="Dois cliques num espaço vazio adicionam um zoom"
            onPointerDown={(e) => {
              // Dois cliques no vazio = novo zoom. (A linha do tempo captura o ponteiro para a agulha,
              // então o dblclick do navegador não chega aqui; contamos os cliques na mão.)
              if (e.target !== e.currentTarget) return
              const agoraMs = e.timeStamp
              if (agoraMs - ultimoToque.current < 350) { e.stopPropagation(); aoAdicionarZoom(tempoNoPonto(e.clientX)) }
              ultimoToque.current = agoraMs
            }}>
            {zooms.length === 0 && <span className="faixa-vazia">Sem zoom · dois cliques aqui para adicionar</span>}
            {zooms.map((z) => {
              const nCliques = cliques.filter((c) => c >= z.inicio && c <= z.fim).length
              return (
                <span key={z.id} className={'bloco-zoom' + (z.tipo === 'lupa' ? ' bloco-lupa' : '') + (sel('zoom', z.id) ? ' selecionado' : '')}
                  style={{ left: pct(z.inicio), width: pct(Math.min(z.fim, dur) - z.inicio) }}
                  onPointerDown={(e) => editarTrecho(e, z, 'zoom', 'mover')}
                  title={`${z.tipo === 'lupa' ? 'Lupa' : z.instantaneo ? 'Zoom instantâneo' : 'Zoom'} ${(z.zoom ?? zoomPadrao).toFixed(1)}× · ${z.foco ? 'ponto fixo' : 'segue o cursor'}. Arraste para mover.`}>
                  {alcas(z, 'zoom')}
                  {z.tipo === 'lupa' ? <Search size={12} /> : z.foco ? <Crosshair size={12} /> : <ZoomIn size={12} />}
                  {z.instantaneo && z.tipo !== 'lupa' && <Zap size={11} aria-label="instantâneo" />}
                  <span className="bloco-texto">{(z.zoom ?? zoomPadrao).toFixed(1)}×</span>
                  {nCliques > 1 && <span className="bloco-cliques"><MousePointerClick size={11} />{nCliques}</span>}
                </span>
              )
            })}
          </div>

          {layouts && (
            <div className="faixa faixa-layouts" title="Dois cliques num espaço vazio trocam o layout da câmera naquele trecho"
              onPointerDown={(e) => {
                // Como na faixa de zoom: dois cliques no vazio criam um trecho.
                if (e.target !== e.currentTarget) return
                const agoraMs = e.timeStamp
                if (agoraMs - ultimoToqueLayout.current < 350) { e.stopPropagation(); aoAdicionarLayout(tempoNoPonto(e.clientX)) }
                ultimoToqueLayout.current = agoraMs
              }}>
              {layouts.length === 0 && <span className="faixa-vazia">Dois cliques aqui para trocar o layout da câmera num trecho</span>}
              {layouts.map((l) => {
                const nome = LAYOUTS.find((x) => x.id === l.tipo)?.nome ?? ''
                const Icone = l.tipo === 'dividida' && vertical ? Rows2 : ICONE_LAYOUT[l.tipo]
                return (
                  <span key={l.id} className={'bloco-layout' + (sel('layout', l.id) ? ' selecionado' : '') + (l.desativado ? ' desativado' : '')}
                    style={{ left: pct(l.inicio), width: pct(Math.max(0.05, Math.min(l.fim, dur) - l.inicio)) }}
                    onPointerDown={(e) => editarTrecho(e, l, 'layout', 'mover')}
                    title={`Layout: ${nome.toLowerCase()}${l.desativado ? ' (desativado)' : ''}. Arraste para mover, puxe as pontas para mudar quando começa e termina.`}>
                    {alcas(l, 'layout')}
                    <Icone size={12} /> <span className="bloco-texto">{nome}</span>
                  </span>
                )
              })}
            </div>
          )}

          {camadasOcultar.map((camada, k) => (
            <div key={'o' + k} className="faixa faixa-ocultar">
              {camada.map((a) => {
                const modo = MODOS_OCULTAR.find((m) => m.id === a.modo)?.nome ?? ''
                const n = numeroArea.get(a.id)
                return (
                  <span key={a.id} className={'bloco-oculta' + (sel('oculta', a.id) ? ' selecionado' : '')}
                    style={{ left: pct(a.inicio), width: pct(Math.max(0.05, Math.min(a.fim, dur) - a.inicio)) }}
                    onPointerDown={(e) => editarTrecho(e, a, 'oculta', 'mover')}
                    title={`Área ${n} (${modo.toLowerCase()}): arraste para mover, puxe as pontas para mudar quando aparece.`}>
                    {alcas(a, 'oculta')}
                    <EyeOff size={11} /> <span className="bloco-texto">Área {n} · {modo}</span>
                  </span>
                )
              })}
            </div>
          ))}

          {cortados.length > 0 && (
            <div className="faixa faixa-cortes">
              {cortados.map((c) => (
                <span key={c.id} className={'bloco-corte' + (sel('cortado', c.id) ? ' selecionado' : '')}
                  style={{ left: pct(c.inicio), width: pct(c.fim - c.inicio) }}
                  onPointerDown={(e) => editarTrecho(e, c, 'cortado', 'mover')}
                  title={`Trecho cortado (−${(c.fim - c.inicio).toFixed(1)} s): arraste para mover, puxe as pontas para ajustar.`}>
                  {alcas(c, 'cortado')}
                  <Scissors size={11} /> <span className="bloco-texto">−{(c.fim - c.inicio).toFixed(1)} s</span>
                </span>
              ))}
            </div>
          )}

          {acelerados.length > 0 && (
            <div className="faixa faixa-velocidade">
              {acelerados.map((a) => (
                <span key={a.id} className={'bloco-velocidade' + (sel('acelerado', a.id) ? ' selecionado' : '')}
                  style={{ left: pct(a.inicio), width: pct(a.fim - a.inicio) }}
                  onPointerDown={(e) => editarTrecho(e, a, 'acelerado', 'mover')} title={`Trecho acelerado ${a.velocidade}×. Arraste para mover.`}>
                  {alcas(a, 'acelerado')}
                  <FastForward size={11} fill="currentColor" /> {a.velocidade}×
                </span>
              ))}
            </div>
          )}

          {frases && frases.length > 0 && (
            <div className="faixa faixa-legendas">
              {frases.map((f, i) => (
                <span key={i} className="bloco-legenda" style={{ left: pct(f.inicio), width: pct(Math.max(0.05, f.fim - f.inicio)) }}
                  title={f.palavras.map((p) => p.texto).join(' ')}>
                  {i === 0 && <Captions size={11} />}
                  {f.palavras.map((p) => p.texto).join(' ')}
                </span>
              ))}
            </div>
          )}

          {textos.length > 0 && (
            <div className="faixa faixa-textos">
              {textos.map((tx) => (
                <span key={tx.id} className="bloco-texto-tela" style={{ left: pct(tx.inicio), width: pct(Math.max(0.1, tx.fim - tx.inicio)) }} title={tx.texto}>
                  <Type size={11} /> {tx.texto}
                </span>
              ))}
            </div>
          )}

          <span ref={agulha} className="cabeca" style={{ left: pct(agora) }} aria-hidden />
        </div>
      </div>
    </div>
  )
}
