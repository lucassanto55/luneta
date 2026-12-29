import { app, powerSaveBlocker, screen } from 'electron'
import { spawn, type ChildProcessWithoutNullStreams } from 'child_process'
import { execFileSync } from 'child_process'
import { appendFileSync, copyFileSync, existsSync, linkSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statfsSync, writeFileSync } from 'fs'
import { join } from 'path'
import { performance } from 'perf_hooks'
import { uIOhook, UiohookKey, type UiohookKeyboardEvent, type UiohookMouseEvent } from 'uiohook-napi'
import type { EventoMouse, Projeto } from '../shared/tipos'
import { gravaSomDoCelular, type Celular } from '../shared/aparelhos'
import { CapturaCelular, separarCelular } from './celular'
import { argumentosQualidade, caminhoFfmpeg, escolherEncoder, rodarFfmpeg } from './ffmpeg'
import { mapearSaidas, retanguloFisico } from './telas'

let pastaEscolhida: string | null = null

export function pastaGravacoes(): string {
  if (pastaEscolhida) return pastaEscolhida
  const documentos = app.getPath('documents')
  const nova = join(documentos, 'Luneta')
  // O app se chamava DemoShine: leva as gravações antigas para a pasta nova. Se o Windows
  // não deixar (pasta aberta, OneDrive sincronizando), segue usando a antiga e tenta de novo
  // na próxima vez que o app abrir. A escolha vale para a sessão inteira.
  const antiga = join(documentos, 'DemoShine')
  let base = nova
  if (!existsSync(nova) && existsSync(antiga)) {
    try { renameSync(antiga, nova) } catch { base = antiga }
  }
  pastaEscolhida = join(base, 'Gravações')
  return pastaEscolhida
}

const BOTOES = { 1: 'esquerdo', 2: 'direito', 3: 'meio' } as const
// Tipos de evento do libuiohook: 4 tecla apertada, 5 solta, 7 apertar, 8 soltar, 9 mover, 10 arrastar.
const TIPOS: Partial<Record<number, EventoMouse['tipo']>> = { 7: 'apertar', 8: 'soltar', 9: 'mover', 10: 'mover' }
const TECLA_APERTADA = 4, TECLA_SOLTA = 5

// Teclado. Por privacidade só guardamos o nome de atalhos (com Ctrl, Alt ou Win) e de teclas
// especiais. Letras, números e símbolos digitados viram só "digitou algo" (sem saber o quê),
// então uma senha digitada durante a gravação nunca vai parar no projeto.
const K = UiohookKey
const MODIFICADORES = new Set<number>([K.Ctrl, K.CtrlRight, K.Alt, K.AltRight, K.Shift, K.ShiftRight, K.Meta, K.MetaRight])
const NOMES_ESPECIAIS: Record<number, string> = {
  [K.Escape]: 'Esc', [K.Enter]: 'Enter', [K.Tab]: 'Tab', [K.Delete]: 'Del', [K.PrintScreen]: 'PrtSc',
  [K.F1]: 'F1', [K.F2]: 'F2', [K.F3]: 'F3', [K.F4]: 'F4', [K.F5]: 'F5', [K.F6]: 'F6',
  [K.F7]: 'F7', [K.F8]: 'F8', [K.F9]: 'F9', [K.F10]: 'F10', [K.F11]: 'F11', [K.F12]: 'F12'
}
// Teclas que só aparecem dentro de um atalho (Ctrl+←, Ctrl+Espaço, Alt+Tab...).
const NOMES_EM_ATALHO: Record<number, string> = {
  ...NOMES_ESPECIAIS,
  [K.Space]: 'Espaço', [K.Backspace]: '⌫', [K.ArrowLeft]: '←', [K.ArrowRight]: '→', [K.ArrowUp]: '↑', [K.ArrowDown]: '↓',
  [K.Home]: 'Home', [K.End]: 'End', [K.PageUp]: 'PgUp', [K.PageDown]: 'PgDn', [K.Insert]: 'Ins',
  [K.Comma]: ',', [K.Period]: '.', [K.Minus]: '-', [K.Equal]: '=', [K.Slash]: ';', [K.Semicolon]: 'Ç', // teclado ABNT2
  [K.BracketLeft]: '´', [K.BracketRight]: '[', [K.Quote]: '~', [K.Backslash]: ']', [K.Backquote]: "'",
  [K.NumpadAdd]: '+', [K.NumpadSubtract]: '-'
}
for (const [nome, codigo] of Object.entries(K)) {
  if (/^[A-Z0-9]$/.test(nome)) NOMES_EM_ATALHO[codigo] = nome
}
// Buffer pedido ao microfone. O 1º pacote chega ~1 buffer depois de o som ter sido captado.
const BUFFER_AUDIO_MS = 50

// Salvamento contínuo: durante a gravação, vídeo, câmera e microfone vão para o disco em pedaços
// de 2 s (MP4 fragmentado). Se o PC travar ou faltar luz, o arquivo vale até o último pedaço
// (testado em 18/10 matando o ffmpeg no meio). Ao parar, vira um MP4 comum (cópia, sem
// recodificar). O mouse e as teclas vão para o diário (eventos.jsonl) a cada 2 s, e a marca
// gravando.json diz que a gravação não terminou: ao abrir, a Luneta recupera o que sobrou.
const FRAGMENTADO = ['-movflags', '+frag_keyframe+empty_moov+default_base_moof', '-frag_duration', '2000000']
export const QUADRO_CHAVE_2S = ['-force_key_frames', 'expr:gte(t,n_forced*2)']
// Tela a 60 quadros: com o Intel (QSV), a imagem vai da captura ao codificador sem sair da placa.
// Medido em 21/10 (1080p, 15 s): 58,6 contra 52,1 quadros/s, 20 contra 93 quadros perdidos e
// CPU 30% contra 162% de um núcleo. O codificador converte a cor como o caminho antigo (BT.601,
// faixa limitada; conferido pixel a pixel); o setparams só tira a etiqueta "RGB" da captura.
// Os outros codificadores baixam a imagem para a memória e convertem no processador.
const TELA_NA_PLACA = 'setparams=range=tv:color_primaries=unknown:color_trc=unknown:colorspace=unknown,hwmap=derive_device=qsv,format=qsv,'
const TELA_BAIXADA = 'hwdownload,format=bgra,'
const MARCA = 'gravando.json'
const DIARIO = 'eventos.jsonl'
const SISTEMA_PARCIAL = 'sistema.parcial.webm'
/** Menos que isso livre no disco: não começa a gravar (a gravação usa ~0,5–1 GB a cada 10 min). */
export const ESPACO_MINIMO_BYTES = 1.5 * 1024 ** 3

/** Bytes livres no disco da pasta de gravações (null se o Windows não informar). */
export function espacoLivre(): number | null {
  try {
    const pasta = pastaGravacoes()
    mkdirSync(pasta, { recursive: true })
    const s = statfsSync(pasta)
    return s.bavail * s.bsize
  } catch {
    return null
  }
}

/**
 * Um processo ffmpeg de captura. Cada um tem um ramo que passa só o 1º quadro (ou a 1ª
 * amostra de áudio) por showinfo/ashowinfo: a linha que aparece no log marca o instante em
 * que a captura começou, no mesmo relógio (performance.now) dos eventos do mouse.
 * Esse ramo vai para uma 2ª saída descartada (-f null). Com `nullsink` dentro do filtro,
 * o ffmpeg aborta ("Assertion best_input >= 0 failed").
 */
class Captura {
  readonly processo: ChildProcessWithoutNullStreams
  readonly terminou: Promise<number>
  inicio: number | null = null
  private log = ''
  private comecou: Promise<void>
  private gravando: Promise<void>

