import { app, shell, BrowserWindow, ipcMain, Tray, Menu, globalShortcut, nativeTheme, screen, session, desktopCapturer, clipboard, dialog, type ContextMenuParams, type MenuItemConstructorOptions } from 'electron'
import { existsSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'fs'
import { copyFile } from 'fs/promises'
import { execFile } from 'child_process'
import { basename, dirname, join, resolve, sep } from 'path'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import icon from '../../resources/icon.png?asset'
import type { Idioma, ModoVoz, MusicaExportacao, Palavra, Pedaco, Projeto, ResumoGravacao, Volumes } from '../shared/tipos'
import { abrirPastaMusicas, adicionarMusica, caminhoMusica, lerMusica, listarMusicas } from './musicas'
import { gerarLegendas } from './legendas'
import { atenderCodificador } from './codificador'
import { SERVIDOR_LINKS, apagarLink, criarLink, lerLink } from './compartilhar'
import { ativarLicenca, desativarLicenca, estadoLicenca, renovarLicenca } from './licenca'
import { iniciarAtualizacoes, instalarAgora, versaoPronta } from './atualizacao'
import type { EstadoLicenca } from '../shared/tipos'
import { converterGif, juntarAudio, listarCameras, listarMicrofones, vozNoModo, type TrilhaAudio } from './ffmpeg'
import {
  celularCaiu, espacoLivre, gerarMiniatura, gravando, guardarPedacoSistema, iniciarGravacao, marcarInicioSistema, marcarMomento, pararGravacao, pastaGravacoes,
  haParaRecuperar, pausada, pausarGravacao, recuperarInterrompidas, retomarGravacao, tempoGravado, type AreaGravacao, type GravacaoRecuperada
} from './gravador'
import { esquecerGravacao, lerOrganizacao, salvarOrganizacao } from './organizacao'
import { encerrarAdb, listarCelulares } from './celular'
import { fitaDaGravacao } from './fita'
import { cancelarJuntar, concluirJuntar, descartarJuntar, encerrarJuntar, juntandoAgora, juntarGravacoes } from './juntar'
import type { Celular } from '../shared/aparelhos'
import { lerOferta } from './oferta'
import { areaDaJanela, encerrarAjudante, esconderIcones, listarJanelas, mostrarIcones, trazerJanela } from './janelas'

// Testes automáticos (app/testes): dados e gravações numa pasta temporária, longe das do usuário.
const pastaTeste = process.env['LUNETA_PASTA_TESTE']
if (pastaTeste) {
  app.setPath('userData', join(pastaTeste, 'dados'))
  app.setPath('documents', join(pastaTeste, 'Documentos'))
}

// Começa e para a gravação de qualquer programa (Ctrl+Shift+X).
const ATALHO_GRAVAR = 'CommandOrControl+Shift+X'
let janela: BrowserWindow
let bandeja: Tray | null = null
/** A interface avisa quando uma exportação começa e termina (fechar no meio a perderia). */
let exportando = false
// Da contagem até a captura abrir (gravando() ainda falso): o "Juntar gravações" espera.
let preparandoGravacao = false
let podeFechar = false
// Gravações interrompidas (PC travou, faltou luz) são recuperadas ao abrir, antes da lista.
let recuperacao: Promise<GravacaoRecuperada[]> = Promise.resolve([])
// Durante a gravação: com menos que isso livre no disco, a Luneta para e salva sozinha.
const ESPACO_PARAR_BYTES = 500 * 1024 ** 2
let vigiaDisco: ReturnType<typeof setInterval> | null = null
// Gravando o celular: se o cabo soltar (ou o celular travar), para e salva o que foi gravado.
let vigiaCelular: ReturnType<typeof setInterval> | null = null
const MODOS_VOZ: ModoVoz[] = ['original', 'limpa', 'aula']

// Uma Luneta só: uma segunda cópia aberta poderia "recuperar" (e encerrar) a gravação da primeira.
if (!app.requestSingleInstanceLock()) app.quit()
app.on('second-instance', () => {
  if (!janela || janela.isDestroyed()) return
  if (janela.isMinimized() && !gravando()) janela.restore()
  if (!gravando()) janela.focus()
})

function criarJanela(): void {
  janela = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 960,
    minHeight: 640,
    show: false,
    title: 'Luneta',
    // O fundo é o céu da própria interface (espaço com planeta); a barra de título é integrada
    // e os botões minimizar/maximizar/fechar continuam sendo os do sistema.
    backgroundColor: '#04050b',
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#00000000', symbolColor: '#dfe7ff', height: 52 },
    autoHideMenuBar: true,
    icon,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false,
      // A janela fica minimizada durante a gravação, mas a interface continua gravando o som do sistema.
      backgroundThrottling: false
    }
  })
  janela.on('ready-to-show', () => janela.show())
  // Fechar no meio de uma gravação ou exportação: pergunta antes.
  janela.on('close', (e) => {
    if (podeFechar || (!gravando() && !exportando)) return
    e.preventDefault()
    void (async () => {
      if (gravando()) {
        const { response } = await dialog.showMessageBox(janela, {
          type: 'warning', title: 'Luneta', buttons: ['Parar, salvar e fechar', 'Continuar gravando'], defaultId: 0, cancelId: 1,
          message: 'A Luneta está gravando.', detail: 'A gravação vai ser parada e salva antes de fechar.'
        })
        if (response !== 0) return
        await parar()
      } else {
        const { response } = await dialog.showMessageBox(janela, {
          type: 'warning', title: 'Luneta', buttons: ['Continuar exportando', 'Fechar mesmo assim'], defaultId: 0, cancelId: 0,
          message: 'Um vídeo está sendo exportado.', detail: 'Se fechar agora, a exportação é cancelada (a gravação continua salva).'
        })
        if (response !== 1) return
      }
      podeFechar = true
      janela.close()
    })()
  })
  janela.webContents.setWindowOpenHandler((details) => {
    // Só endereços da web vão para o navegador (nunca file:, ms-settings: e afins).
    if (details.url.startsWith('https://')) void shell.openExternal(details.url)
    return { action: 'deny' }
  })
  janela.webContents.on('context-menu', (_e, p) => menuDeContexto(p))
  if (is.dev && process.env['ELECTRON_RENDERER_URL']) janela.loadURL(process.env['ELECTRON_RENDERER_URL'])
  else janela.loadFile(join(__dirname, '../renderer/index.html'))
}

