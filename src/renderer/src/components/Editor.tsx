import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft, ArrowLeftToLine, ArrowRightToLine, Crosshair, Download, EyeOff, FastForward, FolderOpen, Keyboard, Lock, Mic, MousePointer2, Pause, Play, RectangleHorizontal, RectangleVertical, Scissors, ShieldCheck,
  Redo2, Search, Square, Trash2, Undo2, Volume2, VolumeX, X, Zap, ZoomIn, PictureInPicture2
} from './Icones'
import { tempoNaCamera, type Corte, type EstadoLicenca, type Idioma, type ModoVoz, type Palavra, type ProgressoLegendas, type Projeto } from '../../../shared/tipos'
import {
  AJUSTES_PADRAO, TAMANHO_FORMATO, calcularTrilhas, desenharQuadro, geometria, type TrechoZoom, type Ajustes, type Formato, type Sobreposicoes
} from '../lib/compositor'
import { ESTILO_LEGENDA_PADRAO, editarFrase, frasesDoEstilo, gerarSrt, type EstiloLegenda, type Frase } from '../lib/legendas'
import {
  SILENCIO_PADRAO, VELOCIDADES, detectarSilencios, duracaoRemovida, duracaoSaida, montarPedacos, pedacoEm, tempoSaida, trechosDeDigitacao,
  type Acelerado, type OpcoesSilencio
} from '../lib/cortes'
import type { TextoTela } from '../lib/textos'
import { desenharAreaSegura } from '../lib/areaSegura'
import { envelopeDaVoz, normalizarCamera, retanguloCamera } from '../lib/camera'
import { LAYOUTS, cameraAparece, layoutNoInstante, type TipoLayout, type TrechoLayout } from '../lib/layouts'
import { MODOS_OCULTAR, areaNaSaida, cantos, desenharGuiasOcultar, novaArea, type AreaOculta, type Geometria } from '../lib/ocultar'
import { TECLAS_PADRAO, alturaTeclas, atalhoEm, prepararAtalhos } from '../lib/teclas'
import PainelCamera from './PainelCamera'
import { carregarFontes } from '../lib/fontes'
import PainelLegendas from './PainelLegendas'
import PainelLink from './PainelLink'
import JanelaPronta from './JanelaPronta'
import { BotaoPro } from './PainelLicenca'
import { carregarMarca } from '../lib/marcaDagua'
import PainelOcultar from './PainelOcultar'
import PainelMusica from './PainelMusica'
import PainelMarca from './PainelMarca'
import { carregarLogo, lerMarca, salvarMarca, temConteudo, type MarcaPropria } from '../lib/marcaPropria'
import PainelTextos from './PainelTextos'
import { PainelFundosPro } from './PainelFundosPro'
import BarraTitulo from './BarraTitulo'
import Ceu from './Ceu'
import Inspetor, { type Aba } from './Inspetor'
import LinhaDoTempo, { type Cortado, type Selecao } from './LinhaDoTempo'

interface Props {
  pasta: string
  aoVoltar: () => void
  licenca: EstadoLicenca | null
  abrirPro: () => void
  /** Pasta da gravação que acabou de terminar: abre a janela "Gravação pronta" por cima do editor. */
  recemGravado?: { pasta: string } | null
}

// Lado menor de cada resolução; o formato decide se é largura ou altura.
const RESOLUCOES = { '1080p': 1080, '1440p': 1440, '4K': 2160 } as const
type Resolucao = keyof typeof RESOLUCOES

// GIF: tamanho e quadros por segundo de cada qualidade (GIF pesa muito; menos é mais).
const QUALIDADES_GIF = {
  leve: { nome: 'Leve', lado: 360, fps: 12 },
  equilibrado: { nome: 'Equilibrado', lado: 480, fps: 15 },
  nitido: { nome: 'Nítido', lado: 720, fps: 20 }
} as const
type QualidadeGif = keyof typeof QUALIDADES_GIF

/** Largura × altura com o lado menor = `lado`, múltiplos de 4 (exigência da conversão NV12 e do H.264). */
function dimensoes(formato: Formato, lado: number): [number, number] {
  const [rw, rh] = TAMANHO_FORMATO[formato]
  const fator = lado / Math.min(rw, rh)
  return [Math.round((rw * fator) / 4) * 4, Math.round((rh * fator) / 4) * 4]
}

const FORMATOS: { id: Formato; nome: string; uso: string; Icone: typeof RectangleHorizontal }[] = [
  { id: '16:9', nome: '16:9', uso: 'YouTube e cursos', Icone: RectangleHorizontal },
  { id: '1:1', nome: '1:1', uso: 'Feed', Icone: Square },
  { id: '9:16', nome: '9:16', uso: 'Reels, TikTok e Shorts', Icone: RectangleVertical }
]

// Níveis de aproximação de um zoom (null = a "Aproximação" geral da aba Zoom).
const NIVEIS_ZOOM = [null, 1.5, 2, 2.5, 3] as const

/** Mira do ponto fixo de um zoom (só na prévia): onde a câmera vai apontar. */
function desenharMira(ctx: CanvasRenderingContext2D, g: Geometria, px: number, py: number): void {
  const x = g.x0 + (px - g.cam.x) * g.k, y = g.y0 + (py - g.cam.y) * g.k
  const r = 14 * devicePixelRatio
  ctx.save()
  ctx.strokeStyle = '#8be8ff'
  ctx.lineWidth = 2 * devicePixelRatio
  ctx.shadowColor = 'rgba(0,0,0,0.6)'
  ctx.shadowBlur = 6
  ctx.beginPath()
  ctx.arc(x, y, r, 0, Math.PI * 2)
  ctx.moveTo(x - r * 1.6, y); ctx.lineTo(x - r * 0.5, y)
  ctx.moveTo(x + r * 0.5, y); ctx.lineTo(x + r * 1.6, y)
  ctx.moveTo(x, y - r * 1.6); ctx.lineTo(x, y - r * 0.5)
  ctx.moveTo(x, y + r * 0.5); ctx.lineTo(x, y + r * 1.6)
  ctx.stroke()
  ctx.restore()
}

function tempo(seg: number): string {
  const m = Math.floor(seg / 60), s = Math.floor(seg % 60), d = Math.floor((seg % 1) * 10)
  return `${m}:${String(s).padStart(2, '0')}.${d}`
}

/** Controle de volume compacto do rodapé (0 a 150%); clicar no ícone deixa mudo. */
function Volume({ rotulo, Icone, valor, aoMudar }: {
  rotulo: string; Icone: typeof Mic; valor: number; aoMudar: (v: number) => void
}): React.JSX.Element {
  return (
    <span className={'volume' + (valor === 0 ? ' mudo' : '')} title={`${rotulo}: ${Math.round(valor * 100)}%`}>
      <button className="botao-icone" onClick={() => aoMudar(valor === 0 ? 1 : 0)} aria-label={valor === 0 ? `Ligar ${rotulo}` : `Silenciar ${rotulo}`}>
        {valor === 0 ? <VolumeX size={14} /> : <Icone size={14} />}
      </button>
      <input type="range" min={0} max={1.5} step={0.05} value={valor} aria-label={`Volume: ${rotulo}`}
        style={{ '--pct': `${(valor / 1.5) * 100}%` } as React.CSSProperties} onChange={(e) => aoMudar(+e.target.value)} />
    </span>
  )
}

/**
 * Microfone, som do sistema e câmera são arquivos à parte que acompanham o vídeo tocando.
 * Desvios pequenos são corrigidos acelerando ou freando de leve (até 5%, imperceptível); só um
 * desvio grande vira um pulo, e nunca enquanto um pulo anterior ainda carrega. Até 18/10 qualquer
 * desvio de 0,12–0,15 s virava pulo, e o próprio pulo atrasava o arquivo de novo: 46 pulos no áudio
 * e 16 na câmera em 7 s de vídeo (a câmera piscava e a voz falhava; ficava pior ao trocar a borda).
 */
const ultimoPulo = new WeakMap<HTMLMediaElement, number>()
// Quanto o último pulo de cada arquivo demorou (s). A câmera leva 0,3–1 s para pular (ela decodifica
// desde o último quadro-chave); pulando para o ponto de agora, ela chegava atrasada de novo e
// pulava outra vez, sem parar (24/10, gravação do celular com pausas: câmera piscando).
// A demora é medida no próprio fim do pulo ('seeked'): medida na chamada seguinte, uma pausa no meio
// entrava na conta e o pulo seguinte mirava 1 s à frente (achado do Codex, 24/10).
const demoraPulo = new WeakMap<HTMLMediaElement, number>()
function seguirVideo(m: HTMLMediaElement, alvo: number, velocidade: number): void {
  const agora = performance.now()
  if (m.seeking) return
  const desvio = m.currentTime - alvo
  // Desvio grande (a pessoa pulou na linha do tempo, um corte foi pulado): pula na hora.
  // Desvio médio: pula, mas no máximo uma vez por segundo, para o pulo ter tempo de assentar.
  const grande = Math.abs(desvio) > 1 * Math.max(1, velocidade)
  const medio = Math.abs(desvio) > 0.3 * Math.max(1, velocidade) && agora - (ultimoPulo.get(m) ?? 0) > 1000
  if (grande || medio) {
    // Mira onde o vídeo vai estar quando o pulo terminar (pela demora do pulo anterior).
    m.currentTime = alvo + (demoraPulo.get(m) ?? 0) * velocidade
    m.addEventListener('seeked', () => demoraPulo.set(m, Math.min(1, (performance.now() - agora) / 1000)), { once: true })
    ultimoPulo.set(m, agora)
    if (m.playbackRate !== velocidade) m.playbackRate = velocidade
    return
  }
  const ajuste = Math.abs(desvio) > 0.03 ? Math.min(Math.max(-desvio * 0.5, -0.05), 0.05) : 0
  const ritmo = velocidade * (1 + ajuste)
  if (Math.abs(m.playbackRate - ritmo) > 0.002) m.playbackRate = ritmo
}

