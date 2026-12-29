import { app } from 'electron'
import { execFile, spawn, type ChildProcessWithoutNullStreams } from 'child_process'
import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from 'fs'
import { join } from 'path'
import { performance } from 'perf_hooks'
import { lerListaAdb, type Celular } from '../shared/aparelhos'
import { rodarFfmpeg } from './ffmpeg'

// Gravar o celular Android pelo cabo. Quem faz a captura é o
// scrcpy (Genymobile, licença Apache 2.0): ele manda um servidor pequeno para o celular pelo adb,
// o próprio celular codifica a tela (H.264) e o som (Android 11+), e o scrcpy grava no computador,
// sem janela. Precisa da depuração USB ligada e de o celular ter autorizado este computador.

const PASTA_SCRCPY = 'scrcpy-win64-v5.0.1'

/** Pasta do scrcpy (scrcpy.exe, adb.exe e as DLLs): resources/ no app instalado, ../ferramentas no desenvolvimento. */
function pastaScrcpy(): string {
  const candidatos = [
    process.env['LUNETA_SCRCPY'],
    join(process.resourcesPath, 'scrcpy'),
    join(app.getAppPath(), '..', 'ferramentas', PASTA_SCRCPY)
  ]
  const achada = candidatos.find((c) => c && existsSync(join(c, 'scrcpy.exe')))
  if (!achada) throw new Error('A ferramenta de gravar o celular (scrcpy) não foi encontrada. Reinstale a Luneta.')
  return achada
}

const caminhoAdb = (): string => join(pastaScrcpy(), 'adb.exe')

/** Quando a Luneta abriu o servidor do adb (ele fica rodando por fora e prende os arquivos da instalação). */
let usouAdb = false

function rodarAdb(args: string[], limiteMs = 8000): Promise<string> {
  usouAdb = true
  return new Promise((resolve, reject) => {
    execFile(caminhoAdb(), args, { windowsHide: true, timeout: limiteMs, encoding: 'utf8' }, (erro, saida, erros) => {
      if (erro && !saida) reject(new Error((erros || erro.message).trim()))
      else resolve(saida)
    })
  })
}

/** Versão do Android e nome de cada celular já visto (a lista é lida a cada 2 s; isso não muda). */
const versoes = new Map<string, string>()
const nomes = new Map<string, string>()

/**
 * Celulares ligados pelo cabo, com a versão do Android dos que estão prontos. Nos testes (fora do
 * app instalado), LUNETA_ADB_TESTE aponta um arquivo com a saída do "adb devices -l" a usar.
 */
export async function listarCelulares(): Promise<Celular[]> {
  const teste = !app.isPackaged ? process.env['LUNETA_ADB_TESTE'] : undefined
  if (teste) return lerListaAdb(readFileSync(teste, 'utf8')).map((c) => ({ ...c, android: c.situacao === 'pronto' ? '14' : null }))
  let saida: string
  try {
    saida = await rodarAdb(['devices', '-l'], 15000)
  } catch {
    return [] // adb não abriu (antivírus, porta ocupada): para a pessoa, é como não ter celular
  }
  const lista = lerListaAdb(saida)
  for (const c of lista) {
    if (c.situacao !== 'pronto') continue
    if (!versoes.has(c.serial)) {
      const v = await rodarAdb(['-s', c.serial, 'shell', 'getprop', 'ro.build.version.release'], 5000).then((v) => v.trim() || null, () => null)
      if (v) versoes.set(c.serial, v)
      // O nome que a pessoa deu ao celular ("S25 Ultra de Lucas"); o adb só dá o código do modelo ("SM S938U1").
      const n = await rodarAdb(['-s', c.serial, 'shell', 'settings', 'get', 'global', 'device_name'], 5000).then((v) => v.trim(), () => '')
      if (n && n !== 'null') nomes.set(c.serial, n)
    }
    c.android = versoes.get(c.serial) ?? null
    c.nome = nomes.get(c.serial) ?? c.nome
  }
  return lista
}

/** Ao fechar a Luneta: encerra o servidor do adb que ela abriu (senão ele prende a pasta da instalação e atrapalha a atualização). */
export function encerrarAdb(): void {
  if (!usouAdb) return
  try {
    spawn(caminhoAdb(), ['kill-server'], { windowsHide: true, stdio: 'ignore', detached: true }).unref()
  } catch { /* sem adb: nada a encerrar */ }
}

/**
 * Atraso entre o aviso "Recording started" do scrcpy e o 1º quadro do celular chegar (ms). O
 * aviso sai logo depois de o celular conectar, um pouco antes do 1º quadro. A medir com o
 * aparelho de verdade (falar e tocar na tela ao mesmo tempo) e ajustar aqui.
 */
const ATRASO_PRIMEIRO_QUADRO_MS = 150

/**
 * Uma gravação do celular pelo scrcpy (mesma cara da captura da tela no gravador). O arquivo é
 * Matroska (.mkv): se o PC travar ou o scrcpy for encerrado à força, o que já foi gravado ainda
 * abre. Ao parar, vira o gravacao.mp4 (cópia) e o som do celular, um arquivo à parte.
 */