/**
 * Botão direito: nas palavras sublinhadas pelo corretor, as sugestões de correção; em campos de
 * texto, recortar/copiar/colar; em texto selecionado, copiar.
 */
function menuDeContexto(p: ContextMenuParams): void {
  const itens: MenuItemConstructorOptions[] = []
  if (p.misspelledWord) {
    for (const s of p.dictionarySuggestions.slice(0, 6)) itens.push({ label: s, click: () => janela.webContents.replaceMisspelling(s) })
    if (!p.dictionarySuggestions.length) itens.push({ label: 'Sem sugestões', enabled: false })
    itens.push(
      { label: 'Adicionar ao dicionário', click: () => janela.webContents.session.addWordToSpellCheckerDictionary(p.misspelledWord) },
      { type: 'separator' }
    )
  }
  if (p.isEditable) {
    itens.push(
      { label: 'Desfazer', role: 'undo', enabled: p.editFlags.canUndo },
      { type: 'separator' },
      { label: 'Recortar', role: 'cut', enabled: p.editFlags.canCut },
      { label: 'Copiar', role: 'copy', enabled: p.editFlags.canCopy },
      { label: 'Colar', role: 'paste', enabled: p.editFlags.canPaste },
      { type: 'separator' },
      { label: 'Selecionar tudo', role: 'selectAll' }
    )
  } else if (p.selectionText.trim()) {
    itens.push({ label: 'Copiar', role: 'copy' })
  }
  if (itens.length) Menu.buildFromTemplate(itens).popup({ window: janela })
}

/** Avisa a interface quando a licença muda (ativou, desativou, renovou, venceu). */
function avisarLicenca(estado: EstadoLicenca): EstadoLicenca {
  if (janela && !janela.isDestroyed()) janela.webContents.send('licenca:mudou', estado)
  return estado
}

const arquivoLegendas = (idioma: Idioma): string => (idioma === 'pt' ? 'legendas.json' : `legendas-${idioma}.json`)

/** Garante que a interface só mexa em pastas dentro da pasta de gravações. */
function pastaSegura(pasta: string): string {
  const base = resolve(pastaGravacoes()) + sep
  const alvo = resolve(pasta)
  if (!alvo.startsWith(base)) throw new Error('Pasta fora da área de gravações.')
  return alvo
}

// O som do sistema é gravado pela interface. Ao parar, pedimos o arquivo a ela e esperamos
// (no máximo 8 s) a entrega pelo canal 'sistema:entregar'.
type SomSistema = { dados: ArrayBuffer; inicioEpoch: number } | null
let entregarSomSistema: ((s: SomSistema) => void) | null = null

function pedirSomSistema(): Promise<SomSistema> {
  return new Promise((resolve) => {
    const limite = setTimeout(() => { entregarSomSistema = null; resolve(null) }, 8000)
    entregarSomSistema = (s) => { clearTimeout(limite); entregarSomSistema = null; resolve(s) }
    janela.webContents.send('sistema:parar')
  })
}

// ---- Controles da gravação: barrinha flutuante, atalhos e bandeja ----

// Atalhos: um só para começar e parar (de qualquer programa), e durante a gravação um para
// pausar/retomar e outro para pôr um marcador. Espaço = pausa, como num player; M = marcador.
const ATALHO_PAUSAR = 'CommandOrControl+Shift+Space'
const ATALHO_MARCAR = 'CommandOrControl+Shift+M'
let barra: BrowserWindow | null = null
let notas: BrowserWindow | null = null
let relogioBarra: ReturnType<typeof setInterval> | null = null

function carregarTela(w: BrowserWindow, rota: string): void {
  if (is.dev && process.env['ELECTRON_RENDERER_URL']) void w.loadURL(`${process.env['ELECTRON_RENDERER_URL']}#${rota}`)
  else void w.loadFile(join(__dirname, '../renderer/index.html'), { hash: rota })
}

/**
 * Janelinha sem moldura, sempre na frente. `setContentProtection` pede ao Windows para deixá-la
 * de fora de qualquer captura (WDA_EXCLUDEFROMCAPTURE): ela aparece para a pessoa, não no vídeo.
 */