const semPrefixoIpc =(e: unknown): string => (e as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')

/** O último estilo de legenda usado vira o padrão das gravações novas. */
function estiloPadraoSalvo(): EstiloLegenda {
  try { return { ...ESTILO_LEGENDA_PADRAO, ...JSON.parse(localStorage.getItem('luneta:estiloLegenda') ?? '{}') } }
  catch { return ESTILO_LEGENDA_PADRAO }
}

/** Tudo que o editor guarda por projeto, em edicao.json. */
interface Edicao {
  ajustes: Ajustes
  estiloLegenda: EstiloLegenda
  textos: TextoTela[]
  silencio: OpcoesSilencio
  idioma: Idioma
  corte: Corte | null
  acelerados: Acelerado[]
  /** Trechos do meio do vídeo cortados à mão (os silêncios automáticos são recalculados). */
  cortados?: Cortado[]
  areas: AreaOculta[]
  zooms: TrechoZoom[] | null
}

const novoId = (): string => Math.random().toString(36).slice(2, 9)

const CHAVE_FUNDO_IMAGEM = 'luneta:fundoImagem'

export default function Editor({ pasta, aoVoltar, licenca, abrirPro, recemGravado = null }: Props): React.JSX.Element {
  const [janelaPronta, setJanelaPronta] = useState(recemGravado?.pasta === pasta)
  // Outra gravação terminou com o editor já aberto: a janela volta (ajuste durante a renderização, sem efeito).
  const [avisoVisto, setAvisoVisto] = useState(recemGravado)
  if (avisoVisto !== recemGravado) {
    setAvisoVisto(recemGravado)
    if (recemGravado?.pasta === pasta) setJanelaPronta(true)
  }
  const [projeto, setProjeto] = useState<Projeto | null>(null)
  const [bruto, setBruto] = useState<ArrayBuffer | null>(null)
  const [url, setUrl] = useState<string | null>(null)
  const [urlAudio, setUrlAudio] = useState<string | null>(null)
  // Voz sem ruído / modo aula: arquivos preparados no computador, um por modo, guardados aqui.
  const [urlsVoz, setUrlsVoz] = useState<Record<string, string>>({})
  const [vozesComErro, setVozesComErro] = useState<string[]>([])
  const urlsCriadasVoz = useRef<string[]>([])
  useEffect(() => () => urlsCriadasVoz.current.forEach((u) => URL.revokeObjectURL(u)), [])
  const [camBruto, setCamBruto] = useState<ArrayBuffer | null>(null)
  const [urlCamera, setUrlCamera] = useState<string | null>(null)
  const [voz, setVoz] = useState<Sobreposicoes['voz']>(null)
  const [dim, setDim] = useState<{ W: number; H: number; dur: number } | null>(null)
  const [carregado, setCarregado] = useState(false)

  // Edição (salva em edicao.json)
  const [ajustes, setAjustes] = useState<Ajustes>(AJUSTES_PADRAO)
  // Voz no modo escolhido (sem ruído / aula): preparada no computador uma vez por gravação e modo.
  const chaveVoz = `${pasta}|${ajustes.voz}`
  const urlVozAtual = ajustes.voz === 'original' ? null : urlsVoz[chaveVoz] ?? null
  const preparandoVoz = ajustes.voz !== 'original' && !urlsVoz[chaveVoz] && !vozesComErro.includes(chaveVoz)
  const [estiloLegenda, setEstiloLegendaBruto] = useState<EstiloLegenda>(estiloPadraoSalvo)
  const [textos, setTextos] = useState<TextoTela[]>([])
  const [silencio, setSilencio] = useState<OpcoesSilencio>(SILENCIO_PADRAO)
  const [idioma, setIdioma] = useState<Idioma>('pt')
  const [corte, setCorte] = useState<Corte | null>(null)
  const corteSalvo = useRef<Corte | null>(null)
  const [acelerados, setAcelerados] = useState<Acelerado[]>([])
  const [cortados, setCortados] = useState<Cortado[]>([])
  const [areas, setAreas] = useState<AreaOculta[]>([])

  const [aba, setAba] = useState<Aba>('fundo')
  const [selecao, setSelecao] = useState<Selecao | null>(null)
  const selAcelerado = selecao?.tipo === 'acelerado' ? selecao.id : null
  const selZoom = selecao?.tipo === 'zoom' ? selecao.id : null
  const selLayout = selecao?.tipo === 'layout' ? selecao.id : null
  // null = zooms automáticos pelos cliques; lista = a pessoa editou na linha do tempo.
  const [zoomsEditados, setZoomsEditados] = useState<TrechoZoom[] | null>(null)
  const [selArea, setSelArea] = useState<string | null>(null)
  const rascunhoArea = useRef<{ x: number; y: number; w: number; h: number } | null>(null)

  const [palavrasPorIdioma, setPalavrasPorIdioma] = useState<Record<Idioma, Palavra[] | null>>({ pt: null, en: null })
  const [progressoLegendas, setProgressoLegendas] = useState<ProgressoLegendas | null>(null)
  const [erroLegendas, setErroLegendas] = useState<string | null>(null)

  const [tocando, setTocando] = useState(false)
  const [agora, setAgora] = useState(0)
  // Enquanto toca, a agulha e o relógio andam a cada quadro direto na tela (ouvintes do tempo);
  // o resto do editor recebe o tempo 10 vezes por segundo. Redesenhar o editor inteiro a cada
  // quadro deixava a prévia em 10 quadros por segundo num PC simples (medido em 16/10).
  const ouvintesTempo = useRef(new Set<(t: number) => void>())
  const assinarTempo = useCallback((f: (t: number) => void): (() => void) => {
    ouvintesTempo.current.add(f)
    return () => { ouvintesTempo.current.delete(f) }
  }, [])
  const relogioRef = useRef<HTMLOutputElement>(null)
  const [guiaAreaSegura, setGuiaAreaSegura] = useState(true)
  const [painelExportar, setPainelExportar] = useState(false)
  const [resolucaoEscolhida, setResolucao] = useState<Resolucao>('1080p')
  const [formatoArquivo, setFormatoArquivo] = useState<'mp4' | 'gif'>('mp4')
  const [qualidadeGif, setQualidadeGif] = useState<QualidadeGif>('equilibrado')
  const [progresso, setProgresso] = useState<number | null>(null)
  const [exportado, setExportado] = useState<string | null>(null)
  const [erro, setErro] = useState<string | null>(null)

  const videoRef = useRef<HTMLVideoElement>(null)
  const audioRef = useRef<HTMLAudioElement>(null)
  const sistemaRef = useRef<HTMLAudioElement>(null)
  const [urlSistema, setUrlSistema] = useState<string | null>(null)
  // Música de fundo: arquivo à parte, que segue o relógio do vídeo final (depois dos cortes) e recomeça quando acaba.
  const musicaRef = useRef<HTMLAudioElement>(null)
  const [urlMusica, setUrlMusica] = useState<string | null>(null)
  const camRef = useRef<HTMLVideoElement>(null)
  // Último quadro da câmera, para o balão não piscar enquanto ela pula (ver quadroCamera).
  const camGuardada = useRef<{ tela: OffscreenCanvas | null; quando: number; w: number; h: number }>({ tela: null, quando: 0, w: 0, h: 0 })
  const telaRef = useRef<HTMLCanvasElement>(null)
  const palcoRef = useRef<HTMLElement>(null)
  const abortar = useRef<AbortController | null>(null)

  const setEstiloLegenda = (e: EstiloLegenda): void => {
    setEstiloLegendaBruto(e)
    try { localStorage.setItem('luneta:estiloLegenda', JSON.stringify(e)) } catch { /* sem armazenamento */ }
  }

  useEffect(() => { void carregarFontes(); void carregarMarca() }, [])

  // Voz sem ruído / modo aula: pede ao processo principal (ffmpeg, no computador) e toca na prévia.
  useEffect(() => {
    const modo = ajustes.voz, chave = `${pasta}|${modo}`
    if (modo === 'original' || urlsVoz[chave] || vozesComErro.includes(chave) || !projeto?.audio) return
    let cancelado = false
    window.api.vozNoModo(pasta, modo).then((b) => {
      if (cancelado || !b) return
      const u = URL.createObjectURL(new Blob([b], { type: 'audio/mp4' }))
      urlsCriadasVoz.current.push(u)
      setUrlsVoz((m) => ({ ...m, [chave]: u }))
    }).catch((e) => {
      if (cancelado) return
      setVozesComErro((l) => [...l, chave])
      setErro(semPrefixoIpc(e))
    })
    return () => { cancelado = true }
  }, [ajustes.voz, pasta, projeto, urlsVoz, vozesComErro])

  // Música de fundo escolhida: lida do computador (as da Luneta ou as de "Suas músicas").
  useEffect(() => {
    const id = ajustes.musica
    if (!id) { setUrlMusica(null); return }
    let cancelado = false, criada: string | null = null
    window.api.musicas.ler(id).then((b) => {
      if (cancelado) return
      criada = b ? URL.createObjectURL(new Blob([b])) : null
      setUrlMusica(criada)
    }).catch(() => { if (!cancelado) setUrlMusica(null) })
    return () => { cancelado = true; if (criada) URL.revokeObjectURL(criada) }
  }, [ajustes.musica])
  // Sem licença Pro confirmada, o vídeo leva o selo "Feito com Luneta" (a prévia mostra igual).
  const gratis = !licenca?.pro
  // O grátis exporta até 1080p (decisão de 15/10); 1440p e 4K são da Luneta Pro.
  const resolucao: Resolucao = gratis ? '1080p' : resolucaoEscolhida
  // Sua marca (Pro): guardada neste computador, vale para todos os vídeos.
  const [marca, setMarcaBruta] = useState<MarcaPropria>(lerMarca)
  // O logo carregado vem junto do endereço dele: trocou o logo, o antigo deixa de valer na hora.
  const [logoCarregado, setLogoCarregado] = useState<{ src: string; img: HTMLImageElement | null } | null>(null)
  const setMarca = (m: MarcaPropria): void => { setMarcaBruta(m); salvarMarca(m) }
  useEffect(() => {
    let vivo = true
    const src = marca.logo
    if (src) carregarLogo(src).then((img) => { if (vivo) setLogoCarregado({ src, img }) })
    return () => { vivo = false }
  }, [marca.logo])
  const logo = marca.logo && logoCarregado?.src === marca.logo ? logoCarregado.img : null
  const marcaNoVideo = !gratis && marca.ativo && temConteudo(marca) ? { marca, logo: marca.logo ? logo : null } : undefined

  // "Sua imagem" (fundo da Pro): guardada neste computador, vale para todos os vídeos.
  const [fundoImagem, setFundoImagem] = useState<string | null>(() => { try { return localStorage.getItem(CHAVE_FUNDO_IMAGEM) } catch { return null } })
  const [fundoCarregado, setFundoCarregado] = useState<{ src: string; img: HTMLImageElement } | null>(null)
  useEffect(() => {
    let vivo = true
    const src = fundoImagem
    if (src) { const img = new Image(); img.onload = () => { if (vivo) setFundoCarregado({ src, img }) }; img.src = src }
    return () => { vivo = false }
  }, [fundoImagem])
  const imgFundo = fundoImagem && fundoCarregado?.src === fundoImagem ? fundoCarregado.img : null
  const fundoPro = useMemo(() => (imgFundo ? { imagem: imgFundo, imagemW: imgFundo.naturalWidth, imagemH: imgFundo.naturalHeight } : {}), [imgFundo])
  const guardarFundoImagem = (url: string | null): void => {
    setFundoImagem(url)
    try { if (url) localStorage.setItem(CHAVE_FUNDO_IMAGEM, url); else localStorage.removeItem(CHAVE_FUNDO_IMAGEM) } catch { /* sem espaço: fica só nesta sessão */ }
  }
  const escolherFundoImagem = async (arquivo: File): Promise<void> => {
    const bmp = await createImageBitmap(arquivo)
    const escala = Math.min(1, 1920 / Math.max(bmp.width, bmp.height))
    const c = document.createElement('canvas'); c.width = Math.round(bmp.width * escala); c.height = Math.round(bmp.height * escala)
    c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height)
    guardarFundoImagem(c.toDataURL('image/jpeg', 0.86))
  }

  useEffect(() => {
    const criadas: string[] = []
    window.api.abrirProjeto(pasta).then(({ projeto, video, audio, camera, sistema, legendas, edicao }) => {
      if (sistema) {
        // Som do computador em .webm; o do celular em .m4a.
        const us = URL.createObjectURL(new Blob([sistema], { type: projeto.sistema?.arquivo.endsWith('.m4a') ? 'audio/mp4' : 'audio/webm' }))
        criadas.push(us)
        setUrlSistema(us)
      }
      if (camera) {
        setCamBruto(camera)
        const uc = URL.createObjectURL(new Blob([camera], { type: 'video/mp4' }))
        criadas.push(uc)
        setUrlCamera(uc)
      }
      setProjeto(projeto)
      setPalavrasPorIdioma(legendas)
      const e = (edicao ?? {}) as Partial<Edicao>
      if (e.ajustes) {
        setAjustes({
          ...AJUSTES_PADRAO, ...e.ajustes, volumes: { ...AJUSTES_PADRAO.volumes, ...e.ajustes.volumes }, camera: normalizarCamera(e.ajustes.camera ?? {}), teclas: { ...TECLAS_PADRAO, ...e.ajustes.teclas },
          layouts: e.ajustes.layouts ?? [], celular: !!projeto.celular
        })
      } else if (projeto.celular) {
        // Celular aberto pela primeira vez: com a moldura do aparelho e o som dele por inteiro.
        setAjustes({ ...AJUSTES_PADRAO, celular: true, moldura: 'escura', volumes: { ...AJUSTES_PADRAO.volumes, sistema: 1 } })
      }
      if (e.acelerados) setAcelerados(e.acelerados)
      if (e.cortados) setCortados(e.cortados)
      if (e.areas) setAreas(e.areas)
      if (e.zooms) setZoomsEditados(e.zooms)
      if (e.estiloLegenda) setEstiloLegendaBruto({ ...ESTILO_LEGENDA_PADRAO, ...e.estiloLegenda })
      if (e.textos) setTextos(e.textos)
      if (e.silencio) setSilencio({ ...SILENCIO_PADRAO, ...e.silencio })
      if (e.idioma) setIdioma(e.idioma)
      corteSalvo.current = e.corte ?? null
      setBruto(video)
      const uv = URL.createObjectURL(new Blob([video], { type: 'video/mp4' }))
      criadas.push(uv)
      setUrl(uv)
      if (audio) {
        const ua = URL.createObjectURL(new Blob([audio], { type: 'audio/mp4' }))
        criadas.push(ua)
        setUrlAudio(ua)
        // Volume da voz ao longo do tempo, para o balão da câmera pulsar quando a pessoa fala.
        if (projeto.audio) {
          const inicioSeg = projeto.audio.inicioMs / 1000
          envelopeDaVoz(audio).then((niveis) => setVoz({ niveis, inicioSeg })).catch(() => {})
        }
      }
    }).catch((e) => setErro(String(e)))
    return () => criadas.forEach((u) => URL.revokeObjectURL(u))
  }, [pasta])

  // Salva a edição (com um pequeno atraso, para não gravar a cada movimento de controle).
  useEffect(() => {
    if (!carregado) return
    const edicao: Edicao = { ajustes, estiloLegenda, textos, silencio, idioma, corte, acelerados, cortados, areas, zooms: zoomsEditados }
    const id = setTimeout(() => void window.api.salvarEdicao(pasta, edicao as unknown as Record<string, unknown>), 500)
    return () => clearTimeout(id)
  }, [carregado, pasta, ajustes, estiloLegenda, textos, silencio, idioma, corte, acelerados, cortados, areas, zoomsEditados])

  // ---- Desfazer e refazer (Ctrl+Z / Ctrl+Y) ----
  // Cada etapa é uma foto da edição inteira. Mudanças seguidas em menos de 0,4 s (arrastar um
  // controle deslizante, por exemplo) viram uma etapa só. Guarda até 100 etapas por gravação.
  // A imagem de fundo escolhida fica fora do edicao.json (vale para todas as gravações), mas entra no desfazer.
  type Etapa = Edicao & { fundoImagem: string | null }
  const historico = useRef<{ antes: Etapa[]; depois: Etapa[]; atual: Etapa | null; pendente: Etapa | null; restaurando: boolean }>(
    { antes: [], depois: [], atual: null, pendente: null, restaurando: false }
  )
  const [podeDesfazer, setPodeDesfazer] = useState(false)
  const [podeRefazer, setPodeRefazer] = useState(false)
  useEffect(() => {
    if (!carregado) return
    const h = historico.current
    const agora: Etapa = { ajustes, estiloLegenda, textos, silencio, idioma, corte, acelerados, cortados, areas, zooms: zoomsEditados, fundoImagem }
    if (h.restaurando || !h.atual) { h.restaurando = false; h.atual = agora; h.pendente = null; return }
    h.pendente = agora
    const id = setTimeout(guardarEtapa, 400)
    return () => clearTimeout(id)
  }, [carregado, ajustes, estiloLegenda, textos, silencio, idioma, corte, acelerados, cortados, areas, zoomsEditados, fundoImagem])

  function guardarEtapa(): void {
    const h = historico.current
    if (!h.pendente || !h.atual) return
    // A imagem é comparada à parte: é um texto enorme (data URL) e não precisa passar pelo JSON a cada mudança.
    const semImagem = (e: Etapa): string => JSON.stringify({ ...e, fundoImagem: undefined })
    if (h.pendente.fundoImagem !== h.atual.fundoImagem || semImagem(h.pendente) !== semImagem(h.atual)) {
      h.antes.push(h.atual)
      if (h.antes.length > 100) h.antes.shift()
      h.depois = []
      h.atual = h.pendente
      setPodeDesfazer(true)
      setPodeRefazer(false)
    }
    h.pendente = null
  }

  function aplicarEdicao(e: Etapa): void {
    historico.current.restaurando = true
    guardarFundoImagem(e.fundoImagem)
    setAjustes(e.ajustes)
    setEstiloLegendaBruto(e.estiloLegenda)
    setTextos(e.textos)
    setSilencio(e.silencio)
    setIdioma(e.idioma)
    setCorte(e.corte)
    setAcelerados(e.acelerados)
    setCortados(e.cortados ?? [])
    setAreas(e.areas)
    setZoomsEditados(e.zooms)
    setSelecao(null)
  }

  function desfazer(): void {
    guardarEtapa() // uma mudança que ainda não virou etapa vira agora, para o Ctrl+Z voltar nela
    const h = historico.current
    const anterior = h.antes.pop()
    if (!anterior || !h.atual) return
    h.depois.push(h.atual)
    h.atual = anterior
    aplicarEdicao(anterior)
    setPodeDesfazer(h.antes.length > 0)
    setPodeRefazer(true)
  }

  function refazer(): void {
    guardarEtapa()
    const h = historico.current
    const seguinte = h.depois.pop()
    if (!seguinte || !h.atual) return
    h.antes.push(h.atual)
    h.atual = seguinte
    aplicarEdicao(seguinte)
    setPodeDesfazer(true)
    setPodeRefazer(h.depois.length > 0)
  }

  // Legenda em inglês é da Luneta Pro (15/10): no grátis vale sempre o português.
  const idiomaEfetivo: Idioma = gratis ? 'pt' : idioma
  const palavras = palavrasPorIdioma[idiomaEfetivo]
  // A trilha da câmera e do cursor só depende destes ajustes. Antes era refeita a cada mudança
  // de qualquer ajuste (borda, fundo, voz...), e com o vídeo tocando isso dava um engasgo que fazia
  // o áudio e a câmera pularem (queixa do usuário em 18/10 ao trocar a borda da câmera).
  const { formato, zoom, segurarSeg, anteciparSeg, suavidade, margem, sincroniaMs, esconderCursorParado } = ajustes
  const ajustesDaTrilha = useMemo(
    () => ({ ...ajustes, formato, zoom, segurarSeg, anteciparSeg, suavidade, margem, sincroniaMs, esconderCursorParado }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- de propósito: só estes campos mudam a trilha
    [formato, zoom, segurarSeg, anteciparSeg, suavidade, margem, sincroniaMs, esconderCursorParado]
  )
  const trilhas = useMemo(
    () => (projeto && dim ? calcularTrilhas(projeto, ajustesDaTrilha, dim.dur, dim.W, dim.H, zoomsEditados) : null),
    [projeto, dim, ajustesDaTrilha, zoomsEditados]
  )
  const frases = useMemo(() => (palavras ? frasesDoEstilo(palavras, estiloLegenda) : null), [palavras, estiloLegenda])
  // Os silêncios são medidos na fala original em português (os tempos da tradução são aproximados).
  const remover = useMemo(() => {
    const base = palavrasPorIdioma.pt ?? palavras
    return base && trilhas && corte ? detectarSilencios(base, trilhas.cliques, corte, silencio) : []
  }, [palavrasPorIdioma.pt, palavras, trilhas, corte, silencio])
  // O vídeo final pula os silêncios automáticos e os trechos cortados à mão.
  const removerTudo = useMemo(() => [...remover, ...cortados].sort((a, b) => a.inicio - b.inicio), [remover, cortados])
  const pedacos = useMemo(() => (corte ? montarPedacos(corte, removerTudo, acelerados) : []), [corte, removerTudo, acelerados])
  const atalhos = useMemo(() => prepararAtalhos(projeto?.teclas ?? [], ajustes.sincroniaMs / 1000), [projeto, ajustes.sincroniaMs])
  const extras = useMemo<Sobreposicoes>(
    () => ({ legenda: frases ? { frases, estilo: estiloLegenda } : undefined, textos, voz, areas, atalhos, marcaDagua: gratis, marcaPropria: marcaNoVideo, fundoPro }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- marcaNoVideo muda junto com marca, logo e gratis
    [frases, estiloLegenda, textos, voz, areas, atalhos, gratis, marca, logo, fundoPro]
  )
  // Trechos de digitação que ainda não foram acelerados (sugestão de um clique).
  const sugestoesDigitacao = useMemo(() => {
    if (!projeto?.digitacao?.length || !corte) return []
    return trechosDeDigitacao(projeto.digitacao, palavrasPorIdioma.pt, corte)
      .filter((r) => !acelerados.some((a) => a.fim > r.inicio && a.inicio < r.fim))
  }, [projeto, palavrasPorIdioma.pt, corte, acelerados])

  // Valores lidos dentro do laço de desenho sem reiniciá-lo.
  const zoomSel = trilhas?.zooms.find((z) => z.id === selZoom) ?? null
  const layoutSel = ajustes.layouts.find((l) => l.id === selLayout) ?? null
  // A gravação tem câmera e ela aparece em algum momento: os layouts mudam o lugar da tela.
  const cameraNoVideo = !!projeto?.camera && cameraAparece(ajustes.camera, ajustes.layouts)
  const cliquesTempos = useMemo(() => trilhas?.cliques.map((c) => c.t) ?? [], [trilhas])
  const marcadoresTempos = useMemo(() => projeto?.marcadores?.map((m) => m / 1000) ?? [], [projeto])
  const vivo = useRef({ corte, pedacos, guia: false, ocultar: false, areas, selArea, foco: null as TrechoZoom['foco'], exportando: false, celular: false })
  vivo.current = { corte, pedacos, guia: guiaAreaSegura && ajustes.formato === '9:16', ocultar: aba === 'ocultar', areas, selArea, foco: zoomSel?.foco ?? null, exportando: progresso !== null, celular: !!projeto?.celular }

  // Prévia: redesenha a cada quadro da tela usando o mesmo motor da exportação.
  // Parado, só redesenha quando algo muda (tempo, tamanho, ajustes, arraste, fim de um salto) e,
  // por garantia, a cada meio segundo: redesenhar a mesma imagem 120 vezes por segundo pesava
  // muito em PC simples (11 quadros por segundo no editor parado, medido em 16/10).
  useEffect(() => {
    if (!trilhas || !dim) return
    let id = 0
    let sujo = true, ultimaAssinatura = '', ultimoVivo: unknown = null, ultimoDesenho = 0, ultimoTempoReact = 0
    const marcar = (): void => { sujo = true }
    const video = videoRef.current
    video?.addEventListener('seeked', marcar)
    video?.addEventListener('loadeddata', marcar)
    // A câmera é outro vídeo: parado, o quadro dela chega depois do da tela (em tela cheia, sem
    // isto a prévia ficava até meio segundo mostrando a tela por baixo).
    const cam = camRef.current
    cam?.addEventListener('seeked', marcar)
    cam?.addEventListener('loadeddata', marcar)
    document.fonts?.addEventListener('loadingdone', marcar)
    // Tocando, o mouse e o zoom seguem o quadro que está na tela, não o relógio do vídeo: com o PC
    // ocupado (logo depois de gravar, por exemplo) o decodificador atrasa a imagem e o relógio
    // segue andando; desenhar pelo relógio punha o mouse e o zoom na frente da imagem, no lugar
    // e na hora errados (o usuário viu isso em 17/10; com a CPU 8x mais lenta, 0,24 s de diferença).
    let naTela: { midia: number; quando: number } | null = null
    let idQuadro = 0
    const aoQuadro = (_agora: number, m: VideoFrameCallbackMetadata): void => {
      naTela = { midia: m.mediaTime, quando: m.expectedDisplayTime }
      if (video) idQuadro = video.requestVideoFrameCallback(aoQuadro)
    }
    const esquecerQuadro = (): void => { naTela = null }
    if (video) idQuadro = video.requestVideoFrameCallback(aoQuadro)
    video?.addEventListener('seeking', esquecerQuadro)
    const loop = (): void => {
      const v = videoRef.current, c = telaRef.current
      // Exportando: a prévia fica parada no último quadro (o decodificador e a placa de vídeo
      // ficam para a exportação; o vídeo da prévia pode até ser "adormecido" pelo navegador).
      const r = rascunhoArea.current
      const assinatura = v && c ? `${v.currentTime}|${c.width}|${c.height}|${v.readyState}|${r ? `${r.x},${r.y},${r.w},${r.h}` : ''}` : ''
      const agoraMs = performance.now()
      const mudou = !v?.paused || sujo || assinatura !== ultimaAssinatura || vivo.current !== ultimoVivo || agoraMs - ultimoDesenho > 500
      if (v && c && v.readyState >= 2 && !vivo.current.exportando && mudou) {
        sujo = false
        ultimaAssinatura = assinatura
        ultimoVivo = vivo.current
        ultimoDesenho = agoraMs
        const { corte: k, pedacos: pd, guia, ocultar, areas: ar, selArea: sel, foco } = vivo.current
        // A prévia toca como o vídeo final: pula o que foi cortado e acelera o que foi acelerado.
        if (k && !v.paused) {
          const p = pedacoEm(pd, v.currentTime)
          if (p) {
            if (v.playbackRate !== p.velocidade) v.playbackRate = p.velocidade
          } else {
            const seguinte = pd.find((x) => x.inicio > v.currentTime)
            if (seguinte) v.currentTime = seguinte.inicio
            else { v.pause(); v.currentTime = k.fim }
          }
        }
        sincronizarAudio(v)
        const ctx = c.getContext('2d', { alpha: false })!
        // Entre um quadro do vídeo e o próximo o tempo avança junto com a tela (movimento liso),
        // mas nunca mais de 1/30 s à frente da imagem. Celular: segue o relógio do vídeo. Ele só manda
        // quadro quando a tela dele muda (parada, um a cada 0,1 s ou mais), e preso ao último quadro
        // o zoom, a agulha e o relógio andavam aos trancos (24/10, visto pelo usuário). Lá não há cursor
        // para ficar à frente da imagem, que é o que essa trava evita.
        const t = !v.paused && naTela && !vivo.current.celular
          ? Math.min(v.currentTime, naTela.midia + Math.min(Math.max(agoraMs - naTela.quando, 0), 1000 / 30) / 1000 * v.playbackRate)
          : v.currentTime
        desenharQuadro(ctx, v, dim.W, dim.H, t, trilhas, ajustes, c.width, c.height, {
          ...extras, camera: quadroCamera(v), obturador: (v.paused ? 1 : v.playbackRate) / 60, previaFundoHz: 20
        })
        if (guia) desenharAreaSegura(ctx, c.width, c.height)
        if (ocultar) {
          const g = geometria(trilhas, ajustes, t, dim.W, dim.H, c.width, c.height, cameraNoVideo)
          desenharGuiasOcultar(ctx, ar, sel, t, g, dim.W, dim.H, rascunhoArea.current)
        }
        // Zoom com ponto fixo selecionado: mostra a mira onde a câmera vai apontar.
        if (foco) desenharMira(ctx, geometria(trilhas, ajustes, t, dim.W, dim.H, c.width, c.height, cameraNoVideo), foco.x * dim.W, foco.y * dim.H)
        for (const f of ouvintesTempo.current) f(t)
        if (relogioRef.current) relogioRef.current.textContent = tempo(t)
        // Parado: o tempo exato na hora. Tocando: 10 vezes por segundo basta para o resto do editor.
        if (v.paused || agoraMs - ultimoTempoReact >= 100) { ultimoTempoReact = agoraMs; setAgora(t) }
      }
      id = requestAnimationFrame(loop)
    }
    id = requestAnimationFrame(loop)
    return () => {
      cancelAnimationFrame(id)
      video?.cancelVideoFrameCallback(idQuadro)
      video?.removeEventListener('seeking', esquecerQuadro)
      video?.removeEventListener('seeked', marcar)
      video?.removeEventListener('loadeddata', marcar)
      cam?.removeEventListener('seeked', marcar)
      cam?.removeEventListener('loadeddata', marcar)
      document.fonts?.removeEventListener('loadingdone', marcar)
    }
  }, [trilhas, dim, ajustes, extras, cameraNoVideo])

  // A prévia ocupa o maior espaço possível no palco mantendo a proporção do formato,
  // e a resolução interna do canvas acompanha o tamanho na tela (nitidez).
  useEffect(() => {
    const palco = palcoRef.current, c = telaRef.current
    if (!palco || !c) return
    const ajustar = (): void => {
      const [fw, fh] = TAMANHO_FORMATO[ajustes.formato]
      const estilo = getComputedStyle(palco)
      const livreW = palco.clientWidth - parseFloat(estilo.paddingLeft) - parseFloat(estilo.paddingRight)
      const livreH = palco.clientHeight - parseFloat(estilo.paddingTop) - parseFloat(estilo.paddingBottom)
      const escala = Math.min(livreW / fw, livreH / fh)
      const w = Math.max(1, Math.floor(fw * escala)), h = Math.max(1, Math.floor(fh * escala))
      c.style.width = `${w}px`
      c.style.height = `${h}px`
      c.width = Math.round(w * devicePixelRatio)
      c.height = Math.round(h * devicePixelRatio)
    }
    ajustar()
    const obs = new ResizeObserver(ajustar)
    obs.observe(palco)
    return () => obs.disconnect()
  }, [url, ajustes.formato])

  // Barra de espaço = tocar/pausar.
  useEffect(() => {
    const tecla = (e: KeyboardEvent): void => {
      if (janelaPronta) return // a janela "Gravação pronta" está por cima e cuida das teclas
      // Campo de texto tem o próprio desfazer; controle deslizante, caixa de marcar e botões de opção não.
      const campo = (e.target as HTMLElement).closest('input, select, textarea')
      const deTexto = campo && !(campo instanceof HTMLInputElement && ['range', 'checkbox', 'radio'].includes(campo.type))
      // Ctrl+Z desfaz; Ctrl+Y ou Ctrl+Shift+Z refaz (nos campos de texto vale o desfazer do próprio campo).
      if (!deTexto && (e.ctrlKey || e.metaKey) && !e.altKey && (e.key === 'z' || e.key === 'Z' || e.key === 'y' || e.key === 'Y')) {
        e.preventDefault()
        if (e.key.toLowerCase() === 'y' || e.shiftKey) refazer()
        else desfazer()
        return
      }
      if (campo) return
      // Delete apaga o zoom, o trecho acelerado ou a área oculta selecionada.
      if ((e.key === 'Delete' || e.key === 'Backspace') && (selecao || selArea)) {
        e.preventDefault()
        apagarSelecionado()
        return
      }
      if (e.code !== 'Space' || (e.target as HTMLElement).closest('button')) return
      e.preventDefault()
      alternar()
    }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  })

  // Microfone e som do sistema são arquivos à parte, cada um começando `inicioMs` depois do vídeo.
  function sincronizarAudio(v: HTMLVideoElement): void {
    acompanhar(v, audioRef.current, projeto?.audio?.inicioMs, ajustes.volumes.microfone)
    acompanhar(v, sistemaRef.current, projeto?.sistema?.inicioMs, ajustes.volumes.sistema)
    acompanharMusica(v)
  }

  // Começa no 0 do vídeo final, volume fixo, recomeça do início quando acaba.
  function acompanharMusica(v: HTMLVideoElement): void {
    const a = musicaRef.current
    if (!a) return
    const volume = ajustes.musicaMuda ? 0 : ajustes.volumes.musica ?? AJUSTES_PADRAO.volumes.musica!
    a.volume = Math.min(1, volume)
    const esperando = !v.paused && v.readyState < 3
    if (v.paused || esperando || volume === 0 || !a.duration || !isFinite(a.duration)) {
      if (!a.paused) a.pause()
      return
    }
    seguirVideo(a, tempoSaida(v.currentTime, vivo.current.pedacos) % a.duration, 1)
    if (a.paused) void a.play()
  }

  function acompanhar(v: HTMLVideoElement, a: HTMLAudioElement | null, inicioMs: number | undefined, volume: number): void {
    if (!a || inicioMs === undefined) return
    a.volume = Math.min(1, volume)
    const alvo = v.currentTime - inicioMs / 1000
    const dentro = alvo >= 0 && (!a.duration || !isFinite(a.duration) || alvo < a.duration)
    // Vídeo engasgado (o quadro seguinte ainda não chegou): o som espera junto, em vez de seguir
    // sozinho e depois ter de pular para trás.
    const esperando = !v.paused && v.readyState < 3
    if (v.paused || esperando || !dentro || volume === 0) {
      if (!a.paused) a.pause()
      if (a.playbackRate !== v.playbackRate) a.playbackRate = v.playbackRate
      return
    }
    // Trecho acelerado: o som acelera junto (sem afinar); pequenos desvios corrigidos de leve.
    seguirVideo(a, alvo, v.playbackRate)
    if (a.paused) void a.play()
  }

  // A webcam também é um arquivo à parte: acompanha o vídeo (tocando ou parado) e devolve o
  // quadro do momento, ou null quando a câmera não tem imagem nesse instante.
  function quadroCamera(v: HTMLVideoElement): Sobreposicoes['camera'] {
    const c = camRef.current
    if (!c || !projeto?.camera || !cameraNoVideo) return undefined
    const alvo = tempoNaCamera(projeto.camera, v.currentTime)
    if (alvo === null || alvo < 0 || (c.duration && alvo > c.duration)) {
      if (!c.paused) c.pause()
      return null
    }
    if (v.paused) {
      if (!c.paused) c.pause()
      if (Math.abs(c.currentTime - alvo) > 0.04 && !c.seeking) c.currentTime = alvo
    } else if (v.readyState < 3) {
      // Vídeo engasgado: a câmera espera no mesmo quadro (sem pular).
      if (!c.paused) c.pause()
    } else {
      seguirVideo(c, alvo, v.playbackRate)
      if (c.paused) void c.play()
    }
    // Enquanto a câmera pula (emenda de uma pausa, ou ela atrasou), o balão fica no último quadro
    // em vez de sumir e voltar (piscar). A cópia é refeita no máximo 10 vezes por segundo.
    if (c.readyState >= 2 && !c.seeking) {
      const agora = performance.now()
      const g = camGuardada.current
      if (agora - g.quando > 100 || g.w !== c.videoWidth) {
        if (!g.tela || g.tela.width !== c.videoWidth || g.tela.height !== c.videoHeight) g.tela = new OffscreenCanvas(c.videoWidth, c.videoHeight)
        g.tela.getContext('2d')!.drawImage(c, 0, 0)
        g.quando = agora; g.w = c.videoWidth; g.h = c.videoHeight
      }
      return { fonte: c, w: c.videoWidth, h: c.videoHeight }
    }
    const g = camGuardada.current
    return g.tela ? { fonte: g.tela, w: g.w, h: g.h } : null
  }

  function alternar(): void {
    const v = videoRef.current
    if (!v || !corte) return
    if (v.paused) {
      if (v.currentTime < corte.inicio || v.currentTime >= corte.fim - 0.05) v.currentTime = corte.inicio
      void v.play()
    } else v.pause()
  }

  function pular(t: number): void {
    if (videoRef.current) videoRef.current.currentTime = t
    // A prévia só atualiza a agulha quando o quadro novo chega; ações como "Dividir aqui" usam já o tempo novo.
    setAgora(t)
  }

  // ---- Áreas ocultas: desenhar, mover e redimensionar direto na prévia (aba Ocultar) ----
  type AcaoArea = { tipo: 'desenhar' } | { tipo: 'mover'; id: string } | { tipo: 'canto'; id: string; canto: number }

  /** Ponto do mouse em pixels do canvas e a geometria da cena no instante atual. */
  function pontoNaPrevia(c: HTMLCanvasElement, ev: { clientX: number; clientY: number }): { x: number; y: number } {
    const r = c.getBoundingClientRect()
    return { x: ((ev.clientX - r.left) * c.width) / r.width, y: ((ev.clientY - r.top) * c.height) / r.height }
  }

  function acaoAreaNoPonto(c: HTMLCanvasElement, p: { x: number; y: number }): AcaoArea {
    if (!trilhas || !dim) return { tipo: 'desenhar' }
    const g = geometria(trilhas, ajustes, agora, dim.W, dim.H, c.width, c.height, cameraNoVideo)
    const raioToque = 10 * devicePixelRatio
    const sel = areas.find((a) => a.id === selArea)
    if (sel) {
      const i = cantos(areaNaSaida(sel, g, dim.W, dim.H)).findIndex(([cx, cy]) => Math.hypot(cx - p.x, cy - p.y) <= raioToque)
      if (i >= 0) return { tipo: 'canto', id: sel.id, canto: i }
    }
    // A selecionada tem prioridade; depois, a de cima (última criada).
    const ordem = [...areas].reverse().sort((a, b) => Number(b.id === selArea) - Number(a.id === selArea))
    const dentro = ordem.find((a) => {
      const r = areaNaSaida(a, g, dim.W, dim.H)
      return p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h
    })
    return dentro ? { tipo: 'mover', id: dentro.id } : { tipo: 'desenhar' }
  }

  function editarAreaNaPrevia(e: React.PointerEvent<HTMLCanvasElement>): void {
    if (!trilhas || !dim) return
    const c = e.currentTarget
    const { W, H } = dim
    const g = geometria(trilhas, ajustes, agora, W, H, c.width, c.height, cameraNoVideo)
    const inicio = pontoNaPrevia(c, e)
    const acao = acaoAreaNoPonto(c, inicio)
    const original = acao.tipo === 'desenhar' ? null : areas.find((a) => a.id === acao.id)!
    if (original) setSelArea(original.id)
    // Canvas → fração da gravação.
    const fx = (x: number): number => Math.min(1, Math.max(0, ((x - g.x0) / g.k + g.cam.x) / W))
    const fy = (y: number): number => Math.min(1, Math.max(0, ((y - g.y0) / g.k + g.cam.y) / H))
    let arrastou = false
    c.setPointerCapture(e.pointerId)
    const mover = (ev: PointerEvent): void => {
      const p = pontoNaPrevia(c, ev)
      if (!arrastou && Math.hypot(p.x - inicio.x, p.y - inicio.y) < 4 * devicePixelRatio) return
      arrastou = true
      if (acao.tipo === 'desenhar') {
        rascunhoArea.current = { x: Math.min(inicio.x, p.x), y: Math.min(inicio.y, p.y), w: Math.abs(p.x - inicio.x), h: Math.abs(p.y - inicio.y) }
      } else if (original && acao.tipo === 'mover') {
        const dx = (p.x - inicio.x) / g.k / W, dy = (p.y - inicio.y) / g.k / H
        setAreas((l) => l.map((a) => (a.id === original.id
          ? { ...a, x: Math.min(1 - a.w, Math.max(0, original.x + dx)), y: Math.min(1 - a.h, Math.max(0, original.y + dy)) } : a)))
      } else if (original && acao.tipo === 'canto') {
        // O canto oposto fica parado; o arrastado segue o mouse.
        const oposto = cantos({ x: original.x, y: original.y, w: original.w, h: original.h })[3 - acao.canto]
        const x1 = fx(p.x), y1 = fy(p.y)
        setAreas((l) => l.map((a) => (a.id === original.id ? {
          ...a, x: Math.min(x1, oposto[0]), y: Math.min(y1, oposto[1]),
          w: Math.max(0.005, Math.abs(x1 - oposto[0])), h: Math.max(0.005, Math.abs(y1 - oposto[1]))
        } : a)))
      }
    }
    const soltar = (ev: PointerEvent): void => {
      c.removeEventListener('pointermove', mover)
      c.removeEventListener('pointerup', soltar)
      c.removeEventListener('pointercancel', soltar)
      const r = rascunhoArea.current
      rascunhoArea.current = null
      if (ev.type === 'pointercancel') return
      if (acao.tipo === 'desenhar' && r && r.w > 6 * devicePixelRatio && r.h > 6 * devicePixelRatio) {
        const x = fx(r.x), y = fy(r.y)
        const area = novaArea(x, y, fx(r.x + r.w) - x, fy(r.y + r.h) - y, 0, dim.dur)
        setAreas((l) => [...l, area])
        setSelArea(area.id)
      } else if (!arrastou && acao.tipo === 'desenhar') {
        setSelArea(null)
        alternar()
      }
    }
    c.addEventListener('pointermove', mover)
    c.addEventListener('pointerup', soltar)
    // O Windows pode cancelar o gesto (Alt+Tab, aviso do sistema): sem isto a área grudava no mouse.
    c.addEventListener('pointercancel', soltar)
  }

  // ---- Trechos acelerados ----
  function acelerarTrecho(): void {
    if (!corte) return
    const inicio = Math.min(Math.max(agora, corte.inicio), corte.fim - 0.5)
    const novo: Acelerado = { id: novoId(), inicio, fim: Math.min(corte.fim, inicio + 3), velocidade: 2 }
    setAcelerados((l) => [...l, novo])
    setSelecao({ tipo: 'acelerado', id: novo.id })
  }

  // ---- Zooms editáveis ----
  const zoomsAtuais = useRef<TrechoZoom[]>([])
  zoomsAtuais.current = trilhas?.zooms ?? []

  /** Edita a lista de zooms. A 1ª edição transforma os automáticos numa lista própria. */
  function mudarZooms(fn: (l: TrechoZoom[]) => TrechoZoom[]): void {
    setZoomsEditados((atual) => fn(atual ?? zoomsAtuais.current))
  }

  function mudarZoomSelecionado(campo: Partial<TrechoZoom>): void {
    if (selZoom) mudarZooms((l) => l.map((z) => (z.id === selZoom ? { ...z, ...campo } : z)))
  }

  function adicionarZoom(t: number): void {
    if (!dim) return
    const inicio = Math.min(Math.max(0, t), Math.max(0, dim.dur - 1))
    const novo: TrechoZoom = { id: novoId(), inicio, fim: Math.min(dim.dur, inicio + 2.5), zoom: null, foco: null }
    mudarZooms((l) => [...l, novo])
    setSelecao({ tipo: 'zoom', id: novo.id })
  }

  // ---- Layouts da câmera (faixa "Layouts") ----
  function mudarLayouts(fn: (l: TrechoLayout[]) => TrechoLayout[]): void {
    setAjustes((a) => ({ ...a, layouts: fn(a.layouts) }))
  }

  function mudarLayoutSelecionado(campo: Partial<TrechoLayout>): void {
    if (selLayout) mudarLayouts((l) => l.map((x) => (x.id === selLayout ? { ...x, ...campo } : x)))
  }

  /** O trecho novo começa com a câmera em tela cheia. */
  function adicionarLayout(t: number): void {
    if (!dim) return
    const inicio = Math.min(Math.max(0, t), Math.max(0, dim.dur - 1))
    const novo: TrechoLayout = { id: novoId(), inicio, fim: Math.min(dim.dur, inicio + 3), tipo: 'cheia' }
    mudarLayouts((l) => [...l, novo])
    setSelecao({ tipo: 'layout', id: novo.id })
    setAba('camera')
  }

  function apagarSelecionado(): void {
    if (selArea && !selecao) { setAreas((l) => l.filter((a) => a.id !== selArea)); setSelArea(null); return }
    if (!selecao) return
    if (selecao.tipo === 'zoom') mudarZooms((l) => l.filter((z) => z.id !== selecao.id))
    else if (selecao.tipo === 'layout') mudarLayouts((l) => l.filter((x) => x.id !== selecao.id))
    else if (selecao.tipo === 'acelerado') setAcelerados((l) => l.filter((a) => a.id !== selecao.id))
    else if (selecao.tipo === 'cortado') setCortados((l) => l.filter((c) => c.id !== selecao.id))
    setSelecao(null)
  }

  /** A linha do tempo seleciona tudo pelo mesmo caminho; a área oculta vive em selArea (a prévia desenha as alças dela). */
  function selecionarNaLinha(s: Selecao | null): void {
    if (s?.tipo === 'oculta') { setSelecao(null); setSelArea(s.id); setAba('ocultar'); return }
    setSelecao(s)
    if (s) setSelArea(null)
    // Escolher um trecho de layout abre o editor dele no painel da câmera.
    if (s?.tipo === 'layout') setAba('camera')
  }

  // ---- Cortar um trecho do meio ----
  function cortarTrecho(): void {
    if (!corte) return
    const inicio = Math.min(Math.max(agora, corte.inicio), corte.fim - 0.5)
    const novo: Cortado = { id: novoId(), inicio, fim: Math.min(corte.fim, inicio + 2) }
    setCortados((l) => [...l, novo])
    setSelecao({ tipo: 'cortado', id: novo.id })
  }

  /** Leva o início ou o fim do corte/área selecionado para a agulha (para acertar o quadro exato). */
  function pontaNaAgulha(qual: 'inicio' | 'fim'): void {
    const ajustar = <T extends { id: string; inicio: number; fim: number }>(l: T[], id: string): T[] =>
      l.map((x) => (x.id !== id ? x : qual === 'inicio' ? { ...x, inicio: Math.min(agora, x.fim - 0.2) } : { ...x, fim: Math.max(agora, x.inicio + 0.2) }))
    if (selecao?.tipo === 'cortado') setCortados((l) => ajustar(l, selecao.id))
    else if (selArea) setAreas((l) => ajustar(l, selArea))
  }
  const botoesPonta = (
    <>
      <button className="botao-fantasma pequeno" onClick={() => pontaNaAgulha('inicio')} title="Começa exatamente onde está a agulha">
        <ArrowLeftToLine size={14} /> Início aqui
      </button>
      <button className="botao-fantasma pequeno" onClick={() => pontaNaAgulha('fim')} title="Termina exatamente onde está a agulha">
        <ArrowRightToLine size={14} /> Fim aqui
      </button>
    </>
  )

  // ---- Área oculta: dividir na agulha (para tirar o desfoque só de um pedaço) ----
  function dividirArea(): void {
    const a = areas.find((x) => x.id === selArea)
    if (!a || agora <= a.inicio + 0.2 || agora >= a.fim - 0.2) return
    const segunda = { ...a, id: novoId(), inicio: agora }
    setAreas((l) => l.flatMap((x) => (x.id === a.id ? [{ ...x, fim: agora }, segunda] : [x])))
  }

  /** Ponto fixo de um zoom: começa onde o cursor estava no meio do trecho (ou no centro). */
  function focoInicial(z: TrechoZoom): { x: number; y: number } {
    if (!trilhas || !dim) return { x: 0.5, y: 0.5 }
    const p = trilhas.cursor[Math.min(trilhas.cursor.length - 1, Math.round(((z.inicio + z.fim) / 2) * 60))]
    return p ? { x: p.x / dim.W, y: p.y / dim.H } : { x: 0.5, y: 0.5 }
  }

  function acelerarDigitacao(): void {
    setAcelerados((l) => [...l, ...sugestoesDigitacao.map((r) => ({ ...r, id: novoId(), velocidade: 3 }))])
  }

  // ---- Arrastar legenda, títulos, atalhos e câmera direto na prévia (clique simples = tocar/pausar) ----
  type Alvo = { tipo: 'legenda' } | { tipo: 'texto'; id: string } | { tipo: 'camera'; dx: number; dy: number; trecho: string | null } | { tipo: 'teclas' }
  function alvoNoPonto(fx: number, fy: number, w: number, h: number): Alvo | null {
    // O balão da câmera tem prioridade: dá para pegar em qualquer ponto dele (só quando ele é um balão).
    const noInstante = layoutNoInstante(ajustes.camera, ajustes.layouts, agora)
    if (cameraNoVideo && noInstante.config.tipo === 'canto') {
      const { posicao, tamanho } = noInstante.config
      const r = retanguloCamera({ ...ajustes.camera, x: posicao?.x ?? ajustes.camera.x, y: posicao?.y ?? ajustes.camera.y, tamanho: tamanho ?? ajustes.camera.tamanho }, w, h)
      const px = fx * w, py = fy * h
      if (px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h) {
        return { tipo: 'camera', dx: (r.x + r.w / 2) / w - fx, dy: (r.y + r.h / 2) / h - fy, trecho: noInstante.trecho?.id ?? null }
      }
    }
    const candidatos: { alvo: Alvo; y: number }[] = []
    if (frases && estiloLegenda.ativo) candidatos.push({ alvo: { tipo: 'legenda' }, y: estiloLegenda.posicaoY })
    for (const tx of textos) if (agora >= tx.inicio && agora <= tx.fim) candidatos.push({ alvo: { tipo: 'texto', id: tx.id }, y: tx.posicaoY })
    if (ajustes.teclas.ativo && atalhoEm(atalhos, agora)) {
      candidatos.push({ alvo: { tipo: 'teclas' }, y: ajustes.teclas.posicaoY })
    }
    const alcance = (c: { alvo: Alvo }): number => (c.alvo.tipo === 'teclas' ? Math.max(0.04, alturaTeclas(ajustes.teclas, h, w) / 2) : 0.07)
    const perto = candidatos.filter((c) => Math.abs(c.y - fy) < alcance(c)).sort((a, b) => Math.abs(a.y - fy) - Math.abs(b.y - fy))
    return perto[0]?.alvo ?? null
  }

  function aoApertarPrevia(e: React.PointerEvent<HTMLCanvasElement>): void {
    if (aba === 'ocultar') { editarAreaNaPrevia(e); return }
    // Zoom com ponto fixo selecionado: clicar na prévia escolhe para onde a câmera aponta.
    if (zoomSel?.foco && trilhas && dim) {
      const g = geometria(trilhas, ajustes, agora, dim.W, dim.H, e.currentTarget.width, e.currentTarget.height, cameraNoVideo)
      const p = pontoNaPrevia(e.currentTarget, e)
      const limitar = (v: number): number => Math.min(1, Math.max(0, v))
      mudarZoomSelecionado({ foco: { x: limitar(((p.x - g.x0) / g.k + g.cam.x) / dim.W), y: limitar(((p.y - g.y0) / g.k + g.cam.y) / dim.H) } })
      return
    }
    const c = e.currentTarget
    const r = c.getBoundingClientRect()
    const fx = (ev: { clientX: number }): number => (ev.clientX - r.left) / r.width
    const fy = (ev: { clientY: number }): number => Math.min(0.95, Math.max(0.05, (ev.clientY - r.top) / r.height))
    const alvo = alvoNoPonto(fx(e), fy(e), r.width, r.height)
    const inicio = { x: e.clientX, y: e.clientY }
    let arrastou = false
    c.setPointerCapture(e.pointerId)
    const mover = (ev: PointerEvent): void => {
      if (!alvo || Math.hypot(ev.clientX - inicio.x, ev.clientY - inicio.y) < 3) return
      arrastou = true
      const y = fy(ev)
      if (alvo.tipo === 'camera') {
        const posicao = { x: Math.min(1, Math.max(0, fx(ev) + alvo.dx)), y: Math.min(1, Math.max(0, y + alvo.dy)) }
        if (alvo.trecho) mudarLayouts((l) => l.map((x) => (x.id === alvo.trecho ? { ...x, posicao } : x)))
        else setAjustes((a) => ({ ...a, camera: { ...a.camera, ...posicao } }))
      } else if (alvo.tipo === 'teclas') setAjustes((a) => ({ ...a, teclas: { ...a.teclas, posicaoY: y } }))
      else if (alvo.tipo === 'legenda') setEstiloLegenda({ ...estiloLegenda, posicaoY: y })
      else setTextos((lista) => lista.map((tx) => (tx.id === alvo.id ? { ...tx, posicaoY: y } : tx)))
    }
    const soltar = (ev: PointerEvent): void => {
      c.removeEventListener('pointermove', mover)
      c.removeEventListener('pointerup', soltar)
      c.removeEventListener('pointercancel', soltar)
      if (!arrastou && ev.type === 'pointerup') alternar()
    }
    c.addEventListener('pointermove', mover)
    c.addEventListener('pointerup', soltar)
    c.addEventListener('pointercancel', soltar)
  }

  function aoPassarPrevia(e: React.PointerEvent<HTMLCanvasElement>): void {
    if (e.buttons) return
    if (aba === 'ocultar') {
      const acao = acaoAreaNoPonto(e.currentTarget, pontoNaPrevia(e.currentTarget, e))
      e.currentTarget.style.cursor = acao.tipo === 'canto' ? (acao.canto === 0 || acao.canto === 3 ? 'nwse-resize' : 'nesw-resize')
        : acao.tipo === 'mover' ? 'move' : 'crosshair'
      return
    }
    const r = e.currentTarget.getBoundingClientRect()
    const alvo = alvoNoPonto((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height, r.width, r.height)
    e.currentTarget.style.cursor = !alvo ? 'pointer' : alvo.tipo === 'camera' ? 'move' : 'ns-resize'
  }

  const mudar = <K extends keyof Ajustes>(k: K, valor: Ajustes[K]): void => setAjustes((a) => ({ ...a, [k]: valor }))

  async function gerarLegendas(qual: Idioma): Promise<void> {
    setErroLegendas(null)
    setProgressoLegendas({ etapa: 'audio', fracao: 0 })
    try {
      const novas = await window.api.gerarLegendas(pasta, qual, setProgressoLegendas)
      setPalavrasPorIdioma((p) => ({ ...p, [qual]: novas }))
      setIdioma(qual)
    } catch (e) {
      setErroLegendas(semPrefixoIpc(e))
    } finally {
      setProgressoLegendas(null)
    }
  }

  function editarLegenda(frase: Frase, texto: string): void {
    if (!palavras) return
    const novas = editarFrase(palavras, frase, texto)
    setPalavrasPorIdioma((p) => ({ ...p, [idioma]: novas }))
    void window.api.salvarLegendas(pasta, novas, idioma)
  }

  /** Gera o arquivo final (MP4 ou GIF) com a edição atual e devolve o caminho; lança o erro (ou o cancelamento). */
  async function gerarArquivo(gif: boolean): Promise<string> {
    if (!bruto || !trilhas || !dim || !corte) throw new Error('A gravação ainda está carregando.')
    videoRef.current?.pause()
    setExportado(null)
    setErro(null)
    setProgresso(0)
    abortar.current = new AbortController()
    window.api.avisarExportacao(true)
    const cameraProjeto = projeto?.camera
    const q = QUALIDADES_GIF[qualidadeGif]
    const [largura, altura] = dimensoes(ajustes.formato, gif ? q.lado : RESOLUCOES[resolucao])
    try {
      await Promise.all([carregarFontes(), carregarMarca(), document.fonts.load('600 27px "Inter"')])
      // O exportador (e a biblioteca de vídeo) só carrega na hora de exportar.
      const { exportarVideo } = await import('../lib/exportar')
      const mp4 = await exportarVideo({
        pasta, qual: gif ? 'gif' : 'mp4', video: bruto, W: dim.W, H: dim.H, trilhas, ajustes, largura, altura, pedacos, fps: gif ? q.fps : 60, extras,
        camera: camBruto && cameraProjeto ? { dados: camBruto, tempo: (t: number) => tempoNaCamera(cameraProjeto, t) } : null,
        aoProgredir: setProgresso, sinal: abortar.current.signal
      })
      let caminho: string
      if (gif) caminho = await window.api.salvarGif(pasta, mp4)
      else {
        const srt = frases ? gerarSrt(frases, corte, (t) => tempoSaida(t, pedacos), (t) => !pedacoEm(pedacos, t)) : null
        const volumeMusica = ajustes.musicaMuda ? 0 : ajustes.volumes.musica ?? AJUSTES_PADRAO.volumes.musica!
        const musica = ajustes.musica && volumeMusica > 0 ? { id: ajustes.musica, volume: volumeMusica } : null
        caminho = await window.api.salvarExportacao(pasta, mp4, pedacos, srt, ajustes.volumes, ajustes.voz, musica)
      }
      setExportado(caminho)
      return caminho
    } finally {
      setProgresso(null)
      window.api.avisarExportacao(false)
      // O navegador pode ter "adormecido" o vídeo da prévia durante a exportação: recarrega o quadro.
      const v = videoRef.current
      if (v) { const t = v.currentTime; v.currentTime = t }
    }
  }

  async function exportar(): Promise<void> {
    try {
      await gerarArquivo(formatoArquivo === 'gif')
    } catch (e) {
      if (!abortar.current?.signal.aborted) setErro('Falha ao exportar: ' + semPrefixoIpc(e))
    }
  }

  const nome = projeto ? new Date(projeto.criadoEm).toLocaleString('pt-BR', { dateStyle: 'medium', timeStyle: 'short' }) : ''
  const removido = duracaoRemovida(remover)
  const duracaoFinal = duracaoSaida(pedacos)
  const aceleradoSel = acelerados.find((a) => a.id === selAcelerado) ?? null
  const cortadoSel = selecao?.tipo === 'cortado' ? cortados.find((c) => c.id === selecao.id) ?? null : null
  const areaSel = !selecao && selArea ? areas.find((a) => a.id === selArea) ?? null : null
  const numeroArea = areaSel ? areas.indexOf(areaSel) + 1 : 0
  const qGif = QUALIDADES_GIF[qualidadeGif]
  const dimMp4 = dimensoes(ajustes.formato, RESOLUCOES[resolucao])

  if (erro && !projeto) return <div className="tela"><BarraTitulo /><p className="aviso-erro">{erro}</p></div>

  return (
    <div className="tela">
      <Ceu variante="editor" />
      <BarraTitulo
        flutuante
        esquerda={
          <>
            <button className="botao-fantasma" onClick={aoVoltar}>
              <ArrowLeft size={16} /> Gravações
            </button>
            <span className="nome-projeto">{nome}</span>
            <span className="desfazer-refazer">
              <button className="botao-icone" onClick={desfazer} disabled={!podeDesfazer} aria-label="Desfazer" title="Desfazer (Ctrl+Z)">
                <Undo2 size={16} />
              </button>
              <button className="botao-icone" onClick={refazer} disabled={!podeRefazer} aria-label="Refazer" title="Refazer (Ctrl+Y)">
                <Redo2 size={16} />
              </button>
            </span>
          </>
        }
        centro={
          <div className="centro-barra">
            <div className="segmentado formatos" role="radiogroup" aria-label="Formato do vídeo">
              {FORMATOS.map(({ id, nome: n, uso, Icone }) => (
                <button key={id} role="radio" aria-checked={ajustes.formato === id} className={ajustes.formato === id ? 'ativo' : ''}
                  onClick={() => mudar('formato', id)} title={`${n}: ${uso}`} disabled={progresso !== null}>
                  <Icone size={14} /> {n}
                </button>
              ))}
            </div>
            {ajustes.formato === '9:16' && (
              <button className={'botao-fantasma guia' + (guiaAreaSegura ? ' ligado' : '')} onClick={() => setGuiaAreaSegura((g) => !g)}
                aria-pressed={guiaAreaSegura} title="Mostra onde a interface do Reels/TikTok cobre o vídeo (só na prévia)">
                <ShieldCheck size={14} /> Área segura
              </button>
            )}
          </div>
        }
        direita={
          <div className="ancora-exportar">
            <BotaoPro licenca={licenca} abrir={abrirPro} />
            <button className="botao-brilho" onClick={() => setPainelExportar((p) => !p)} disabled={!trilhas} aria-expanded={painelExportar}>
              <Download size={16} /> Exportar
            </button>
            {painelExportar && (
              <div className="painel-exportar" role="dialog" aria-label="Exportar vídeo">
                <div className="painel-exportar-topo">
                  <strong>Exportar</strong>
                  <button className="botao-icone" onClick={() => setPainelExportar(false)} aria-label="Fechar"><X size={16} /></button>
                </div>
                <div className="segmentado duas" role="radiogroup" aria-label="Tipo de arquivo">
                  {(['mp4', 'gif'] as const).map((f) => (
                    <button key={f} role="radio" aria-checked={formatoArquivo === f} className={formatoArquivo === f ? 'ativo' : ''}
                      onClick={() => { setFormatoArquivo(f); setExportado(null) }} disabled={progresso !== null}>
                      {f === 'mp4' ? 'Vídeo MP4' : 'GIF animado'}
                    </button>
                  ))}
                </div>
                {formatoArquivo === 'mp4' ? (
                  <div className="segmentado" role="radiogroup" aria-label="Resolução">
                    {(Object.keys(RESOLUCOES) as Resolucao[]).map((r) => {
                      const soPro = gratis && r !== '1080p'
                      return (
                        <button key={r} role="radio" aria-checked={resolucao === r} className={(resolucao === r ? 'ativo' : '') + (soPro ? ' so-pro' : '')}
                          title={soPro ? 'Disponível na Luneta Pro' : undefined}
                          onClick={() => (soPro ? abrirPro() : setResolucao(r))} disabled={progresso !== null}>
                          {soPro && <Lock size={11} />}{r}
                        </button>
                      )
                    })}
                  </div>
                ) : (
                  <div className="segmentado" role="radiogroup" aria-label="Qualidade do GIF">
                    {(Object.keys(QUALIDADES_GIF) as QualidadeGif[]).map((q) => (
                      <button key={q} role="radio" aria-checked={qualidadeGif === q} className={qualidadeGif === q ? 'ativo' : ''}
                        onClick={() => setQualidadeGif(q)} disabled={progresso !== null}>{QUALIDADES_GIF[q].nome}</button>
                    ))}
                  </div>
                )}
                {licenca && !licenca.pro && (
                  <p className="aviso-gratis">
                    Versão grátis: até 1080p, com o selo “Feito com Luneta”.{' '}
                    <button className="link-tempo" onClick={abrirPro}>2K, 4K e sem selo na Luneta Pro</button>
                  </p>
                )}
                {formatoArquivo === 'mp4' ? (
                  <p className="painel-info">
                    {dimensoes(ajustes.formato, RESOLUCOES[resolucao]).join(' × ')} · 60 fps · {tempo(duracaoFinal)}
                    {projeto?.audio || projeto?.sistema ? ' · com áudio' : ''}{cameraNoVideo ? ' · câmera' : ''}
                    {frases && estiloLegenda.ativo ? ' · legendas' : ''}
                    {textos.length ? ` · ${textos.length} texto${textos.length > 1 ? 's' : ''}` : ''}
                    {removido > 0 ? ` · ${remover.length} silêncios cortados (−${removido.toFixed(1)} s)` : ''}
                    {acelerados.length ? ` · ${acelerados.length} trecho${acelerados.length > 1 ? 's' : ''} acelerado${acelerados.length > 1 ? 's' : ''}` : ''}
                  </p>
                ) : (
                  <p className="painel-info">
                    {dimensoes(ajustes.formato, qGif.lado).join(' × ')} · {qGif.fps} fps · {tempo(duracaoFinal)} · sem som. Ótimo para README, e-mail e
                    documentação.
                    {duracaoFinal > 30 && <strong className="aviso-gif"> GIFs longos ficam pesados: corte para menos de 30 s.</strong>}
                  </p>
                )}
                {progresso === null ? (
                  <button className="botao-brilho largo" onClick={exportar}>Exportar</button>
                ) : (
                  <>
                    <div className="barra-progresso"><span style={{ width: `${progresso * 100}%` }} /></div>
                    <button className="botao-fantasma largo" onClick={() => abortar.current?.abort()}>
                      Cancelar · {Math.round(progresso * 100)}%
                    </button>
                  </>
                )}
                {exportado && (
                  <button className="botao-fantasma largo sucesso" onClick={() => window.api.mostrarArquivo(exportado)}>
                    <FolderOpen size={16} /> Pronto! Mostrar na pasta
                  </button>
                )}
                {formatoArquivo === 'mp4' && progresso === null && (
                  <PainelLink pasta={pasta} versao={exportado}
                    meta={{ titulo: `Gravação de ${nome}`, duracao: duracaoFinal, largura: dimMp4[0], altura: dimMp4[1] }} />
                )}
                {erro && <p className="aviso-erro inline">{erro}</p>}
              </div>
            )}
          </div>
        }
      />

      <main className="editor">
        <section className="palco" ref={palcoRef}>
          <canvas ref={telaRef} className="previa" onPointerDown={aoApertarPrevia} onPointerMove={aoPassarPrevia} />
          {progresso !== null && (
            <div className="exportando-previa" role="status">
              <strong>Exportando {formatoArquivo === 'gif' ? 'GIF' : 'vídeo'}… {Math.round(progresso * 100)}%</strong>
              <div className="barra-progresso"><span style={{ width: `${progresso * 100}%` }} /></div>
              <span>A prévia volta quando terminar.</span>
            </div>
          )}
          {url && (
            <video
              ref={videoRef}
              src={url}
              muted
              playsInline
              hidden
              onLoadedMetadata={(e) => {
                const v = e.currentTarget
                setDim({ W: v.videoWidth, H: v.videoHeight, dur: v.duration })
                const k = corteSalvo.current
                setCorte(k && k.fim <= v.duration + 0.05 && k.inicio < k.fim ? k : { inicio: 0, fim: v.duration })
                setCarregado(true)
              }}
              onPlay={() => setTocando(true)}
              onPause={() => setTocando(false)}
            />
          )}
          {urlAudio && <audio ref={audioRef} src={urlVozAtual ?? urlAudio} preload="auto" hidden />}
          {urlSistema && <audio ref={sistemaRef} src={urlSistema} preload="auto" hidden />}
          {urlMusica && <audio ref={musicaRef} src={urlMusica} preload="auto" hidden />}
          {urlCamera && <video ref={camRef} src={urlCamera} muted playsInline preload="auto" hidden />}
        </section>

        <Inspetor
          ajustes={ajustes}
          mudar={mudar}
          aba={aba}
          setAba={setAba}
          temTeclas={!!projeto?.teclas}
          celular={!!projeto?.celular}
          zoomsEditados={zoomsEditados !== null}
          aoRefazerZooms={() => { setZoomsEditados(null); setSelecao(null) }}
          fundosPro={
            <PainelFundosPro pro={!gratis} abrirPro={abrirPro} fundo={ajustes.fundo} setFundo={(id) => setAjustes((a) => ({ ...a, fundo: id, margem: Math.max(a.margem, 10) }))}
              cores={ajustes.coresMarca ?? ['#ff6a00', '#ffb800']} setCores={(c) => mudar('coresMarca', c)}
              temImagem={!!fundoImagem} escolherImagem={(a) => void escolherFundoImagem(a)} tirarImagem={() => guardarFundoImagem(null)} />
          }
          marca={<PainelMarca pro={!gratis} marca={marca} setMarca={setMarca} abrirPro={abrirPro} />}
          audio={
            <PainelMusica
              musica={ajustes.musica}
              volume={ajustes.volumes.musica ?? AJUSTES_PADRAO.volumes.musica!}
              muda={ajustes.musicaMuda}
              escolher={(id) => setAjustes((a) => ({ ...a, musica: id, musicaMuda: false }))}
              setVolume={(v) => mudar('volumes', { ...ajustes.volumes, musica: v })}
              setMuda={(m) => mudar('musicaMuda', m)}
              tocandoVideo={tocando}
              pausarVideo={() => videoRef.current?.pause()}
            />
          }
          ocultar={
            <PainelOcultar areas={areas} setAreas={setAreas} selecionada={selArea} selecionar={setSelArea} agora={agora} dur={dim?.dur ?? 0} irPara={pular} />
          }
          legendas={
            <PainelLegendas
              temAudio={!!projeto?.audio || !!projeto?.sistema}
              frases={frases}
              estilo={estiloLegenda}
              setEstilo={setEstiloLegenda}
              progresso={progressoLegendas}
              erro={erroLegendas}
              gerar={gerarLegendas}
              editar={editarLegenda}
              irPara={pular}
              agora={agora}
              idioma={idiomaEfetivo}
              pro={!gratis}
              abrirPro={abrirPro}
              setIdioma={setIdioma}
              idiomasProntos={{ pt: !!palavrasPorIdioma.pt, en: !!palavrasPorIdioma.en }}
              silencio={silencio}
              setSilencio={setSilencio}
              removidos={{ quantidade: remover.length, segundos: removido }}
            />
          }
          camera={
            <PainelCamera
              temCamera={!!projeto?.camera}
              temVoz={!!voz}
              estilo={ajustes.camera}
              pro={!gratis}
              abrirPro={abrirPro}
              setEstilo={(camera) => setAjustes((a) => ({ ...a, camera }))}
              vertical={ajustes.formato === '9:16'}
              trecho={layoutSel}
              mudarTrecho={mudarLayoutSelecionado}
              apagarTrecho={apagarSelecionado}
              fecharTrecho={() => setSelecao(null)}
              adicionarTrecho={() => adicionarLayout(agora)}
            />
          }
          textos={
            <PainelTextos
              textos={textos}
              setTextos={setTextos}
              agora={agora}
              dur={dim?.dur ?? 0}
              irPara={pular}
            />
          }
        />

        <section className="rodape-editor vidro">
          <div className="transporte">
            <button className="botao-play" onClick={alternar} aria-label={tocando ? 'Pausar' : 'Tocar'} title="Tocar/pausar (Espaço)">
              {tocando ? <Pause size={18} fill="currentColor" /> : <Play size={18} fill="currentColor" />}
            </button>
            <span className="tempo"><output ref={relogioRef}>{tempo(agora)}</output> <span>/ {tempo(dim?.dur ?? 0)}</span></span>
            <span className="info-transporte">
              {trilhas?.zooms.length ?? 0} zoom{trilhas?.zooms.length === 1 ? '' : 's'} · {trilhas?.cliques.length ?? 0} cliques
              {removido > 0 && <><Scissors size={13} /> −{removido.toFixed(1)} s de silêncio</>}
            </span>
            <div className="mixer" aria-label="Volume do áudio">
              {projeto?.audio && (
                <Volume rotulo="Microfone" Icone={Mic} valor={ajustes.volumes.microfone}
                  aoMudar={(v) => mudar('volumes', { ...ajustes.volumes, microfone: v })} />
              )}
              {projeto?.audio && (
                <select className="seletor-voz" value={ajustes.voz} onChange={(e) => mudar('voz', e.target.value as ModoVoz)} aria-label="Voz do microfone"
                  title={'Sem ruído: tira ventilador, teclado e barulho do ambiente. Modo aula: também deixa a voz em destaque e o volume por igual. Feito no seu computador.'}>
                  <option value="original">Voz original</option>
                  <option value="limpa">{preparandoVoz && ajustes.voz === 'limpa' ? 'Preparando…' : 'Sem ruído'}</option>
                  <option value="aula">{preparandoVoz && ajustes.voz === 'aula' ? 'Preparando…' : 'Modo aula'}</option>
                </select>
              )}
              {projeto?.sistema && (
                <Volume rotulo={projeto.celular ? 'Som do celular' : 'Som do sistema'} Icone={Volume2} valor={ajustes.volumes.sistema}
                  aoMudar={(v) => mudar('volumes', { ...ajustes.volumes, sistema: v })} />
              )}
            </div>
            <div className="acoes-trecho">
              {zoomSel ? (
                <>
                  <div className="segmentado velocidades" role="radiogroup" aria-label="Tipo deste trecho">
                    <button role="radio" aria-checked={zoomSel.tipo !== 'lupa'} className={zoomSel.tipo !== 'lupa' ? 'ativo' : ''}
                      onClick={() => mudarZoomSelecionado({ tipo: 'zoom' })} title="Aproxima a tela inteira">
                      <ZoomIn size={12} /> Zoom
                    </button>
                    <button role="radio" aria-checked={zoomSel.tipo === 'lupa'} className={zoomSel.tipo === 'lupa' ? 'ativo' : ''}
                      onClick={() => mudarZoomSelecionado({ tipo: 'lupa' })} title="Uma lupa aumenta só o pedaço em volta do cursor, sem mexer a tela">
                      <Search size={12} /> Lupa
                    </button>
                  </div>
                  <div className="segmentado velocidades" role="radiogroup" aria-label="Aproximação deste zoom">
                    {NIVEIS_ZOOM.map((n) => (
                      <button key={String(n)} role="radio" aria-checked={zoomSel.zoom === n} className={zoomSel.zoom === n ? 'ativo' : ''}
                        title={n === null ? `Usa a aproximação geral (${ajustes.zoom.toFixed(1)}×)` : undefined}
                        onClick={() => mudarZoomSelecionado({ zoom: n })}>{n === null ? 'Geral' : `${n}×`}</button>
                    ))}
                  </div>
                  <div className="segmentado velocidades" role="radiogroup" aria-label="Para onde o zoom aponta">
                    <button role="radio" aria-checked={!zoomSel.foco} className={!zoomSel.foco ? 'ativo' : ''}
                      onClick={() => mudarZoomSelecionado({ foco: null })} title="A câmera acompanha o cursor">
                      <MousePointer2 size={12} /> Cursor
                    </button>
                    <button role="radio" aria-checked={!!zoomSel.foco} className={zoomSel.foco ? 'ativo' : ''}
                      onClick={() => !zoomSel.foco && mudarZoomSelecionado({ foco: focoInicial(zoomSel) })} title="Clique na prévia para escolher o ponto">
                      <Crosshair size={12} /> Ponto fixo
                    </button>
                  </div>
                  {zoomSel.tipo !== 'lupa' && (
                    <button className={'botao-alternar' + (zoomSel.instantaneo ? ' ativo' : '')} aria-pressed={!!zoomSel.instantaneo}
                      onClick={() => mudarZoomSelecionado({ instantaneo: !zoomSel.instantaneo })} title="Entra e sai de uma vez, sem a animação">
                      <Zap size={12} /> Instantâneo
                    </button>
                  )}
                  <button className="botao-icone" title="Apagar zoom (Delete)" aria-label="Apagar zoom" onClick={apagarSelecionado}><Trash2 size={15} /></button>
                  <button className="botao-icone" title="Fechar" aria-label="Fechar" onClick={() => setSelecao(null)}><X size={15} /></button>
                </>
              ) : layoutSel ? (
                <>
                  <span className="rotulo-acao"><PictureInPicture2 size={13} /> Layout</span>
                  <div className="segmentado velocidades layouts" role="radiogroup" aria-label="Layout deste trecho">
                    {LAYOUTS.map((l) => (
                      <button key={l.id} role="radio" aria-checked={layoutSel.tipo === l.id} className={layoutSel.tipo === l.id ? 'ativo' : ''}
                        title={l.dica} onClick={() => mudarLayoutSelecionado({ tipo: l.id as TipoLayout })}>{l.nome}</button>
                    ))}
                  </div>
                  <button className="botao-icone" title="Apagar trecho de layout (Delete)" aria-label="Apagar trecho de layout" onClick={apagarSelecionado}><Trash2 size={15} /></button>
                  <button className="botao-icone" title="Fechar" aria-label="Fechar" onClick={() => setSelecao(null)}><X size={15} /></button>
                </>
              ) : aceleradoSel ? (
                <>
                  <span className="rotulo-acao"><FastForward size={13} fill="currentColor" /> Velocidade</span>
                  <div className="segmentado velocidades" role="radiogroup" aria-label="Velocidade do trecho">
                    {VELOCIDADES.map((v) => (
                      <button key={v} role="radio" aria-checked={aceleradoSel.velocidade === v} className={aceleradoSel.velocidade === v ? 'ativo' : ''}
                        onClick={() => setAcelerados((l) => l.map((a) => (a.id === aceleradoSel.id ? { ...a, velocidade: v } : a)))}>{v}×</button>
                    ))}
                  </div>
                  <button className="botao-icone" title="Apagar trecho (Delete)" aria-label="Apagar trecho acelerado" onClick={apagarSelecionado}>
                    <Trash2 size={15} />
                  </button>
                  <button className="botao-icone" title="Fechar" aria-label="Fechar" onClick={() => setSelecao(null)}><X size={15} /></button>
                </>
              ) : cortadoSel ? (
                <>
                  <span className="rotulo-acao"><Scissors size={13} /> Trecho cortado · −{(cortadoSel.fim - cortadoSel.inicio).toFixed(1)} s</span>
                  {botoesPonta}
                  <button className="botao-fantasma pequeno" onClick={apagarSelecionado} title="Devolve o trecho ao vídeo (Delete)">
                    <Undo2 size={14} /> Desfazer corte
                  </button>
                  <button className="botao-icone" title="Fechar" aria-label="Fechar" onClick={() => setSelecao(null)}><X size={15} /></button>
                </>
              ) : areaSel ? (
                <>
                  <span className="rotulo-acao"><EyeOff size={13} /> Área {numeroArea}</span>
                  <div className="segmentado velocidades" role="radiogroup" aria-label="Como ocultar">
                    {MODOS_OCULTAR.map((m) => (
                      <button key={m.id} role="radio" aria-checked={areaSel.modo === m.id} className={areaSel.modo === m.id ? 'ativo' : ''}
                        onClick={() => setAreas((l) => l.map((a) => (a.id === areaSel.id ? { ...a, modo: m.id } : a)))}>{m.nome}</button>
                    ))}
                  </div>
                  <button className="botao-fantasma pequeno" onClick={dividirArea} disabled={agora <= areaSel.inicio + 0.2 || agora >= areaSel.fim - 0.2}
                    title="Divide a área em duas na agulha: depois apague ou encurte o pedaço que não precisa">
                    <Scissors size={14} /> Dividir aqui
                  </button>
                  {botoesPonta}
                  <button className="botao-icone" title="Apagar área (Delete)" aria-label="Apagar área" onClick={apagarSelecionado}><Trash2 size={15} /></button>
                  <button className="botao-icone" title="Fechar" aria-label="Fechar" onClick={() => setSelArea(null)}><X size={15} /></button>
                </>
              ) : (
                <>
                  {sugestoesDigitacao.length > 0 && (
                    <button className="botao-fantasma pequeno" onClick={acelerarDigitacao}
                      title="Acelera (3×) os trechos em que você só estava digitando, sem falar">
                      <Keyboard size={14} /> Acelerar digitação ({sugestoesDigitacao.length})
                    </button>
                  )}
                  <button className="botao-fantasma pequeno" onClick={() => adicionarZoom(agora)} title="Zoom de 2,5 s a partir da agulha; ajuste arrastando na linha do tempo">
                    <ZoomIn size={14} /> Adicionar zoom
                  </button>
                  <button className="botao-fantasma pequeno" onClick={acelerarTrecho} title="Acelera 3 s a partir da agulha; ajuste arrastando na linha do tempo">
                    <FastForward size={14} /> Acelerar trecho
                  </button>
                  <button className="botao-fantasma pequeno" onClick={cortarTrecho} title="Tira 2 s do vídeo a partir da agulha; ajuste arrastando na linha do tempo">
                    <Scissors size={14} /> Cortar trecho
                  </button>
                  <button className="botao-fantasma pequeno" onClick={() => { setAba('ocultar'); setSelArea(null) }}
                    title="Esconde e-mails, nomes e senhas: arraste na prévia sobre o que quer ocultar">
                    <EyeOff size={14} /> Ocultar área
                  </button>
                </>
              )}
            </div>
          </div>
          {url && dim && corte && trilhas && (
            <LinhaDoTempo pasta={pasta} dur={dim.dur} agora={agora} assinarTempo={assinarTempo} corte={corte} aoMudarCorte={setCorte} aoPular={pular}
              zooms={trilhas.zooms} zoomPadrao={ajustes.zoom} cliques={cliquesTempos} marcadores={marcadoresTempos} aoMudarZooms={mudarZooms} aoAdicionarZoom={adicionarZoom}
              layouts={projeto?.camera ? ajustes.layouts : null} aoMudarLayouts={mudarLayouts} aoAdicionarLayout={adicionarLayout} vertical={ajustes.formato === '9:16'}
              frases={frases} removidos={remover} textos={textos}
              acelerados={acelerados} aoMudarAcelerados={setAcelerados} cortados={cortados} aoMudarCortados={setCortados}
              areas={areas} aoMudarAreas={setAreas}
              selecionado={selecao ?? (selArea ? { tipo: 'oculta', id: selArea } : null)} aoSelecionar={selecionarNaLinha} />
          )}
        </section>
      </main>
      {janelaPronta && (
        <JanelaPronta pasta={pasta} previa={telaRef} duracao={duracaoFinal} pronto={!!(bruto && trilhas && dim && corte)}
          gratis={gratis} resolucao={resolucao} progresso={progresso}
          gerarMp4={() => gerarArquivo(false)} cancelarMp4={() => abortar.current?.abort()}
          metaLink={{ titulo: `Gravação de ${nome}`, duracao: duracaoFinal, largura: dimMp4[0], altura: dimMp4[1] }}
          nomeArquivo={projeto ? `Luneta ${new Date(projeto.criadoEm).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).replace(', ', ' ').replace(/\//g, '-').replace(':', 'h')}.mp4` : 'Luneta.mp4'}
          abrirPro={abrirPro} aoFechar={() => setJanelaPronta(false)} />
      )}
    </div>
  )
}