export class CapturaCelular {
  readonly processo: ChildProcessWithoutNullStreams
  readonly terminou: Promise<number>
  inicio: number | null = null
  private log = ''
  private comecou: Promise<void>

  constructor(readonly serial: string, arquivo: string, comSom: boolean, private arquivoLog: string) {
    const args = [
      '--serial', serial,
      '--no-window', '--no-playback',
      '--record', arquivo, '--record-format', 'mkv',
      // Qualidade de vídeo de tela: 60 quadros, 16 Mb/s, até 1920 px no lado maior (o celular ocupa
      // no máximo isso até na exportação em 4K). No tamanho real (S25 Ultra: 1440×3120) a prévia
      // ficava 2× mais pesada e a câmera não acompanhava (24/10). Quadro-chave a cada 2 s (o padrão
      // do Android é 10 s): pular para qualquer ponto do vídeo no editor fica rápido.
      '--max-size', '1920', '--max-fps', '60', '--video-bit-rate', '16M', '--video-codec-options', 'i-frame-interval=2',
      // Gira junto com o celular? Não: fica na orientação em que começou (girar no meio mudaria o
      // tamanho do vídeo no meio do arquivo).
      '--capture-orientation', '@',
      // A tela do celular não apaga enquanto grava (ele está no cabo). Sem teclado/mouse/área de
      // transferência: a pessoa usa o celular com o dedo, como sempre.
      '--stay-awake', '--no-clipboard-autosync', '--keyboard', 'disabled', '--mouse', 'disabled',
      ...(comSom ? ['--audio-codec', 'aac', '--audio-bit-rate', '160K'] : ['--no-audio'])
    ]
    this.processo = spawn(join(pastaScrcpy(), 'scrcpy.exe'), args, {
      windowsHide: true,
      // O scrcpy procura o adb no PATH ou em ADB; usa o que vem com a Luneta.
      env: { ...process.env, ADB: caminhoAdb() }
    })
    usouAdb = true
    this.terminou = new Promise((r) => {
      this.processo.on('close', (c) => r(c ?? -1))
      // scrcpy.exe sumiu ou o antivírus bloqueou: sem isto o erro derrubaria o app.
      this.processo.on('error', (e) => { this.log += `
${e.message}`; r(-1) })
    })
    vigiarQuedaDaLuneta(this.processo.pid)
    this.processo.stdin.on('error', () => {})
    let avisar = (): void => {}
    this.comecou = new Promise((r) => (avisar = r))
    const ler = (d: Buffer): void => {
      this.log = (this.log + d).slice(-8000)
      if (this.inicio === null && /Recording started/.test(this.log)) {
        this.inicio = performance.now() + ATRASO_PRIMEIRO_QUADRO_MS
        avisar()
      }
    }
    this.processo.stdout.on('data', ler)
    this.processo.stderr.on('data', ler)
    // O log só fica quando deu errado ("Device disconnected" ao parar é o fim normal).
    this.processo.on('close', (c) => { if (this.codigoFinal(c ?? -1) !== 0) this.salvarLog() })
  }

  salvarLog(): void {
    try { writeFileSync(this.arquivoLog, this.log) } catch { /* pasta sumiu */ }
  }

  /** Espera o celular começar a mandar a tela. Se o scrcpy morrer ou demorar demais, lança erro com o motivo. */
  async aguardarInicio(limiteMs = 20000): Promise<void> {
    const r = await Promise.race([
      this.comecou.then(() => 'ok' as const),
      this.terminou.then(() => 'morreu' as const),
      new Promise<'demorou'>((ok) => setTimeout(() => ok('demorou'), limiteMs))
    ])
    if (r === 'ok') return
    if (r === 'demorou') await this.encerrarAForca()
    this.salvarLog()
    throw new Error(motivoDaFalha(this.log, this.arquivoLog))
  }

  /**
   * Para com calma: encerra o servidor do scrcpy no celular, e o scrcpy fecha o arquivo direito
   * (no Windows não dá para mandar Ctrl+C a um programa sem janela). Se não terminar em 6 s,
   * encerra à força; o .mkv continua abrindo até o último pedaço gravado.
   */
  async parar(): Promise<number> {
    // Já terminou sozinho (cabo solto no meio): o que foi gravado até ali vale.
    if (this.processo.exitCode !== null) return this.codigoFinal(this.processo.exitCode)
    await rodarAdb(['-s', this.serial, 'shell', 'pkill', '-f', 'com.genymobile.scrcpy.Server'], 4000).catch(() => '')
    const c = await Promise.race([this.terminou, new Promise<number>((r) => setTimeout(() => r(-2), 6000))])
    if (c === -2) await this.encerrarAForca()
    return this.codigoFinal(c)
  }

  /** Encerra o scrcpy e o que ele abriu (o adb), esperando no máximo 4 s para não travar o parar. */
  private async encerrarAForca(): Promise<void> {
    matarArvore(this.processo.pid)
    await Promise.race([this.terminou, new Promise((r) => setTimeout(r, 4000))])
  }