function janelaFlutuante(largura: number, altura: number, rota: string, opcoes: { clicavel: boolean; topo: boolean; y?: number; redimensionar?: boolean }): BrowserWindow {
  const tela = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea
  const w = new BrowserWindow({
    width: largura, height: altura,
    x: Math.round(tela.x + (tela.width - largura) / 2),
    y: opcoes.y !== undefined ? tela.y + opcoes.y : opcoes.topo ? tela.y + 14 : Math.round(tela.y + (tela.height - altura) / 2),
    frame: false, transparent: true, resizable: opcoes.redimensionar ?? false,
    ...(opcoes.redimensionar ? { minWidth: 280, minHeight: 120 } : {}), movable: true, minimizable: false, maximizable: false,
    skipTaskbar: true, alwaysOnTop: true, show: false, focusable: opcoes.clicavel, hasShadow: false,
    backgroundColor: '#00000000',
    webPreferences: { preload: join(__dirname, '../preload/index.js'), sandbox: false, backgroundThrottling: false }
  })
  w.setContentProtection(true)
  w.setAlwaysOnTop(true, 'screen-saver')
  if (!opcoes.clicavel) w.setIgnoreMouseEvents(true)
  carregarTela(w, rota)
  w.once('ready-to-show', () => w.showInactive())
  return w
}

/** Contagem regressiva antes de começar (3, 2, 1), no meio da tela, sem pegar o mouse. */
async function contagemRegressiva(segundos: number): Promise<void> {
  if (segundos <= 0) return
  const w = janelaFlutuante(240, 240, `contagem=${segundos}`, { clicavel: false, topo: false })
  await new Promise((r) => setTimeout(r, segundos * 1000 + 250))
  if (!w.isDestroyed()) w.destroy()
}

function estadoGravacao(): { pausada: boolean; segundos: number } {
  return { pausada: pausada(), segundos: Math.floor(tempoGravado() / 1000) }
}

function avisarEstado(): void {
  const estado = estadoGravacao()
  for (const w of [barra, notas]) if (w && !w.isDestroyed()) w.webContents.send('barra:estado', estado)
  if (bandeja) {
    bandeja.setToolTip(estado.pausada ? 'Luneta: gravação pausada' : 'Luneta: gravando. Clique para parar.')
    bandeja.setContextMenu(Menu.buildFromTemplate([
      estado.pausada ? { label: 'Retomar gravação', click: () => void alternarPausa() } : { label: 'Pausar gravação', click: () => void alternarPausa() },
      { label: 'Pôr marcador aqui', click: marcar, enabled: !estado.pausada },
      { type: 'separator' },
      { label: 'Parar gravação', click: () => void parar() }
    ]))
  }
}

async function alternarPausa(): Promise<void> {
  try {
    if (pausada()) {
      await retomarGravacao()
      janela.webContents.send('sistema:pausa', false)
    } else {
      // O som do sistema pausa junto (o gravador da interface tem pausa própria).
      janela.webContents.send('sistema:pausa', true)
      await pausarGravacao()
    }
  } catch (e) {
    janela.webContents.send('gravacao:aviso', `Não consegui retomar a gravação: ${(e as Error).message}. Ela continua pausada; tente de novo ou pare para salvar.`)
  }
  avisarEstado()
}

function marcar(): void {
  if (marcarMomento() && barra && !barra.isDestroyed()) barra.webContents.send('barra:marcou')
}

function fecharControles(): void {
  if (relogioBarra) clearInterval(relogioBarra)
  relogioBarra = null
  if (barra && !barra.isDestroyed()) barra.destroy()
  barra = null
  if (notas && !notas.isDestroyed()) notas.destroy()
  notas = null
  globalShortcut.unregister(ATALHO_PAUSAR)
  globalShortcut.unregister(ATALHO_MARCAR)
  bandeja?.destroy()
  bandeja = null
}

async function parar(): Promise<void> {
  if (!gravando()) return
  if (vigiaDisco) clearInterval(vigiaDisco)
  vigiaDisco = null
  if (vigiaCelular) clearInterval(vigiaCelular)
  vigiaCelular = null
  fecharControles()
  try {
    const pasta = await pararGravacao(pedirSomSistema)
    void mostrarIcones().catch(() => {})
    janela.webContents.send('gravacao:concluida', pasta)
  } catch (e) {
    void mostrarIcones().catch(() => {})
    janela.webContents.send('gravacao:erro', (e as Error).message)
  }
  janela.show()
  janela.focus()
}

/** A área só vale se for números de verdade e de uma tela que existe (vem da interface). */
function areaValida(a: AreaGravacao | null): AreaGravacao | null {
  if (!a || typeof a !== 'object') return null
  const nums = [a.telaId, a.x, a.y, a.largura, a.altura]
  if (!nums.every((n) => typeof n === 'number' && Number.isFinite(n)) || a.largura < 32 || a.altura < 32) return null
  return screen.getAllDisplays().some((d) => d.id === a.telaId) ? a : null
}

let terminarEscolhaArea: ((r: unknown) => void) | null = null

/**
 * Abre a camada de escolha por cima da tela onde o mouse está (a janela da Luneta sai da frente)
 * e devolve a área arrastada, em DIP a partir do canto dessa tela, ou null se a pessoa cancelar.
 */