  constructor(args: string[], private arquivoLog: string) {
    this.processo = spawn(caminhoFfmpeg(), ['-hide_banner', '-nostats', '-loglevel', 'info', ...args], {
      windowsHide: true
    })
    this.terminou = new Promise((r) => this.processo.on('close', (c) => r(c ?? -1)))
    // Escrever 'q' num ffmpeg que acabou de morrer dá EPIPE; sem este ouvinte o erro derruba o app.
    this.processo.stdin.on('error', () => {})
    let avisar = (): void => {}
    this.comecou = new Promise((r) => (avisar = r))
    let abriu = (): void => {}
    this.gravando = new Promise((r) => (abriu = r))
    let saidaAberta = false
    this.processo.stderr.on('data', (d: Buffer) => {
      if (this.inicio === null && /Parsed_a?showinfo.*n:\s*0\b/.test(d.toString())) {
        this.inicio = performance.now()
        avisar()
      }
      this.log = (this.log + d).slice(-6000)
      if (!saidaAberta && /Output #0/.test(this.log)) { saidaAberta = true; abriu() }
    })
    this.processo.on('close', (c) => { if (c !== 0) this.salvarLog() })
  }

  salvarLog(): void {
    writeFileSync(this.arquivoLog, this.log)
  }

  /** O Windows negou a captura (tela bloqueada ou aviso do sistema na frente). */
  get negado(): boolean {
    return /access denied/i.test(this.log)
  }

  /** Espera a captura começar de verdade. Se o ffmpeg morrer ou travar antes, lança erro. */
  async aguardarInicio(limiteMs = 8000): Promise<void> {
    const r = await Promise.race([
      this.comecou.then(() => 'ok' as const),
      this.terminou.then(() => 'morreu' as const),
      new Promise<'demorou'>((ok) => setTimeout(() => ok('demorou'), limiteMs))
    ])
    if (r === 'ok') return
    if (r === 'demorou') this.processo.kill()
    this.salvarLog()
    if (this.negado) {
      throw new Error('O Windows negou a captura da tela. A tela está bloqueada, desligada ou mostrando um aviso do sistema?')
    }
    // Travou sem erro: é o que acontece com o monitor desligado (o Windows não entrega quadros).
    if (r === 'demorou') throw new Error('A captura da tela não começou. O monitor está desligado ou em descanso? Mexa o mouse e tente de novo.')
    throw new Error(`A captura não começou. Detalhes em ${this.arquivoLog}.`)
  }

  /**
   * Espera o arquivo de saída abrir, isto é, o codificador aceitar os quadros. O marcador do 1º
   * quadro sai antes disso: com a imagem na placa, o codificador ainda pode recusar e o ffmpeg
   * morrer logo depois. Se demorar sem morrer, segue (não é falha).
   */
  async aguardarSaida(limiteMs = 5000): Promise<void> {
    const r = await Promise.race([
      this.gravando.then(() => 'ok' as const),
      this.terminou.then(() => 'morreu' as const),
      new Promise<'demorou'>((ok) => setTimeout(() => ok('demorou'), limiteMs))
    ])
    if (r === 'morreu') {
      this.salvarLog()
      throw new Error(`A captura não começou. Detalhes em ${this.arquivoLog}.`)
    }
  }

  /** Encerra com calma ('q'), para o arquivo ser finalizado direito. */
  async parar(): Promise<number> {
    if (this.processo.exitCode !== null) return this.processo.exitCode
    if (!this.processo.killed && this.processo.stdin.writable) this.processo.stdin.write('q')
    const c = await Promise.race([this.terminou, new Promise<number>((r) => setTimeout(() => r(-2), 8000))])
    if (c === -2) this.processo.kill()
    return c
  }
}

/**
 * Um trecho da gravação: de começar (ou retomar) até pausar (ou parar). Pausar encerra as
 * capturas de verdade (nada é gravado na pausa: nem tela, nem microfone, nem câmera); retomar
 * abre outras, em arquivos .parte2, .parte3... Ao parar, os trechos viram um vídeo só.
 */
interface Trecho {
  sufixo: string
  /** A tela do computador (ffmpeg) ou a do celular (scrcpy). */
  video: Captura | CapturaCelular
  audio: Captura | null
  camera: Captura | null
  /** performance.now ao pausar/parar; null enquanto grava. */
  fim: number | null
}

interface Sessao {
  pasta: string
  microfone: string | null
  nomeCamera: string | null
  /** O som do sistema é gravado pela interface (loopback do Chromium); aqui só lembramos se há. */
  sistema: boolean
  tela: Projeto['tela']
  encoder: string
  outputIdx: number
  /** Só uma área da tela (pixels físicos dentro da saída de vídeo); null = a tela inteira. */
  recorte: Recorte | null
  /** A imagem da tela vai direto da captura ao codificador, sem sair da placa (ver TELA_NA_PLACA). */
  telaNaPlaca: boolean
  /** Gravando o celular pelo cabo (no lugar da tela do computador); null = a tela. */
  celular: CelularGravado | null
  trechos: Trecho[]
  pausada: boolean
  /** Pausar, retomar e parar esperam um ao outro (dois cliques rápidos não se atropelam). */
  fila: Promise<unknown>
  eventos: (EventoMouse & { bruto: number })[]
  teclas: { bruto: number; teclas: string[] }[]
  digitacao: number[]
  /** Marcadores postos durante a gravação (atalho ou botão), para achar o momento depois. */
  marcadores: number[]
  /** Quanto de cada lista já foi para o diário (eventos.jsonl). */
  noDiario: { eventos: number; teclas: number; digitacao: number; marcadores: number }
  diario: ReturnType<typeof setInterval> | null
}

/** O celular que está sendo gravado (vai para a marca e para o projeto). */
type CelularGravado = { serial: string; nome: string; android: string | null }

/** Área escolhida pela pessoa, em pixels físicos a partir do canto da tela. */
interface Recorte { x: number; y: number; w: number; h: number }

/** Área como a interface manda: em pixels da tela (DIP), a partir do canto da tela escolhida (telaId). */
export interface AreaGravacao { telaId: number; x: number; y: number; largura: number; altura: number }

/** O que cada trecho deixa anotado na marca (para juntar ao parar ou ao recuperar). */
interface TrechoInfo {
  sufixo: string
  /** Instante do 1º quadro do vídeo do trecho (performance.now do processo principal). */
  inicio: number
  audioInicio: number | null
  cameraInicio: number | null
  fim: number | null
}

/** O que a marca gravando.json guarda para recuperar uma gravação interrompida. */
interface Marca {
  versao: 2
  criadoEm: string
  tela: Projeto['tela']
  encoder: string
  timeOrigin: number
  microfone: string | null
  nomeCamera: string | null
  sistemaInicioEpoch: number | null
  celular?: CelularGravado | null
  trechos: TrechoInfo[]
  /** Processos ffmpeg: se o app cair, eles podem continuar gravando e são encerrados ao reabrir. */
  pids: number[]
}

let sessao: Sessao | null = null

// Som do sistema: a interface manda pedaços de 1 s enquanto grava. Eles podem chegar antes de a
// sessão existir (a interface começa o som antes da tela); ficam aqui até a pasta ser criada.
let sistemaPendente: Buffer[] = []
let sistemaInicioEpoch: number | null = null

export function marcarInicioSistema(epoch: number): void {
  sistemaPendente = []
  sistemaInicioEpoch = epoch
}

export function guardarPedacoSistema(dados: ArrayBuffer): void {
  const b = Buffer.from(dados)
  if (sessao?.sistema) appendFileSync(join(sessao.pasta, SISTEMA_PARCIAL), b)
  else if (sistemaPendente.length < 30) sistemaPendente.push(b)
}

const infoDoTrecho = (t: Trecho): TrechoInfo => ({
  sufixo: t.sufixo, inicio: t.video.inicio!, audioInicio: t.audio?.inicio ?? null, cameraInicio: t.camera?.inicio ?? null, fim: t.fim
})

function escreverMarca(s: Sessao): void {
  const atual = s.trechos.at(-1)
  const marca: Marca = {
    versao: 2, criadoEm: new Date().toISOString(), tela: s.tela, encoder: s.encoder, timeOrigin: performance.timeOrigin,
    microfone: s.microfone, nomeCamera: s.nomeCamera, sistemaInicioEpoch: s.sistema ? sistemaInicioEpoch : null,
    celular: s.celular, trechos: s.trechos.map(infoDoTrecho),
    pids: s.pausada || !atual ? [] : [atual.video, atual.audio, atual.camera].map((c) => c?.processo.pid).filter((p): p is number => typeof p === 'number')
  }
  writeFileSync(join(s.pasta, MARCA), JSON.stringify(marca))
}

/** Manda para o diário o que entrou desde a última vez (uma linha JSON a cada 2 s). */
function gravarDiario(s: Sessao): void {
  const n = s.noDiario
  const e = s.eventos.slice(n.eventos), k = s.teclas.slice(n.teclas), d = s.digitacao.slice(n.digitacao), m = s.marcadores.slice(n.marcadores)
  if (!e.length && !k.length && !d.length && !m.length) return
  try {
    appendFileSync(join(s.pasta, DIARIO), JSON.stringify({ e, k, d, m }) + '\n')
    s.noDiario = { eventos: s.eventos.length, teclas: s.teclas.length, digitacao: s.digitacao.length, marcadores: s.marcadores.length }
  } catch { /* disco cheio ou pasta sumiu: a gravação segue; tenta de novo em 2 s */ }
}

export function gravando(): boolean {
  return sessao !== null
}

export function pausada(): boolean {
  return sessao?.pausada ?? false
}

/** Tempo gravado até agora, sem as pausas (para o relógio da barrinha). */
export function tempoGravado(): number {
  if (!sessao) return 0
  const agora = performance.now()
  return sessao.trechos.reduce((soma, t) => soma + ((t.fim ?? agora) - (t.video.inicio ?? agora)), 0)
}

/** Capa da gravação (miniatura.jpg), tirada a 1 s do início, para a lista da tela inicial. */
export async function gerarMiniatura(pasta: string): Promise<void> {
  await rodarFfmpeg([
    '-hide_banner', '-loglevel', 'error', '-y', '-ss', '1', '-i', join(pasta, 'gravacao.mp4'),
    '-frames:v', '1', '-vf', 'scale=480:-2', '-q:v', '4', join(pasta, 'miniatura.jpg')
  ])
}

export function novaPasta(): string {
  // Nome no horário local (toISOString daria o horário UTC, 3 h adiantado).
  const d = new Date()
  const dois = (n: number): string => String(n).padStart(2, '0')
  const nome = `${d.getFullYear()}-${dois(d.getMonth() + 1)}-${dois(d.getDate())}_${dois(d.getHours())}-${dois(d.getMinutes())}-${dois(d.getSeconds())}`
  const pasta = join(pastaGravacoes(), nome)
  mkdirSync(pasta, { recursive: true })
  return pasta
}

/** Webcam em 1280×720 a 30 fps (se a câmera não tiver esse modo, cai para o padrão dela). */
async function abrirCamera(nome: string, arquivo: string, log: string, encoder: string): Promise<Captura> {
  const criar = (modo: string[]): Captura => new Captura([
    '-f', 'dshow', '-rtbufsize', '256M', ...modo, '-i', `video=${nome}`,
    '-filter_complex', '[0:v]split[a][b];[b]trim=end_frame=1,showinfo=checksum=0[marca];[a]format=nv12[v]',
    '-map', '[v]', '-c:v', encoder, ...argumentosQualidade(encoder), ...QUADRO_CHAVE_2S,
    ...FRAGMENTADO, '-y', arquivo,
    '-map', '[marca]', '-f', 'null', '-'
  ], log)
  // A câmera pode levar alguns segundos para ligar na primeira vez (vimos 4 s); por isso o limite maior.
  const preferida = criar(['-video_size', '1280x720', '-framerate', '30'])
  try {
    await preferida.aguardarInicio(15000)
    return preferida
  } catch {
    const padrao = criar([])
    await padrao.aguardarInicio(15000)
    return padrao
  }
}

/** Abre as capturas de um trecho (microfone, câmera e tela) e espera todas começarem. */
async function abrirTrecho(
  o: { pasta: string; microfone: string | null; nomeCamera: string | null; encoder: string; outputIdx: number; recorte: Recorte | null; telaNaPlaca: boolean; celular: CelularGravado | null },
  sufixo: string
): Promise<Trecho> {
  const { pasta, microfone, nomeCamera, encoder, outputIdx, recorte } = o
  const area = recorte ? `:offset_x=${recorte.x}:offset_y=${recorte.y}:video_size=${recorte.w}x${recorte.h}` : ''
  // O microfone abre primeiro: ele demora mais (~0,7 s) e assim não perde o começo.
  const audio = microfone
    ? new Captura([
        '-f', 'dshow', '-audio_buffer_size', String(BUFFER_AUDIO_MS), '-i', `audio=${microfone}`,
        '-filter_complex', '[0:a]asplit[a][b];[b]atrim=end_sample=1,ashowinfo[marca]',
        '-map', '[a]', '-c:a', 'aac', '-b:a', '160k', ...FRAGMENTADO, '-y', join(pasta, `audio${sufixo}.m4a`),
        '-map', '[marca]', '-f', 'null', '-'
      ], join(pasta, 'ffmpeg-audio-erro.log'))
    : null

  // A câmera abre antes da tela e a gravação só começa quando ela estiver pronta.
  let camera: Captura | null = null
  if (nomeCamera) {
    try {
      camera = await abrirCamera(nomeCamera, join(pasta, `camera${sufixo}.mp4`), join(pasta, 'ffmpeg-camera-erro.log'), encoder)
    } catch {
      await audio?.parar()
      throw new Error(`A câmera "${nomeCamera}" não abriu. Ela está sendo usada por outro programa?`)
    }
  }

  // Celular: a tela vem dele (scrcpy), com o som dele junto no mesmo arquivo.
  if (o.celular) {
    let cel: CapturaCelular | null = null
    try {
      cel = new CapturaCelular(o.celular.serial, join(pasta, `celular${sufixo}.mkv`), gravaSomDoCelular(o.celular.android), join(pasta, 'scrcpy-erro.log'))
      await cel.aguardarInicio()
      if (audio) {
        await audio.aguardarInicio().catch(() => {
          throw new Error(`O microfone "${microfone}" não abriu. Escolha outro ou grave sem áudio.`)
        })
      }
    } catch (e) {
      await Promise.all([cel?.parar(), audio?.parar(), camera?.parar()])
      throw e
    }
    return { sufixo, video: cel, audio, camera, fim: null }
  }

  const abrirTela = (naPlaca: boolean): Captura => new Captura([
    '-filter_complex',
    `ddagrab=output_idx=${outputIdx}:framerate=60:draw_mouse=0${area},${naPlaca ? TELA_NA_PLACA : TELA_BAIXADA}split[a][b];` +
      `[b]trim=end_frame=1,showinfo=checksum=0[marca];[a]${naPlaca ? 'null' : 'format=nv12'}[v]`,
    '-map', '[v]', '-c:v', encoder, ...argumentosQualidade(encoder), ...QUADRO_CHAVE_2S,
    ...FRAGMENTADO, '-y', join(pasta, `gravacao${sufixo}.mp4`),
    '-map', '[marca]', '-f', 'null', '-'
  ], join(pasta, 'ffmpeg-erro.log'))
  let video = abrirTela(o.telaNaPlaca)

  try {
    try {
      await video.aguardarInicio()
      if (o.telaNaPlaca) await video.aguardarSaida()
    } catch (e) {
      // A placa recusou (ex.: monitor ligado na NVIDIA e codificador no Intel): grava baixando
      // a imagem, como antes, e não tenta mais nesta gravação. Tela bloqueada ou monitor em
      // descanso não são culpa da placa: o erro segue.
      if (!o.telaNaPlaca || video.processo.exitCode === null || video.negado) throw e
      o.telaNaPlaca = false
      video = abrirTela(false)
      await video.aguardarInicio()
    }
    if (audio) {
      await audio.aguardarInicio().catch(() => {
        throw new Error(`O microfone "${microfone}" não abriu. Escolha outro ou grave sem áudio.`)
      })
    }
  } catch (e) {
    await Promise.all([video.parar(), audio?.parar(), camera?.parar()])
    throw e
  }
  return { sufixo, video, audio, camera, fim: null }
}

/**
 * Área escolhida (DIP) → pixels físicos dentro da tela, com largura e altura pares (o H.264
 * exige) e sem sair da tela. Áreas minúsculas viram pelo menos 160×90.
 */
function recorteFisico(display: Electron.Display, tela: { x: number; y: number; largura: number; altura: number }, a: AreaGravacao): Recorte {
  const r = screen.dipToScreenRect(null, { x: display.bounds.x + a.x, y: display.bounds.y + a.y, width: a.largura, height: a.altura })
  const par = (n: number): number => Math.max(2, Math.floor(n / 2) * 2)
  const w = par(Math.min(Math.max(r.width, 160), tela.largura)), h = par(Math.min(Math.max(r.height, 90), tela.altura))
  const x = Math.min(Math.max(r.x - tela.x, 0), tela.largura - w), y = Math.min(Math.max(r.y - tela.y, 0), tela.altura - h)
  return { x: Math.round(x), y: Math.round(y), w, h }
}

function verificarEspaco(): void {
  const livre = espacoLivre()
  if (livre !== null && livre < ESPACO_MINIMO_BYTES) {
    throw new Error(`O disco está quase cheio (${(livre / 1024 ** 3).toFixed(1).replace('.', ',')} GB livres). Libere pelo menos 2 GB para gravar: a Luneta usa cerca de 0,5 a 1 GB a cada 10 minutos.`)
  }
}

export async function iniciarGravacao(
  microfone: string | null, nomeCamera: string | null = null, sistema = false, area: AreaGravacao | null = null, celular: Celular | null = null
): Promise<void> {
  if (sessao) throw new Error('Já existe uma gravação em andamento.')
  verificarEspaco()
  if (celular) return iniciarGravacaoCelular(microfone, nomeCamera, celular)

  // Grava a tela onde o mouse está (normalmente a que a pessoa está usando); com uma área
  // escolhida, a tela onde ela foi escolhida.
  const display = (area && screen.getAllDisplays().find((d) => d.id === area.telaId)) || screen.getDisplayNearestPoint(screen.getCursorScreenPoint())
  const [encoder, saidas] = await Promise.all([escolherEncoder(), mapearSaidas()])
  const outputIdx = saidas.get(display.id)
  if (outputIdx === undefined) throw new Error('Não consegui identificar esta tela para gravar.')
  const telaInteira = retanguloFisico(display)
  const recorte = area ? recorteFisico(display, telaInteira, area) : null
  const pasta = novaPasta()

  const s: Sessao = {
    pasta, microfone, nomeCamera, sistema, encoder, outputIdx, recorte, telaNaPlaca: encoder === 'h264_qsv', celular: null,
    tela: recorte ? { x: telaInteira.x + recorte.x, y: telaInteira.y + recorte.y, largura: recorte.w, altura: recorte.h } : telaInteira, trechos: [], pausada: false, fila: Promise.resolve(),
    eventos: [], teclas: [], digitacao: [], marcadores: [], noDiario: { eventos: 0, teclas: 0, digitacao: 0, marcadores: 0 }, diario: null
  }
  const apertadas = new Set<number>() // segurar uma tecla repete o evento; só vale o 1º

  // Usa o evento genérico 'input' porque o uiohook-napi não repassa o tipo 10
  // (mouse arrastado com botão apertado) como 'mousemove': arrastos se perderiam.
  uIOhook.removeAllListeners()
  uIOhook.on('input', (e) => {
    if (e.type === TECLA_APERTADA || e.type === TECLA_SOLTA) {
      const k = e as UiohookKeyboardEvent
      if (e.type === TECLA_SOLTA) { apertadas.delete(k.keycode); return }
      if (apertadas.has(k.keycode)) return
      apertadas.add(k.keycode)
      // Na pausa nada é anotado (nem o que a pessoa digita).
      if (MODIFICADORES.has(k.keycode) || s.pausada) return
      const bruto = performance.now()
      // AltGr (Ctrl+Alt no Windows) digita símbolos como / e ?: é digitação, não atalho.
      const altGr = apertadas.has(K.AltRight)
      const atalho = !altGr && (k.ctrlKey || k.altKey || k.metaKey)
      const nome = atalho ? NOMES_EM_ATALHO[k.keycode] : NOMES_ESPECIAIS[k.keycode]
      if (nome) {
        const mods = [k.ctrlKey && !altGr && 'Ctrl', k.altKey && !altGr && 'Alt', k.metaKey && 'Win', k.shiftKey && 'Shift'].filter(Boolean) as string[]
        s.teclas.push({ bruto, teclas: [...mods, nome] })
      } else s.digitacao.push(bruto)
      return
    }
    const tipo = TIPOS[e.type]
    if (!tipo || s.pausada) return
    const m = e as UiohookMouseEvent
    const x = m.x - s.tela.x, y = m.y - s.tela.y
    const bruto = performance.now()
    if (tipo === 'mover') s.eventos.push({ t: 0, bruto, tipo, x, y })
    else {
      const botao = BOTOES[m.button as 1 | 2 | 3]
      if (botao) s.eventos.push({ t: 0, bruto, tipo, botao, x, y })
    }
  })
  uIOhook.start()

  // Posição inicial, mesmo que o mouse não se mexa.
  const p = screen.dipToScreenPoint(screen.getCursorScreenPoint())
  s.eventos.push({ t: 0, bruto: performance.now(), tipo: 'mover', x: p.x - s.tela.x, y: p.y - s.tela.y })

  try {
    s.trechos.push(await abrirTrecho(s, ''))
  } catch (e) {
    uIOhook.stop()
    uIOhook.removeAllListeners()
    throw e
  }
  sessao = s
  escreverMarca(s)
  if (sistema && sistemaPendente.length) appendFileSync(join(pasta, SISTEMA_PARCIAL), Buffer.concat(sistemaPendente))
  sistemaPendente = []
  s.diario = setInterval(() => gravarDiario(s), 2000)
  // Gravação longa sem mexer no mouse (aula falada em cima de um slide): sem isto o Windows apaga
  // o monitor ou dorme no meio, e a captura da tela para.
  bloqueioDescanso = powerSaveBlocker.start('prevent-display-sleep')
}

/**
 * Gravar o celular: a tela e o som vêm dele; microfone e câmera do computador, como sempre. Não
 * há mouse nem teclado (o dedo no celular não é gravado), então não há zoom automático nem
 * cursor. O tamanho do vídeo só é conhecido ao parar.
 */
async function iniciarGravacaoCelular(microfone: string | null, nomeCamera: string | null, c: Celular): Promise<void> {
  const encoder = await escolherEncoder()
  const pasta = novaPasta()
  const s: Sessao = {
    pasta, microfone, nomeCamera, sistema: false, encoder, outputIdx: -1, recorte: null, telaNaPlaca: false,
    celular: { serial: c.serial, nome: c.nome, android: c.android ?? null },
    tela: { x: 0, y: 0, largura: 0, altura: 0 }, trechos: [], pausada: false, fila: Promise.resolve(),
    eventos: [], teclas: [], digitacao: [], marcadores: [], noDiario: { eventos: 0, teclas: 0, digitacao: 0, marcadores: 0 }, diario: null
  }
  s.trechos.push(await abrirTrecho(s, ''))
  sessao = s
  sistemaPendente = []
  escreverMarca(s)
  s.diario = setInterval(() => gravarDiario(s), 2000)
  bloqueioDescanso = powerSaveBlocker.start('prevent-display-sleep')
}

/** Pausa: encerra as capturas do trecho atual. Devolve false se não havia o que pausar. */
export function pausarGravacao(): Promise<boolean> {
  const s = sessao
  if (!s) return Promise.resolve(false)
  const vez = s.fila.then(async () => {
    if (sessao !== s || s.pausada) return false
    const t = s.trechos.at(-1)!
    s.pausada = true
    t.fim = performance.now()
    await Promise.all([t.video.parar(), t.audio?.parar(), t.camera?.parar()])
    escreverMarca(s)
    gravarDiario(s)
    return true
  })
  s.fila = vez.catch(() => {})
  return vez
}

/** Retoma: abre capturas novas (trecho .parteN). Se não abrirem, continua pausada e avisa. */
export function retomarGravacao(): Promise<boolean> {
  const s = sessao
  if (!s) return Promise.resolve(false)
  const vez = s.fila.then(async () => {
    if (sessao !== s || !s.pausada) return false
    verificarEspaco()
    s.trechos.push(await abrirTrecho(s, `.parte${s.trechos.length + 1}`))
    s.pausada = false
    escreverMarca(s)
    return true
  })
  s.fila = vez.catch(() => {})
  return vez
}

/** Gravando o celular e o scrcpy terminou sozinho (cabo solto, celular travou ou desligou). */
export function celularCaiu(): boolean {
  const atual = sessao?.trechos.at(-1)
  return !!sessao?.celular && !sessao.pausada && !!atual && atual.fim === null && atual.video.processo.exitCode !== null
}

/** Marcador: um ponto na linha do tempo para achar este momento ao editar. */
export function marcarMomento(): boolean {
  if (!sessao || sessao.pausada) return false
  sessao.marcadores.push(performance.now())
  return true
}

let bloqueioDescanso: number | null = null
function liberarDescanso(): void {
  if (bloqueioDescanso !== null && powerSaveBlocker.isStarted(bloqueioDescanso)) powerSaveBlocker.stop(bloqueioDescanso)
  bloqueioDescanso = null
}

type SomSistema = { dados: ArrayBuffer; inicioEpoch: number } | null

/** O que é preciso para montar a gravação final, venha de uma que parou ou de uma recuperada. */
interface DadosGravacao {
  tela: Projeto['tela']
  encoder: string
  timeOrigin: number
  microfone: string | null
  nomeCamera: string | null
  sistemaInicioEpoch: number | null
  celular?: CelularGravado | null
  trechos: TrechoInfo[]
  eventos: (EventoMouse & { bruto: number })[]
  teclas: { bruto: number; teclas: string[] }[]
  digitacao: number[]
  marcadores: number[]
}

/**
 * Transforma o MP4 fragmentado da gravação num MP4 comum, com o índice no começo (abre e pula
 * para qualquer ponto na hora). É só cópia: segundos mesmo em gravações longas. Se der errado,
 * o fragmentado continua lá e funciona do mesmo jeito.
 */
async function finalizarMp4(arquivo: string): Promise<boolean> {
  if (!existsSync(arquivo)) return false
  const temporario = arquivo.replace(/(\.\w+)$/, '.finalizando$1')
  const { codigo } = await rodarFfmpeg(['-hide_banner', '-loglevel', 'error', '-y', '-i', arquivo, '-c', 'copy', '-movflags', '+faststart', temporario])
  if (codigo === 0 && existsSync(temporario)) {
    renameSync(temporario, arquivo)
    return true
  }
  rmSync(temporario, { force: true })
  return false
}

export async function duracaoDoArquivo(arquivo: string): Promise<number | null> {
  const { saida } = await rodarFfmpeg(['-hide_banner', '-i', arquivo])
  const m = /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(saida)
  return m ? Math.round((+m[1] * 3600 + +m[2] * 60 + +m[3]) * 1000) / 1000 : null
}

/** Junta arquivos (mesmo formato, cada um começando num quadro-chave) sem recodificar. */
async function juntarCopiando(pasta: string, partes: string[], destino: string): Promise<boolean> {
  const lista = join(pasta, 'partes.txt')
  writeFileSync(lista, partes.map((p) => `file '${p.replace(/'/g, "'\\''")}'`).join('\n'))
  const temporario = destino.replace(/(\.\w+)$/, '.juntando$1')
  const { codigo } = await rodarFfmpeg(['-hide_banner', '-loglevel', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', lista, '-c', 'copy', '-movflags', '+faststart', temporario])
  rmSync(lista, { force: true })
  if (codigo !== 0 || !existsSync(temporario)) { rmSync(temporario, { force: true }); return false }
  for (const p of partes) if (p !== destino) apagarNoFim(p)
  renameSync(temporario, destino)
  return true
}

/** Largura e altura do vídeo de um arquivo (lidas do ffmpeg), ou null. */
export async function tamanhoDoVideo(arquivo: string): Promise<{ largura: number; altura: number } | null> {
  const { saida } = await rodarFfmpeg(['-hide_banner', '-i', arquivo])
  const m = /Stream #\d+:\d+.*Video:.*?\b(\d{2,5})x(\d{2,5})\b/.exec(saida)
  return m ? { largura: +m[1], altura: +m[2] } : null
}

/**
 * Junta o som de cada trecho (`<nome><sufixo>.m4a`) num `<nome>.m4a` só, alinhado ao vídeo final.
 * `atrasoMs` diz em que ponto do trecho o som dele começa (null: esse trecho não tem som). Um
 * trecho: o arquivo fica como está e o atraso vai no projeto. Vários: cada pedaço é alinhado ao
 * seu trecho (silêncio onde faltou) e todos viram um arquivo que começa junto com o vídeo.
 * Devolve o atraso a anotar no projeto (ms), ou null se não há som.
 */
async function juntarSons(
  pasta: string, validos: (TrechoInfo & { dur: number })[], nome: string, atrasoMs: (t: TrechoInfo) => number | null
): Promise<number | null> {
  const arquivo = (t: TrechoInfo): string => join(pasta, `${nome}${t.sufixo}.m4a`)
  const tem = (t: TrechoInfo): boolean => atrasoMs(t) !== null && existsSync(arquivo(t))
  const comSom = validos.filter(tem)
  for (const t of comSom) await finalizarMp4(arquivo(t))
  if (validos.length === 1 && comSom.length === 1) {
    const t = comSom[0]
    if (t.sufixo !== '') { ligar(arquivo(t), join(pasta, `${nome}.m4a`)); apagarNoFim(arquivo(t)) }
    return Math.round(atrasoMs(t)!)
  }
  if (!comSom.length) return null
  const entradas: string[] = [], filtros: string[] = []
  validos.forEach((t, i) => {
    if (tem(t)) entradas.push('-i', arquivo(t))
    else entradas.push('-f', 'lavfi', '-t', String(t.dur), '-i', 'anullsrc=r=48000:cl=stereo')
    const atraso = tem(t) ? atrasoMs(t)! / 1000 : 0
    const alinhar = atraso >= 0 ? `adelay=${Math.round(atraso * 1000)}:all=1` : `atrim=start=${(-atraso).toFixed(3)},asetpts=PTS-STARTPTS`
    filtros.push(`[${i}:a]${alinhar},aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,apad,atrim=end=${t.dur.toFixed(3)},asetpts=PTS-STARTPTS[a${i}]`)
  })
  const temporario = join(pasta, `${nome}.juntando.m4a`)
  const { codigo } = await rodarFfmpeg([
    '-hide_banner', '-loglevel', 'error', '-y', ...entradas,
    '-filter_complex', `${filtros.join(';')};${validos.map((_, i) => `[a${i}]`).join('')}concat=n=${validos.length}:v=0:a=1[a]`,
    '-map', '[a]', '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', temporario
  ])
  if (codigo !== 0 || !existsSync(temporario)) { rmSync(temporario, { force: true }); return null }
  for (const t of validos) if (t.sufixo !== '') apagarNoFim(arquivo(t))
  renameSync(temporario, join(pasta, `${nome}.m4a`))
  return 0
}

/**
 * Junta trechos de tamanhos diferentes recodificando, todos no tamanho `alvo` (cada um cabe inteiro,
 * com faixas pretas onde sobrar). Só para o celular girado no meio de uma pausa.
 */
async function juntarRecodificando(partes: string[], destino: string, alvo: { largura: number; altura: number }, encoder: string): Promise<boolean> {
  const { largura: w, altura: h } = alvo
  const entradas = partes.flatMap((p) => ['-i', p])
  const filtros = partes.map((_, i) => `[${i}:v]scale=${w}:${h}:force_original_aspect_ratio=decrease,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2,setsar=1,format=nv12[v${i}]`)
  const temporario = destino.replace(/(\.\w+)$/, '.juntando$1')
  const { codigo } = await rodarFfmpeg([
    '-hide_banner', '-loglevel', 'error', '-y', ...entradas,
    '-filter_complex', `${filtros.join(';')};${partes.map((_, i) => `[v${i}]`).join('')}concat=n=${partes.length}:v=1:a=0[v]`,
    '-map', '[v]', '-c:v', encoder, ...argumentosQualidade(encoder), '-movflags', '+faststart', temporario
  ])
  if (codigo !== 0 || !existsSync(temporario)) { rmSync(temporario, { force: true }); return false }
  for (const p of partes) if (p !== destino) apagarNoFim(p)
  renameSync(temporario, destino)
  return true
}

/**
 * Câmera de uma gravação com pausas, num arquivo só que anda junto com o vídeo final: de cada trecho
 * entra só o pedaço que corresponde ao vídeo dele (a câmera abre um pouco antes da tela), e onde a
 * câmera faltou entra preto (o mapa de trechos esconde o balão ali). Antes, juntada por cópia, a
 * câmera tinha de pular a cada emenda e, tocando, o pulo levava de 1 a 3 s com o vídeo grande do
 * celular: o balão piscava (24/10). Recodifica uma vez, ao parar (720p, rápido).
 */
async function alinharCamera(
  pasta: string, validos: (TrechoInfo & { dur: number })[], prontas: TrechoInfo[], durCamera: Map<string, number>, encoder: string
): Promise<Set<string> | null> {
  // Só vale o trecho em que a câmera ainda tem imagem depois de o vídeo dele começar: se ela parou
  // antes, o corte não deixa quadro nenhum e a emenda sairia mais curta (achado do Codex, 24/10).
  const comCamera = prontas.filter((t) => (durCamera.get(t.sufixo) ?? 0) > (t.inicio - t.cameraInicio!) / 1000 + 0.1)
  if (!comCamera.length) return null
  const primeira = join(pasta, `camera${comCamera[0].sufixo}.mp4`)
  const tam = await tamanhoDoVideo(primeira)
  if (!tam) return null
  const { largura: w, altura: h } = tam
  const entradas: string[] = [], filtros: string[] = []
  let k = 0
  validos.forEach((t, i) => {
    const s = t.dur.toFixed(3)
    if (!comCamera.includes(t)) { filtros.push(`color=c=black:s=${w}x${h}:r=30:d=${s},format=nv12[c${i}]`); return }
    entradas.push('-i', join(pasta, `camera${t.sufixo}.mp4`))
    // Quanto a câmera começou antes do vídeo do trecho (s); negativo: começou depois.
    const antes = (t.inicio - t.cameraInicio!) / 1000
    const inicio = antes >= 0 ? `trim=start=${antes.toFixed(3)},setpts=PTS-STARTPTS` : `setpts=PTS-STARTPTS,tpad=start_mode=clone:start_duration=${(-antes).toFixed(3)}`
    filtros.push(`[${k++}:v]${inicio},fps=30,scale=${w}:${h},setsar=1,format=nv12,tpad=stop_mode=clone:stop_duration=${s},trim=duration=${s},setpts=PTS-STARTPTS[c${i}]`)
  })
  const temporario = join(pasta, 'camera.alinhando.mp4')
  const { codigo } = await rodarFfmpeg([
    '-hide_banner', '-loglevel', 'error', '-y', ...entradas,
    '-filter_complex', `${filtros.join(';')};${validos.map((_, i) => `[c${i}]`).join('')}concat=n=${validos.length}:v=1:a=0[v]`,
    '-map', '[v]', '-c:v', encoder, ...argumentosQualidade(encoder), ...QUADRO_CHAVE_2S, '-movflags', '+faststart', temporario
  ])
  // Confere: a câmera montada tem de durar o mesmo que o vídeo; senão fica a junção por cópia.
  const total = validos.reduce((soma, t) => soma + t.dur, 0)
  const saiu = codigo === 0 && existsSync(temporario) ? await duracaoDoArquivo(temporario) : null
  if (saiu === null || Math.abs(saiu - total) > 0.3) { rmSync(temporario, { force: true }); return null }
  for (const t of prontas) if (t.sufixo !== '') apagarNoFim(join(pasta, `camera${t.sufixo}.mp4`))
  renameSync(temporario, join(pasta, 'camera.mp4'))
  return new Set(comCamera.map((t) => t.sufixo))
}

/**
 * A montagem pode ser interrompida no meio (o app fechado à força, o PC desligado) e rodar de novo
 * ao reabrir. Para dar o mesmo resultado, nada que ela usa como fonte é apagado antes do fim: os
 * pedaços vão para esta lista e só somem depois do projeto.json gravado. Antes de 24/10 eles eram
 * apagados na hora, e uma 2ª montagem já não achava a 2ª parte de uma gravação com pausa (o vídeo
 * ficava inteiro, mas o som e a câmera só da 1ª parte).
 */
const pendentes: string[] = []
function apagarNoFim(arquivo: string): void {
  pendentes.push(arquivo)
}

/** Cópia sem gastar espaço (outro nome para o mesmo arquivo); se o disco não deixar, copia. */
function ligar(de: string, para: string): void {
  rmSync(para, { force: true })
  try { linkSync(de, para) } catch {
    // Disco sem ligações (pendrive, HD externo): copia com outro nome e só renomeia no fim, para uma
    // cópia interrompida no meio nunca passar por inteira (achado do Codex, 24/10).
    copyFileSync(de, para + '.copiando')
    renameSync(para + '.copiando', para)
  }
}

/**
 * Gravação com pausas: os arquivos do 1º trecho (gravacao.mp4, audio.m4a...) têm o mesmo nome do
 * resultado e seriam substituídos por ele. Guarda o original como .trecho1 antes; se a montagem
 * anterior parou no meio, devolve o original ao lugar.
 */
const BASES = ['gravacao.mp4', 'audio.m4a', 'camera.mp4', 'celular-som.m4a']
function guardarPrimeiroTrecho(pasta: string): void {
  for (const base of BASES) {
    const arq = join(pasta, base), copia = join(pasta, base.replace(/(\.\w+)$/, '.trecho1$1'))
    if (existsSync(copia)) ligar(copia, arq)
    else if (existsSync(arq)) ligar(arq, copia)
    if (existsSync(copia)) apagarNoFim(copia)
  }
}

/** Depois do projeto.json gravado: apaga os pedaços e as sobras de uma montagem interrompida. */
function apagarPendentes(pasta: string): void {
  for (const f of pendentes.splice(0)) rmSync(f, { force: true })
  for (const f of readdirSync(pasta)) {
    if (/\.(juntando|finalizando|separando|alinhando)\.\w+$|\.copiando$|^partes\.txt$/.test(f)) rmSync(join(pasta, f), { force: true })
  }
}

function limparArquivosDeGravacao(pasta: string): void {
  for (const f of [MARCA, DIARIO, SISTEMA_PARCIAL]) rmSync(join(pasta, f), { force: true })
}

/**
 * Monta a gravação final a partir dos trechos: um vídeo só (cópia), o microfone num arquivo só
 * alinhado ao vídeo (recodificado, rápido), a câmera junta com o mapa de onde cada trecho começa,
 * e o mouse, as teclas e os marcadores no tempo do vídeo final (as pausas somem).
 */
/**
 * Uma montagem de cada vez: elas dividem a lista de pendentes, e uma recuperação que demora pode
 * coincidir com uma gravação nova que acabou de parar (achado do Codex, 24/10).
 */
let filaDeMontagem: Promise<unknown> = Promise.resolve()
function montarGravacao(pasta: string, d: DadosGravacao, recuperada = false): Promise<Projeto | null> {
  const vez = filaDeMontagem.then(() => montarAgora(pasta, d, recuperada))
  filaDeMontagem = vez.catch(() => {})
  return vez
}

async function montarAgora(pasta: string, d: DadosGravacao, recuperada: boolean): Promise<Projeto | null> {
  pendentes.length = 0
  if (d.trechos.length > 1) guardarPrimeiroTrecho(pasta)
  // 1. Vídeo de cada trecho: vira MP4 comum; trechos que não se salvaram ficam de fora.
  // Celular: antes, o .mkv do scrcpy se separa em vídeo (gravacao.mp4) e som (celular-som.m4a).
  const validos: (TrechoInfo & { dur: number })[] = []
  let tamanhoCelular: { largura: number; altura: number } | null = null
  const tamanhos = new Map<string, { largura: number; altura: number } | null>()
  for (const t of d.trechos) {
    const arq = join(pasta, `gravacao${t.sufixo}.mp4`)
    if (d.celular) {
      const sep = await separarCelular(pasta, t.sufixo)
      if (sep) apagarNoFim(join(pasta, `celular${t.sufixo}.mkv`))
      const tam = sep ? { largura: sep.largura, altura: sep.altura } : existsSync(arq) ? await tamanhoDoVideo(arq) : null
      tamanhos.set(t.sufixo, tam)
      tamanhoCelular ??= tam
    }
    if (!(await finalizarMp4(arq))) continue
    const dur = (await duracaoDoArquivo(arq)) ?? Math.max(0, ((t.fim ?? t.inicio) - t.inicio) / 1000)
    if (dur > 0.05) validos.push({ ...t, dur })
  }
  if (!validos.length) return null
  const base: number[] = []
  validos.reduce((soma, t, i) => { base[i] = soma; return soma + t.dur }, 0)
  const duracao = validos.reduce((s, t) => s + t.dur, 0)
  // Celular girado durante a pausa: os trechos têm tamanhos diferentes e não dá para juntar por
  // cópia. Aí todos são recodificados no tamanho do primeiro (o resto vira faixa do fundo).
  const tamanhoDe = (t: TrechoInfo): string => JSON.stringify(tamanhos.get(t.sufixo) ?? null)
  const girou = !!d.celular && tamanhoCelular !== null && validos.some((t) => tamanhoDe(t) !== JSON.stringify(tamanhoCelular))
  if (girou) {
    const ok = await juntarRecodificando(validos.map((t) => join(pasta, `gravacao${t.sufixo}.mp4`)), join(pasta, 'gravacao.mp4'), tamanhoCelular!, d.encoder)
    if (!ok) return null
  } else if (validos.length > 1 || validos[0].sufixo !== '') {
    const ok = await juntarCopiando(pasta, validos.map((t) => join(pasta, `gravacao${t.sufixo}.mp4`)), join(pasta, 'gravacao.mp4'))
    if (!ok) return null
  }
  // Celular: anota quando cada trecho começou e parou (relógio do PC) e quanto o vídeo durou, para
  // conferir com o aparelho se o atraso do 1º quadro (ATRASO_PRIMEIRO_QUADRO_MS) está certo.
  if (d.celular) {
    try {
      writeFileSync(join(pasta, 'celular-tempos.json'), JSON.stringify(validos.map((t) => ({ sufixo: t.sufixo, inicioMs: t.inicio, fimMs: t.fim, videoSeg: t.dur, tamanho: tamanhos.get(t.sufixo) }))))
    } catch { /* só para conferência */ }
  }

  // 2. Instante bruto → ms no vídeo final. O que aconteceu na pausa não entra.
  const tempoDe = (bruto: number): number | null => {
    for (let i = validos.length - 1; i >= 0; i--) {
      const t = validos[i]
      if (i > 0 && bruto < t.inicio - 3000) continue
      if (t.fim !== null && bruto > t.fim + 50) return null
      return Math.round((Math.min(Math.max(bruto - t.inicio, 0), t.dur * 1000) + base[i] * 1000) * 10) / 10
    }
    return null
  }
  const eventos: EventoMouse[] = []
  for (const { bruto, ...e } of d.eventos) {
    const t = tempoDe(bruto)
    if (t !== null) eventos.push({ ...e, t })
  }
  const tela = d.celular && tamanhoCelular ? { x: 0, y: 0, ...tamanhoCelular } : d.tela
  const projeto: Projeto = {
    versao: 1, criadoEm: new Date().toISOString(), tela, encoder: d.encoder, eventos,
    ...(d.celular ? { celular: { nome: d.celular.nome, android: d.celular.android } } : {}),
    duracaoSeg: Math.round(duracao * 10) / 10,
    teclas: d.teclas.flatMap((k) => { const t = tempoDe(k.bruto); return t === null ? [] : [{ t: Math.round(t), teclas: k.teclas }] }),
    digitacao: d.digitacao.flatMap((b) => { const t = tempoDe(b); return t === null ? [] : [Math.round(t)] })
  }
  const marcadores = d.marcadores.flatMap((b) => { const t = tempoDe(b); return t === null ? [] : [Math.round(t)] })
  if (marcadores.length) projeto.marcadores = marcadores

  // 3. Microfone. Um trecho: como sempre (o arquivo começa um pouco antes do vídeo). Vários: cada
  // pedaço é alinhado ao seu trecho e todos viram um arquivo só, começando junto com o vídeo.
  if (d.microfone) {
    const inicioMs = await juntarSons(pasta, validos, 'audio', (t) => t.audioInicio === null ? null : t.audioInicio - BUFFER_AUDIO_MS - t.inicio)
    if (inicioMs !== null) projeto.audio = { arquivo: 'audio.m4a', microfone: d.microfone, inicioMs }
  }
  // Som do celular: veio no mesmo arquivo do vídeo, então começa junto com ele. No editor e na
  // exportação ele ocupa o lugar do som do sistema (o do computador não é gravado junto).
  if (d.celular) {
    const inicioMs = await juntarSons(pasta, validos, 'celular-som', () => 0)
    if (inicioMs !== null) projeto.sistema = { arquivo: 'celular-som.m4a', inicioMs }
  }

  // 4. Câmera. Vários trechos: recodificada já no ritmo do vídeo final (cada trecho cortado onde o
  // vídeo dele começa, preto onde não houve câmera), para tocar sem pular nas emendas; se não der,
  // juntada por cópia, com o mapa de onde cada trecho começa no arquivo da câmera.
  if (d.nomeCamera) {
    const comCamera = validos.filter((t) => t.cameraInicio !== null && existsSync(join(pasta, `camera${t.sufixo}.mp4`)))
    const durCamera = new Map<string, number>()
    for (const t of comCamera) {
      const arq = join(pasta, `camera${t.sufixo}.mp4`)
      if (await finalizarMp4(arq)) durCamera.set(t.sufixo, (await duracaoDoArquivo(arq)) ?? t.dur)
    }
    const prontas = comCamera.filter((t) => durCamera.has(t.sufixo))
    let usados: Set<string> | null = null
    if (prontas.length) {
      const primeira = prontas[0]
      if (validos.length === 1) {
        if (primeira.sufixo !== '') { ligar(join(pasta, `camera${primeira.sufixo}.mp4`), join(pasta, 'camera.mp4')); apagarNoFim(join(pasta, `camera${primeira.sufixo}.mp4`)) }
        projeto.camera = { arquivo: 'camera.mp4', dispositivo: d.nomeCamera, inicioMs: Math.round(primeira.cameraInicio! - primeira.inicio) }
      } else if ((usados = await alinharCamera(pasta, validos, prontas, durCamera, d.encoder))) {
        const comImagem = usados
        const trechos = validos.map((t, i) => {
          const seg = Math.round(base[i] * 1000) / 1000
          return { videoSeg: seg, cameraSeg: comImagem.has(t.sufixo) ? seg : null }
        })
        projeto.camera = { arquivo: 'camera.mp4', dispositivo: d.nomeCamera, inicioMs: 0, trechos }
      } else if (await juntarCopiando(pasta, prontas.map((t) => join(pasta, `camera${t.sufixo}.mp4`)), join(pasta, 'camera.mp4'))) {
        let noArquivo = 0
        const trechos: { videoSeg: number; cameraSeg: number | null }[] = validos.map((t, i) => {
          if (!durCamera.has(t.sufixo) || !prontas.includes(t)) return { videoSeg: Math.round(base[i] * 1000) / 1000, cameraSeg: null }
          const r = { videoSeg: Math.round(base[i] * 1000) / 1000, cameraSeg: Math.round((noArquivo + (t.inicio - t.cameraInicio!) / 1000) * 1000) / 1000 }
          noArquivo += durCamera.get(t.sufixo)!
          return r
        })
        projeto.camera = { arquivo: 'camera.mp4', dispositivo: d.nomeCamera, inicioMs: Math.round(primeira.cameraInicio! - primeira.inicio), trechos }
      }
    }
  }

  // 5. Som do sistema: a interface pausa o próprio gravador, então ele já vem sem as pausas.
  if (d.sistemaInicioEpoch !== null && existsSync(join(pasta, 'sistema.webm'))) {
    projeto.sistema = { arquivo: 'sistema.webm', inicioMs: Math.round(d.sistemaInicioEpoch - (d.timeOrigin + validos[0].inicio)) }
  }

  writeFileSync(join(pasta, 'projeto.json'), JSON.stringify(recuperada ? { ...projeto, recuperada: true } : projeto))
  apagarPendentes(pasta)
  limparArquivosDeGravacao(pasta)
  await gerarMiniatura(pasta).catch(() => {})
  return projeto
}

/** `obterSistema` pede à interface o som do sistema que ela gravou (se houver). */
export async function pararGravacao(obterSistema: () => Promise<SomSistema>): Promise<string> {
  const s = sessao
  if (!s) throw new Error('Nenhuma gravação em andamento.')
  await s.fila
  sessao = null
  if (s.diario) clearInterval(s.diario)
  liberarDescanso()
  if (!s.celular) {
    uIOhook.stop()
    uIOhook.removeAllListeners()
  }

  const atual = s.trechos.at(-1)!
  const estavaGravando = !s.pausada
  if (estavaGravando) atual.fim = performance.now()
  const [cv, , , somSistema] = await Promise.all([
    estavaGravando ? atual.video.parar() : 0,
    estavaGravando ? atual.audio?.parar() : null,
    estavaGravando ? atual.camera?.parar() : null,
    s.sistema ? obterSistema().catch(() => null) : null
  ])
  if (cv !== 0) {
    atual.video.salvarLog()
    // A marca e o diário ficam: ao reabrir, a Luneta tenta recuperar o que foi gravado.
    escreverMarca(s)
    gravarDiario(s)
    throw new Error(`A gravação falhou (${s.celular ? 'scrcpy' : 'ffmpeg'} saiu com código ${cv}). Veja ${s.celular ? 'scrcpy-erro.log' : 'ffmpeg-erro.log'} em ${s.pasta}.`)
  }
  if (somSistema) writeFileSync(join(s.pasta, 'sistema.webm'), Buffer.from(somSistema.dados))
  const projeto = await montarGravacao(s.pasta, {
    tela: s.tela, encoder: s.encoder, timeOrigin: performance.timeOrigin, microfone: s.microfone, nomeCamera: s.nomeCamera,
    sistemaInicioEpoch: somSistema ? somSistema.inicioEpoch : null, celular: s.celular, trechos: s.trechos.map(infoDoTrecho),
    eventos: s.eventos, teclas: s.teclas, digitacao: s.digitacao, marcadores: s.marcadores
  })
  if (!projeto) {
    escreverMarca(s)
    gravarDiario(s)
    throw new Error(`Não consegui montar a gravação. Ela fica guardada em ${s.pasta} e a Luneta tenta recuperar ao abrir de novo.`)
  }
  return s.pasta
}

// ---- Recuperação de gravações interrompidas (PC travou, faltou luz, o app caiu) ----

export interface GravacaoRecuperada {
  pasta: string
  duracaoSeg: number
}

/** Encerra um ffmpeg (ou o scrcpy do celular) que ficou gravando sozinho depois de o app cair (só se for mesmo um deles). */
function encerrarFfmpegOrfao(pid: number): void {
  try {
    const linha = execFileSync('tasklist', ['/FI', `PID eq ${pid}`, '/FO', 'CSV', '/NH'], { encoding: 'utf8', windowsHide: true })
    if (/^"(ffmpeg|scrcpy)\.exe"/i.test(linha.trim())) process.kill(pid)
  } catch { /* já tinha terminado */ }
}

/**
 * Procura gravações que não terminaram (têm a marca gravando.json) e monta o projeto com o que
 * ficou no disco: o vídeo até o último pedaço de 2 s, o mouse até a última linha do diário.
 * Roda ao abrir o app, antes de qualquer gravação nova.
 */
/** Existe gravação interrompida esperando a recuperação (a marca ainda está lá)? */
export function haParaRecuperar(): boolean {
  const base = pastaGravacoes()
  if (!existsSync(base)) return false
  return readdirSync(base, { withFileTypes: true }).some((d) => d.isDirectory() && existsSync(join(base, d.name, MARCA)) && !existsSync(join(base, d.name, 'projeto.json')))
}

export async function recuperarInterrompidas(): Promise<GravacaoRecuperada[]> {
  if (sessao) return []
  const base = pastaGravacoes()
  if (!existsSync(base)) return []
  const recuperadas: GravacaoRecuperada[] = []
  for (const d of readdirSync(base, { withFileTypes: true })) {
    const pasta = join(base, d.name)
    if (!d.isDirectory() || !existsSync(join(pasta, MARCA))) continue
    try {
      const marca = JSON.parse(readFileSync(join(pasta, MARCA), 'utf8')) as Marca
      for (const pid of marca.pids ?? []) encerrarFfmpegOrfao(pid)
      // Parou direitinho, mas o app caiu antes de apagar a marca: só limpa.
      // (Se ela parou depois do projeto.json e antes de apagar os pedaços, apaga as sobras também.)
      if (existsSync(join(pasta, 'projeto.json'))) {
        for (const f of readdirSync(pasta)) if (/\.(parte\d+|trecho1)\.\w+$|^celular(\.parte\d+)?\.mkv$/.test(f)) rmSync(join(pasta, f), { force: true })
        apagarPendentes(pasta)
        limparArquivosDeGravacao(pasta)
        continue
      }
      if (!Array.isArray(marca.trechos) || !marca.trechos.length) { limparArquivosDeGravacao(pasta); continue }
      // O ffmpeg encerrado agora pode levar um instante para soltar os arquivos.
      if (marca.pids?.length) await new Promise((r) => setTimeout(r, 500))
      let sistemaInicio: number | null = null
      if (marca.sistemaInicioEpoch !== null && existsSync(join(pasta, SISTEMA_PARCIAL))) {
        renameSync(join(pasta, SISTEMA_PARCIAL), join(pasta, 'sistema.webm'))
        sistemaInicio = marca.sistemaInicioEpoch
      }
      const eventos: DadosGravacao['eventos'] = [], teclas: DadosGravacao['teclas'] = [], digitacao: number[] = [], marcadores: number[] = []
      if (existsSync(join(pasta, DIARIO))) {
        for (const linha of readFileSync(join(pasta, DIARIO), 'utf8').split('\n')) {
          if (!linha.trim()) continue
          try {
            const l = JSON.parse(linha) as { e?: DadosGravacao['eventos']; k?: DadosGravacao['teclas']; d?: number[]; m?: number[] }
            eventos.push(...(l.e ?? [])); teclas.push(...(l.k ?? [])); digitacao.push(...(l.d ?? [])); marcadores.push(...(l.m ?? []))
          } catch { /* a última linha pode ter ficado pela metade */ }
        }
      }
      const projeto = await montarGravacao(pasta, {
        tela: marca.tela, encoder: marca.encoder, timeOrigin: marca.timeOrigin, microfone: marca.microfone, nomeCamera: marca.nomeCamera,
        sistemaInicioEpoch: sistemaInicio, celular: marca.celular ?? null, trechos: marca.trechos, eventos, teclas, digitacao, marcadores
      }, true)
      if (projeto) recuperadas.push({ pasta, duracaoSeg: projeto.duracaoSeg ?? 0 })
      else limparArquivosDeGravacao(pasta)
    } catch { /* uma pasta com problema não impede as outras */ }
  }
  return recuperadas
}