  /** "Device disconnected" (código 2) é o jeito normal de terminar depois de encerrar o servidor. */
  private codigoFinal(c: number): number {
    return /Recording complete/.test(this.log) || c === 2 || c === 0 ? 0 : c
  }
}

/** Encerra um processo e todos os que ele abriu (taskkill /T), sem esperar. */
function matarArvore(pid: number | undefined): void {
  if (!pid) return
  try { spawn('taskkill', ['/PID', String(pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }) } catch { /* já terminou */ }
}

/**
 * Se a Luneta cair no meio, o scrcpy continuaria gravando o celular sozinho (ele não percebe que o
 * programa que o abriu morreu). Um vigia pequeno (PowerShell, sem janela) espera a Luneta ou o
 * scrcpy terminar; se a Luneta terminar antes, encerra o scrcpy. O que já foi gravado fica no
 * .mkv e a Luneta recupera ao abrir. (Não é "detached": no Windows o filho já sobrevive ao pai; conferir
 * com o celular plugado, porque o ambiente dos testes encerra os filhos junto.)
 */
function vigiarQuedaDaLuneta(pid: number | undefined): void {
  if (!pid) return
  const script = `$l = Get-Process -Id ${process.pid} -ErrorAction SilentlyContinue; $s = Get-Process -Id ${pid} -ErrorAction SilentlyContinue; ` +
    'while ($l -and $s -and -not $l.HasExited -and -not $s.HasExited) { Start-Sleep -Milliseconds 500 }; ' +
    `if ($s -and -not $s.HasExited) { taskkill /PID ${pid} /T /F | Out-Null }`
  try {
    spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', script], { windowsHide: true, stdio: 'ignore' }).unref()
  } catch { /* sem o vigia, a recuperação ao abrir ainda encerra o scrcpy */ }
}

/** Explica por que o celular não começou a gravar, com as palavras da pessoa. */
function motivoDaFalha(log: string, arquivoLog: string): string {
  if (/unauthorized/i.test(log)) return 'O celular ainda não autorizou este computador. Desbloqueie o celular e toque em "Permitir" no aviso de depuração USB.'
  if (/device .* not found|Could not find any ADB device|no devices/i.test(log)) return 'O celular não foi encontrado. Confira o cabo e se a depuração USB está ligada.'
  if (/offline/i.test(log)) return 'O celular não respondeu. Tire e ponha o cabo de novo.'
  if (/Could not open audio|audio.*(not supported|error|failed)/i.test(log)) return 'O som do celular não abriu. Tente de novo; se continuar, grave sem o som do celular.'
  return `O celular não começou a gravar. Desbloqueie a tela e tente de novo. Detalhes em ${arquivoLog}.`
}

/**
 * Separa a gravação do celular (.mkv) no que o editor usa: o vídeo em gravacao<sufixo>.mp4 (cópia,
 * sem recodificar) e o som em celular-som<sufixo>.m4a, começando junto com o vídeo. Devolve o
 * tamanho do vídeo e se havia som. Se o .mkv não abrir, devolve null.
 */
export async function separarCelular(pasta: string, sufixo: string): Promise<{ largura: number; altura: number; comSom: boolean } | null> {
  const mkv = join(pasta, `celular${sufixo}.mkv`)
  if (!existsSync(mkv)) return null
  const { saida } = await rodarFfmpeg(['-hide_banner', '-i', mkv])
  const tam = /Stream #\d+:\d+.*Video:.*?\b(\d{2,5})x(\d{2,5})\b/.exec(saida)
  if (!tam) return null
  const comSom = /Stream #\d+:\d+.*Audio:/.test(saida)
  const video = join(pasta, `gravacao${sufixo}.mp4`)
  const tempVideo = video.replace(/\.mp4$/, '.separando.mp4')
  const v = await rodarFfmpeg(['-hide_banner', '-loglevel', 'error', '-y', '-i', mkv, '-map', '0:v:0', '-c', 'copy', '-movflags', '+faststart', tempVideo])
  if (v.codigo !== 0 || !existsSync(tempVideo)) { rmSync(tempVideo, { force: true }); return null }
  renameSync(tempVideo, video)
  if (comSom) {
    // O relógio do .mkv começa no 1º pacote (vídeo ou som): first_pts=0 põe o som nesse relógio,
    // com silêncio no começo se ele chegou depois do vídeo.
    const som = join(pasta, `celular-som${sufixo}.m4a`)
    const a = await rodarFfmpeg(['-hide_banner', '-loglevel', 'error', '-y', '-i', mkv, '-map', '0:a:0', '-af', 'aresample=async=1:first_pts=0', '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', som])
    if (a.codigo !== 0) rmSync(som, { force: true })
  }
  return { largura: +tam[1], altura: +tam[2], comSom: comSom && existsSync(join(pasta, `celular-som${sufixo}.m4a`)) }
}