async function escolherArea(): Promise<AreaGravacao | null> {
  if (gravando() || terminarEscolhaArea) return null
  const tela = screen.getDisplayNearestPoint(screen.getCursorScreenPoint())
  janela.minimize()
  await new Promise((r) => setTimeout(r, 300))
  const camada = new BrowserWindow({
    ...tela.bounds, frame: false, transparent: true, resizable: false, movable: false, skipTaskbar: true,
    alwaysOnTop: true, hasShadow: false, show: false, backgroundColor: '#00000000',
    webPreferences: { preload: join(__dirname, '../preload/index.js'), sandbox: false }
  })
  camada.setAlwaysOnTop(true, 'screen-saver')
  carregarTela(camada, 'area')
  camada.once('ready-to-show', () => { camada.show(); camada.focus() })
  const r = await new Promise<unknown>((resolve) => {
    terminarEscolhaArea = resolve
    camada.on('closed', () => resolve(null))
  })
  terminarEscolhaArea = null
  if (!camada.isDestroyed()) camada.destroy()
  janela.restore()
  janela.focus()
  const area = r && typeof r === 'object' ? { ...(r as Omit<AreaGravacao, 'telaId'>), telaId: tela.id } : null
  return areaValida(area as AreaGravacao | null)
}

/** Ctrl+Shift+X: começa (pela tela inicial, com o microfone e a câmera escolhidos) ou para. */
function atalhoGravar(): void {
  if (gravando()) void parar()
  else if (!janela.isDestroyed()) janela.webContents.send('atalho:gravar')
}

function registrarIpc(): void {
  ipcMain.handle('microfones:listar', () => listarMicrofones())
  ipcMain.handle('cameras:listar', () => listarCameras())
  ipcMain.handle('celulares:listar', () => listarCelulares())
  ipcMain.handle('fita:gerar', (_e, pasta: string, quantas: number, duracao: number) => fitaDaGravacao(pastaSegura(pasta), Number(quantas), Number(duracao)))

  ipcMain.handle('sistema:entregar', (_e, som: SomSistema) => entregarSomSistema?.(som))
  // Salvamento contínuo do som do sistema: a interface manda o início e cada pedaço de 1 s.
  ipcMain.on('sistema:inicio', (_e, epoch: number) => { if (typeof epoch === 'number') marcarInicioSistema(epoch) })
  ipcMain.on('sistema:pedaco', (_e, dados: ArrayBuffer) => { if (dados instanceof ArrayBuffer && dados.byteLength) guardarPedacoSistema(dados) })
  ipcMain.on('exportacao:andamento', (_e, sim: boolean) => { exportando = sim === true })
  ipcMain.handle('gravacoes:recuperadas', () => recuperacao)
  ipcMain.handle('gravacoes:recuperando', () => haParaRecuperar())
  // Voz sem ruído ou modo aula: prepara (uma vez) e devolve o áudio para o editor tocar.
  ipcMain.handle('audio:voz', async (_e, pasta: string, modo: ModoVoz) => {
    const dir = pastaSegura(pasta)
    const projeto = JSON.parse(readFileSync(join(dir, 'projeto.json'), 'utf8')) as Projeto
    if (!projeto.audio || !MODOS_VOZ.includes(modo)) return null
    const b = readFileSync(await vozNoModo(join(dir, projeto.audio.arquivo), modo))
    return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer
  })

  // Juntar e gravar ao mesmo tempo disputariam o disco e o codificador (e o atalho grava de qualquer lugar).
  const iniciarPeloApp = async (
    _e: Electron.IpcMainInvokeEvent, microfone: string | null, camera: string | null, sistema: boolean, contagem = 3, comNotas = false, area: AreaGravacao | null = null,
    serialCelular: string | null = null, hwnd: string | null = null, nomeJanela = '', icones = false
  ): Promise<void> => {
    // Celular: confere antes da contagem se ele continua ligado e autorizado.
    let celular: Celular | null = null
    if (typeof serialCelular === 'string' && serialCelular) {
      celular = (await listarCelulares()).find((c) => c.serial === serialCelular) ?? null
      if (!celular) throw new Error('O celular não está mais ligado. Confira o cabo e se a depuração USB está ligada.')
      if (celular.situacao !== 'pronto') throw new Error('O celular ainda não autorizou este computador. Desbloqueie o celular e toque em "Permitir".')
    }
    // Uma janela escolhida: a gravação é o retângulo dela, com ela na frente de tudo.
    const comJanela = !celular && typeof hwnd === 'string' && /^\d+$/.test(hwnd) ? hwnd : null
    janela.minimize()
    // Dá tempo da janela sair da frente; a contagem dá tempo de a pessoa se preparar.
    await new Promise((r) => setTimeout(r, 400))
    if (comJanela && !(await trazerJanela(comJanela))) {
      janela.restore()
      throw new Error(`A janela "${String(nomeJanela).slice(0, 80) || 'escolhida'}" foi fechada. Escolha outra janela ou grave a tela inteira.`)
    }
    if (icones === true && !celular) await esconderIcones().catch(() => {})
    await contagemRegressiva(Math.min(Math.max(Number(contagem) || 0, 0), 10))
    try {
      let alvo = celular ? null : areaValida(area)
      if (comJanela) {
        alvo = areaValida(await areaDaJanela(comJanela))
        if (!alvo) throw new Error('A janela escolhida está minimizada ou fora da tela. Deixe ela aberta e tente de novo.')
      }
      await iniciarGravacao(microfone, camera, celular ? false : sistema, alvo, celular)
    } catch (e) {
      await mostrarIcones().catch(() => {})
      janela.restore()
      throw e
    }
    globalShortcut.register(ATALHO_PAUSAR, () => void alternarPausa())
    globalShortcut.register(ATALHO_MARCAR, marcar)
    bandeja = new Tray(icon)
    bandeja.on('click', () => void parar())
    barra = janelaFlutuante(318, 56, 'barra', { clicavel: true, topo: true })
    // Notas da aula logo abaixo da barrinha (perto da câmera, onde o olhar já está).
    if (comNotas === true) notas = janelaFlutuante(560, 250, 'notas', { clicavel: true, topo: true, y: 78, redimensionar: true })
    relogioBarra = setInterval(avisarEstado, 500)
    avisarEstado()
    // Disco quase cheio no meio da gravação: para e salva antes que o arquivo se perca.
    vigiaDisco = setInterval(() => {
      const livre = espacoLivre()
      if (livre === null || livre >= ESPACO_PARAR_BYTES || !gravando()) return
      void parar().then(() => {
        if (!janela.isDestroyed()) janela.webContents.send('gravacao:aviso', 'O disco ficou quase cheio, então a Luneta parou e salvou a gravação para ela não se perder. Libere espaço antes de gravar de novo.')
      })
    }, 15000)
    if (celular) {
      vigiaCelular = setInterval(() => {
        if (!celularCaiu()) return
        void parar().then(() => {
          if (!janela.isDestroyed()) janela.webContents.send('gravacao:aviso', 'O celular desconectou, então a Luneta parou e salvou o que foi gravado até ali. Confira o cabo antes de gravar de novo.')
        })
      }, 1000)
    }
    // Sem notificação aqui: ela apareceria dentro do próprio vídeo.
  }
  // Da contagem até a captura abrir, gravando() ainda é falso: a preparação também bloqueia o
  // "Juntar gravações" (e vice-versa), para os dois nunca rodarem juntos (achado do Codex, 25/10).
  ipcMain.handle('gravacao:iniciar', async (...args: Parameters<typeof iniciarPeloApp>) => {
    if (juntandoAgora()) throw new Error('Espere a Luneta terminar de juntar as gravações.')
    preparandoGravacao = true
    try { return await iniciarPeloApp(...args) } finally { preparandoGravacao = false }
  })

  ipcMain.handle('gravacao:parar', parar)
  ipcMain.handle('gravacao:pausar', () => alternarPausa())
  ipcMain.handle('gravacao:marcar', () => marcar())
  ipcMain.handle('gravacao:estado', () => estadoGravacao())

  // Escolher uma área da tela: uma camada por cima da tela onde o mouse está, para arrastar o retângulo.
  ipcMain.handle('area:escolher', () => escolherArea())
  // Gravar só uma janela: a lista das que estão abertas (com miniatura), para escolher pelo nome.
  ipcMain.handle('janelas:listar', () => listarJanelas())
  ipcMain.on('area:resultado', (_e, r: unknown) => terminarEscolhaArea?.(r))

  // A lista não espera a recuperação (ela pode levar meio minuto numa gravação longa): mostra o que
  // já está pronto, e a tela inicial recarrega quando a recuperação termina.
  ipcMain.handle('gravacoes:listar', async (): Promise<ResumoGravacao[]> => {
    const base = pastaGravacoes()
    if (!existsSync(base)) return []
    // Gravações antigas (de antes das miniaturas) ganham a sua na primeira listagem.
    for (const d of readdirSync(base, { withFileTypes: true })) {
      const dir = join(base, d.name)
      if (d.isDirectory() && existsSync(join(dir, 'projeto.json')) && !existsSync(join(dir, 'miniatura.jpg'))) {
        await gerarMiniatura(dir)
      }
    }
    return readdirSync(base, { withFileTypes: true })
      .filter((d) => d.isDirectory() && existsSync(join(base, d.name, 'projeto.json')))
      .map((d): ResumoGravacao => {
        const dir = join(base, d.name)
        const p = JSON.parse(readFileSync(join(dir, 'projeto.json'), 'utf8')) as Projeto
        const ultimo = p.eventos.at(-1)?.t
        const capa = join(dir, 'miniatura.jpg')
        return {
          pasta: dir,
          nome: d.name,
          criadoEm: p.criadoEm,
          duracaoSeg: p.duracaoSeg ?? (ultimo ? ultimo / 1000 : null),
          miniatura: existsSync(capa) ? 'data:image/jpeg;base64,' + readFileSync(capa).toString('base64') : null,
          exportado: existsSync(join(dir, 'Luneta.mp4')) || existsSync(join(dir, 'DemoShine.mp4')),
          temLink: lerLink(dir).link !== null
        }
      })
      .sort((a, b) => b.criadoEm.localeCompare(a.criadoEm))
  })

  ipcMain.handle('organizacao:ler', () => lerOrganizacao(pastaGravacoes()))
  ipcMain.handle('organizacao:salvar', (_e, dados: unknown) => salvarOrganizacao(pastaGravacoes(), dados))

  // Apagar = mandar para a Lixeira do Windows (dá para recuperar). Só pastas de gravação, uma
  // por vez. O link de compartilhamento é apagado antes: sem a pasta, o token que apaga o link
  // se perderia e o vídeo ficaria no ar sem ninguém conseguir tirar.
  ipcMain.handle('gravacoes:apagar', async (_e, pasta: string) => {
    const dir = pastaSegura(pasta)
    if (dirname(dir) !== resolve(pastaGravacoes()) || !existsSync(join(dir, 'projeto.json'))) throw new Error('Isso não é uma gravação da Luneta.')
    if (gravando()) throw new Error('Pare a gravação antes de apagar.')
    try { await apagarLink(dir) } catch {
      throw new Error('Este vídeo tem um link de compartilhamento e não consegui apagá-lo (sem internet?). Conecte-se e tente de novo.')
    }
    // Nos testes a pasta é temporária: apaga direto, sem encher a Lixeira de quem roda os testes.
    if (pastaTeste) rmSync(dir, { recursive: true, force: true })
    else await shell.trashItem(dir)
    esquecerGravacao(pastaGravacoes(), basename(dir))
  })

  // Juntar gravações (tela inicial): uma gravação nova, feita das escolhidas nesta ordem.
  // A gravação nova só aparece na lista em 'gravacoes:concluirJuntar', já com a edição somada pela interface.
  ipcMain.handle('gravacoes:juntar', async (e, pastas: string[]) => {
    if (!Array.isArray(pastas) || pastas.length < 2 || pastas.length > 50) throw new Error('Escolha pelo menos duas gravações para juntar.')
    const dirs = pastas.map((p) => {
      const dir = pastaSegura(String(p))
      if (dirname(dir) !== resolve(pastaGravacoes()) || !existsSync(join(dir, 'projeto.json'))) throw new Error('Isso não é uma gravação da Luneta.')
      return dir
    })
    if (gravando() || preparandoGravacao) throw new Error('Pare a gravação antes de juntar.')
    return juntarGravacoes(dirs, (p) => { if (!e.sender.isDestroyed()) e.sender.send('juntar:progresso', p) })
  })
  ipcMain.handle('gravacoes:concluirJuntar', (_e, pasta: string, edicao: Record<string, unknown> | null) =>
    concluirJuntar(pastaSegura(String(pasta)), edicao && typeof edicao === 'object' ? edicao : null))
  ipcMain.handle('gravacoes:descartarJuntar', (_e, pasta: string) => descartarJuntar(pastaSegura(String(pasta))))
  ipcMain.handle('gravacoes:cancelarJuntar', () => cancelarJuntar())

  ipcMain.handle('projeto:abrir', (_e, pasta: string) => {
    const dir = pastaSegura(pasta)
    const projeto = JSON.parse(readFileSync(join(dir, 'projeto.json'), 'utf8')) as Projeto
    const comoArrayBuffer = (b: Buffer): ArrayBuffer => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer
    const video = comoArrayBuffer(readFileSync(join(dir, 'gravacao.mp4')))
    const caminhoAudio = projeto.audio && join(dir, projeto.audio.arquivo)
    const audio = caminhoAudio && existsSync(caminhoAudio) ? comoArrayBuffer(readFileSync(caminhoAudio)) : null
    const caminhoCamera = projeto.camera && join(dir, projeto.camera.arquivo)
    const camera = caminhoCamera && existsSync(caminhoCamera) ? comoArrayBuffer(readFileSync(caminhoCamera)) : null
    const caminhoSistema = projeto.sistema && join(dir, projeto.sistema.arquivo)
    const sistema = caminhoSistema && existsSync(caminhoSistema) ? comoArrayBuffer(readFileSync(caminhoSistema)) : null
    const lerJson = <T,>(nome: string): T | null =>
      existsSync(join(dir, nome)) ? (JSON.parse(readFileSync(join(dir, nome), 'utf8')) as T) : null
    return {
      projeto, video, audio, camera, sistema,
      legendas: { pt: lerJson<Palavra[]>(arquivoLegendas('pt')), en: lerJson<Palavra[]>(arquivoLegendas('en')) },
      edicao: lerJson<Record<string, unknown>>('edicao.json')
    }
  })

  ipcMain.handle('legendas:gerar', async (e, pasta: string, idioma: Idioma) => {
    const dir = pastaSegura(pasta)
    const palavras = await gerarLegendas(dir, idioma, (p) => e.sender.send('legendas:progresso', p))
    writeFileSync(join(dir, arquivoLegendas(idioma)), JSON.stringify(palavras))
    return palavras
  })

  ipcMain.handle('legendas:salvar', (_e, pasta: string, palavras: Palavra[], idioma: Idioma) => {
    writeFileSync(join(pastaSegura(pasta), arquivoLegendas(idioma)), JSON.stringify(palavras))
  })

  // Ajustes do editor (fundo, zoom, estilo das legendas, textos, cortes...), por projeto.
  ipcMain.handle('edicao:salvar', (_e, pasta: string, edicao: Record<string, unknown>) => {
    writeFileSync(join(pastaSegura(pasta), 'edicao.json'), JSON.stringify(edicao))
  })

  // Arquivos intermediários da exportação: o vídeo sem som (MP4) e a base do GIF.
  const INTERMEDIARIOS = { mp4: 'Luneta.sem-audio.mp4', gif: 'Luneta.gif.tmp.mp4' } as const
  type Intermediario = keyof typeof INTERMEDIARIOS

  ipcMain.on('codificador:abrir', (e, p: { pasta: string; qual: Intermediario; largura: number; altura: number; fps: number }) => {
    const [porta] = e.ports
    if (!porta) return
    try {
      void atenderCodificador(porta, join(pastaSegura(p.pasta), INTERMEDIARIOS[p.qual]), p.largura, p.altura, p.fps)
    } catch (err) {
      porta.postMessage({ erro: (err as Error).message })
      porta.close()
    }
  })

  /** `dados` = MP4 feito na interface; null = já foi codificado pelo ffmpeg no arquivo intermediário. */
  function intermediario(dir: string, qual: Intermediario, dados: ArrayBuffer | null): string {
    const caminho = join(dir, INTERMEDIARIOS[qual])
    if (dados) writeFileSync(caminho, Buffer.from(dados))
    else if (!existsSync(caminho)) throw new Error('O vídeo codificado não foi encontrado.')
    return caminho
  }

  ipcMain.handle('exportacao:gif', async (_e, pasta: string, dados: ArrayBuffer | null) => {
    const dir = pastaSegura(pasta)
    const temporario = intermediario(dir, 'gif', dados)
    const destino = join(dir, 'Luneta.gif')
    try {
      await converterGif(temporario, destino)
    } finally {
      rmSync(temporario, { force: true })
    }
    return destino
  })

  ipcMain.handle('exportacao:salvar', async (
    _e, pasta: string, dados: ArrayBuffer | null, pedacos: Pedaco[], srt: string | null, volumes: Volumes = { microfone: 1, sistema: 1 }, voz: ModoVoz = 'original',
    musicaEscolhida: MusicaExportacao | null = null
  ) => {
    const dir = pastaSegura(pasta)
    const projeto = JSON.parse(readFileSync(join(dir, 'projeto.json'), 'utf8')) as Projeto
    const destino = join(dir, 'Luneta.mp4')
    // Legendas também em arquivo .srt, para subir no YouTube como legenda opcional.
    if (srt) writeFileSync(join(dir, 'Luneta.srt'), srt)
    else rmSync(join(dir, 'Luneta.srt'), { force: true })
    // Fontes de áudio que existem e não estão mudas.
    const trilhas: TrilhaAudio[] = [
      projeto.audio && { arquivo: await vozNoModo(join(dir, projeto.audio.arquivo), MODOS_VOZ.includes(voz) ? voz : 'original'), inicioSeg: projeto.audio.inicioMs / 1000, volume: volumes.microfone },
      projeto.sistema && { arquivo: join(dir, projeto.sistema.arquivo), inicioSeg: projeto.sistema.inicioMs / 1000, volume: volumes.sistema }
    ].filter((t): t is TrilhaAudio => !!t && t.volume > 0 && existsSync(t.arquivo))
    const arquivoMusica = musicaEscolhida && musicaEscolhida.volume > 0 ? caminhoMusica(String(musicaEscolhida.id)) : null
    // A prévia ainda toca a música já carregada; sem o arquivo, o vídeo sairia diferente sem avisar.
    if (musicaEscolhida && musicaEscolhida.volume > 0 && !arquivoMusica) {
      throw new Error('a música de fundo escolhida não foi encontrada (foi apagada ou movida da pasta). Escolha outra na aba Áudio.')
    }
    const musica = arquivoMusica ? { arquivo: arquivoMusica, volume: Math.min(1, Number(musicaEscolhida!.volume)) } : null
    const temporario = intermediario(dir, 'mp4', dados)
    if (!trilhas.length && !musica) {
      rmSync(destino, { force: true })
      renameSync(temporario, destino)
      return destino
    }
    try {
      await juntarAudio(temporario, trilhas, pedacos, destino, musica)
    } finally {
      rmSync(temporario, { force: true })
    }
    return destino
  })

  // ---- Música de fundo ----
  ipcMain.handle('musicas:listar', () => listarMusicas())
  ipcMain.handle('musicas:ler', (_e, id: string) => lerMusica(String(id)))
  ipcMain.handle('musicas:adicionar', () => adicionarMusica(janela))
  ipcMain.handle('musicas:abrirPasta', () => abrirPastaMusicas())

  // ---- Licença Pro ----
  ipcMain.handle('licenca:estado', () => estadoLicenca())
  ipcMain.handle('oferta:ler', () => lerOferta())
  ipcMain.handle('licenca:ativar', async (_e, chave: string) => avisarLicenca(await ativarLicenca(String(chave ?? '').slice(0, 64))))
  ipcMain.handle('licenca:desativar', async () => avisarLicenca(await desativarLicenca()))

  // ---- Atualização automática ----
  ipcMain.handle('atualizacao:pronta', () => versaoPronta())
  ipcMain.handle('atualizacao:instalar', () => instalarAgora())

  // ---- Link para compartilhar ----
  let envioLink: AbortController | null = null
  ipcMain.handle('link:ler', (_e, pasta: string) => lerLink(pastaSegura(pasta)))
  ipcMain.handle('link:criar', async (e, pasta: string, meta: { titulo: string; duracao: number; largura: number; altura: number }) => {
    envioLink?.abort()
    const sinal = (envioLink = new AbortController())
    try {
      const estado = await criarLink(pastaSegura(pasta), meta, (p) => e.sender.send('link:progresso', p), sinal.signal)
      if (estado.link) clipboard.writeText(estado.link.url)
      return estado
    } finally {
      if (envioLink === sinal) envioLink = null
    }
  })
  ipcMain.handle('link:cancelar', () => envioLink?.abort())
  ipcMain.handle('link:apagar', (_e, pasta: string) => apagarLink(pastaSegura(pasta)))
  ipcMain.handle('link:copiar', (_e, pasta: string) => {
    const { link } = lerLink(pastaSegura(pasta))
    if (link) clipboard.writeText(link.url)
  })
  ipcMain.handle('link:abrir', (_e, pasta: string) => {
    const { link } = lerLink(pastaSegura(pasta))
    // Só abre endereços do próprio servidor de links.
    if (link && link.url.startsWith(SERVIDOR_LINKS + '/v/')) void shell.openExternal(link.url)
  })

  ipcMain.handle('arquivo:mostrar', (_e, caminho: string) => {
    shell.showItemInFolder(pastaSegura(caminho))
  })

  // Copia o arquivo (não o caminho) para a área de transferência do Windows: Ctrl+V no WhatsApp,
  // no e-mail ou numa pasta cola o vídeo. O Electron só escreve texto e imagem, então quem põe a
  // lista de arquivos (CF_HDROP) é o Set-Clipboard do PowerShell; o caminho vai por variável de
  // ambiente, sem passar pela linha de comando.
  ipcMain.handle('arquivo:copiar', (_e, caminho: string) => {
    const arquivo = pastaSegura(caminho)
    if (!existsSync(arquivo)) throw new Error('O vídeo exportado não foi encontrado.')
    return new Promise<void>((ok, erro) => {
      execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', 'Set-Clipboard -LiteralPath $env:LUNETA_ARQUIVO'],
        { env: { ...process.env, LUNETA_ARQUIVO: arquivo }, windowsHide: true, timeout: 15_000 },
        (falha) => (falha ? erro(new Error('O Windows não deixou copiar o vídeo. Tente "Salvar o vídeo".')) : ok()))
    })
  })

  // "Salvar o vídeo": a pessoa escolhe onde (começa na pasta Vídeos) e o MP4 é copiado para lá.
  // Só o último lugar escolhido por ela pode ser aberto depois ("Mostrar na pasta").
  let ultimoSalvo: string | null = null
  ipcMain.handle('arquivo:mostrarSalvo', () => { if (ultimoSalvo) shell.showItemInFolder(ultimoSalvo) })
  ipcMain.handle('arquivo:salvarComo', async (_e, caminho: string, nome: string) => {
    const arquivo = pastaSegura(caminho)
    const sugestao = String(nome ?? '').replace(/[\\/:*?"<>|]/g, '-').slice(0, 120) || 'Luneta.mp4'
    const { canceled, filePath } = await dialog.showSaveDialog(janela, {
      title: 'Salvar o vídeo',
      defaultPath: join(app.getPath('videos'), sugestao),
      filters: [{ name: 'Vídeo MP4', extensions: ['mp4'] }]
    })
    if (canceled || !filePath) return null
    await copyFile(arquivo, filePath)
    ultimoSalvo = filePath
    return filePath
  })
}

app.whenReady().then(() => {
  electronApp.setAppUserModelId('com.luneta.app')
  nativeTheme.themeSource = 'dark' // menus e controles escuros mesmo com o Windows no tema claro
  // Som do sistema: quando a interface pede getDisplayMedia, entregamos a tela principal com o
  // áudio em "loopback" (tudo que sai pelas caixas de som), sem abrir janela de escolha.
  session.defaultSession.setDisplayMediaRequestHandler(async (_pedido, responder) => {
    const [tela] = await desktopCapturer.getSources({ types: ['screen'] })
    responder(tela ? { video: tela, audio: 'loopback' } : {})
  })
  app.on('browser-window-created', (_, w) => optimizer.watchWindowShortcuts(w))
  registrarIpc()
  recuperacao = recuperarInterrompidas().catch(() => [])
  // A Luneta caiu com os ícones da área de trabalho escondidos: mostra de novo.
  void mostrarIcones().catch(() => {})
  criarJanela()
  // Se outro programa já usa o atalho, ele só não fica disponível (o botão Gravar continua).
  globalShortcut.register(ATALHO_GRAVAR, atalhoGravar)
  // Renova o certificado da licença ao abrir e a cada 6 horas (sem internet, nada muda).
  const renovar = (): void => void renovarLicenca().then(avisarLicenca).catch(() => {})
  janela.webContents.once('did-finish-load', renovar)
  setInterval(renovar, 6 * 3600 * 1000)
  iniciarAtualizacoes((versao) => {
    if (janela && !janela.isDestroyed()) janela.webContents.send('atualizacao:pronta', versao)
  })
})

app.on('will-quit', () => { globalShortcut.unregisterAll(); encerrarAdb(); encerrarAjudante(); encerrarJuntar() })
app.on('window-all-closed', () => app.quit())
