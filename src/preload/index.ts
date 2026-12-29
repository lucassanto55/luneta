import { contextBridge, ipcRenderer } from 'electron'
import type { Celular } from '../shared/aparelhos'
import type { EstadoLicenca, EstadoLink, Oferta, Idioma, Organizacao, Palavra, Pedaco, ProgressoJuntar, ProgressoLegendas, Projeto, ResultadoJuntar, ResumoGravacao, Volumes, ModoVoz, MusicaDisponivel, MusicaExportacao } from '../shared/tipos'

// Codificador da exportação: a página cria um MessageChannel e manda uma ponta para cá por
// window.postMessage; repassamos ao processo principal. Os quadros vão direto pela porta, sem
// passar por este script (é o padrão da documentação do Electron para páginas isoladas).
window.addEventListener('message', (e) => {
  if (e.source !== window || e.data?.luneta !== 'codificador:abrir' || !e.ports[0]) return
  const { pasta, qual, largura, altura, fps } = e.data
  ipcRenderer.postMessage('codificador:abrir', { pasta, qual, largura, altura, fps }, [e.ports[0]])
})

/** Área da tela para gravar, em pixels da tela (DIP) a partir do canto da tela telaId. */
export interface AreaTela { telaId: number; x: number; y: number; largura: number; altura: number }

/** Uma janela aberta que pode ser gravada sozinha (hwnd = número dela no Windows). */
export interface JanelaAberta { hwnd: string; nome: string; miniatura: string | null; icone: string | null; minimizada: boolean }

const api = {
  listarMicrofones: (): Promise<string[]> => ipcRenderer.invoke('microfones:listar'),
  listarCameras: (): Promise<string[]> => ipcRenderer.invoke('cameras:listar'),
  /** Celulares Android ligados pelo cabo (com a situação de cada um: pronto, sem autorização...). */
  listarCelulares: (): Promise<Celular[]> => ipcRenderer.invoke('celulares:listar'),
  /** Miniaturas da linha do tempo, feitas pelo ffmpeg por fora da prévia (e guardadas na pasta). */
  fitaDaGravacao: (pasta: string, quantas: number, duracao: number): Promise<string[]> => ipcRenderer.invoke('fita:gerar', pasta, quantas, duracao),
  /**
   * `contagem`: segundos de contagem regressiva antes de começar (0 = sem contagem). `notas`: mostrar as notas da aula.
   * `celular`: número de série do celular a gravar no lugar da tela (null = a tela do computador).
   * `janela`: grava só essa janela (trazida para a frente). `icones`: esconde os ícones da área de trabalho enquanto grava.
   */
  iniciarGravacao: (
    microfone: string | null, camera: string | null, sistema: boolean, contagem = 3, notas = false, area: AreaTela | null = null, celular: string | null = null,
    janela: { hwnd: string; nome: string } | null = null, icones = false
  ): Promise<void> => ipcRenderer.invoke('gravacao:iniciar', microfone, camera, sistema, contagem, notas, area, celular, janela?.hwnd ?? null, janela?.nome ?? '', icones),
  /** Abre a camada para arrastar a área a gravar; devolve a área (ou null se cancelar). */
  escolherArea: (): Promise<AreaTela | null> => ipcRenderer.invoke('area:escolher'),
  /** Janelas abertas de outros programas (com miniatura), para gravar só uma delas. */
  listarJanelas: (): Promise<JanelaAberta[]> => ipcRenderer.invoke('janelas:listar'),
  /** Usada pela própria camada de escolha para devolver o retângulo (ou null). */
  resultadoArea: (r: { x: number; y: number; largura: number; altura: number } | null): void => ipcRenderer.send('area:resultado', r),
  /** Pausa ou retoma (o mesmo botão). */
  alternarPausa: (): Promise<void> => ipcRenderer.invoke('gravacao:pausar'),
  marcarMomento: (): Promise<void> => ipcRenderer.invoke('gravacao:marcar'),
  estadoGravacao: (): Promise<{ pausada: boolean; segundos: number }> => ipcRenderer.invoke('gravacao:estado'),
  aoEstadoGravacao: (fn: (e: { pausada: boolean; segundos: number }) => void): (() => void) => {
    const h = (_: unknown, e: { pausada: boolean; segundos: number }): void => fn(e)
    ipcRenderer.on('barra:estado', h)
    return () => ipcRenderer.removeListener('barra:estado', h)
  },
  aoMarcar: (fn: () => void): (() => void) => {
    const h = (): void => fn()
    ipcRenderer.on('barra:marcou', h)
    return () => ipcRenderer.removeListener('barra:marcou', h)
  },
  /** O som do sistema (gravado aqui na interface) pausa e retoma junto com a gravação. */
  aoPausarSomSistema: (fn: (pausar: boolean) => void): (() => void) => {
    const h = (_: unknown, pausar: boolean): void => fn(pausar)
    ipcRenderer.on('sistema:pausa', h)
    return () => ipcRenderer.removeListener('sistema:pausa', h)
  },
  /** Ctrl+Shift+X apertado com a Luneta parada: a tela inicial começa a gravar. */
  aoAtalhoGravar: (fn: () => void): (() => void) => {
    const h = (): void => fn()
    ipcRenderer.on('atalho:gravar', h)
    return () => ipcRenderer.removeListener('atalho:gravar', h)
  },
  /** Quando a gravação para, o processo principal pede o som do sistema gravado pela interface. */
  aoPedirSomSistema: (fn: () => Promise<{ dados: ArrayBuffer; inicioEpoch: number } | null>): (() => void) => {
    const h = async (): Promise<void> => {
      const som = await fn().catch(() => null)
      await ipcRenderer.invoke('sistema:entregar', som)
    }
    ipcRenderer.on('sistema:parar', h)
    return () => ipcRenderer.removeListener('sistema:parar', h)
  },
  pararGravacao: (): Promise<void> => ipcRenderer.invoke('gravacao:parar'),
  /** Salvamento contínuo do som do sistema: o início e cada pedaço de 1 s vão para o disco na hora. */
  inicioSomSistema: (epoch: number): void => ipcRenderer.send('sistema:inicio', epoch),
  pedacoSomSistema: (dados: ArrayBuffer): void => ipcRenderer.send('sistema:pedaco', dados),
  /** Gravações interrompidas (PC travou, faltou luz) que a Luneta recuperou ao abrir. */
  gravacoesRecuperadas: (): Promise<{ pasta: string; duracaoSeg: number }[]> => ipcRenderer.invoke('gravacoes:recuperadas'),
  /** Há uma gravação interrompida sendo recuperada agora (ao abrir)? */
  recuperandoGravacao: (): Promise<boolean> => ipcRenderer.invoke('gravacoes:recuperando'),
  /** Avisa que uma exportação começou ou terminou (fechar o app no meio pergunta antes). */
  avisarExportacao: (andamento: boolean): void => ipcRenderer.send('exportacao:andamento', andamento),
  aoAvisoGravacao: (fn: (msg: string) => void): (() => void) => {
    const h = (_: unknown, msg: string): void => fn(msg)
    ipcRenderer.on('gravacao:aviso', h)
    return () => ipcRenderer.removeListener('gravacao:aviso', h)
  },
  listarGravacoes: (): Promise<ResumoGravacao[]> => ipcRenderer.invoke('gravacoes:listar'),
  /** Manda a gravação para a Lixeira do Windows (e apaga o link de compartilhamento dela, se houver). */
  apagarGravacao: (pasta: string): Promise<void> => ipcRenderer.invoke('gravacoes:apagar', pasta),
  /** Junta as gravações (nesta ordem) numa gravação nova; as originais não mudam. */
  juntarGravacoes: (pastas: string[], aoProgredir: (p: ProgressoJuntar) => void): Promise<ResultadoJuntar> => {
    const h = (_: unknown, p: ProgressoJuntar): void => aoProgredir(p)
    ipcRenderer.on('juntar:progresso', h)
    return ipcRenderer.invoke('gravacoes:juntar', pastas).finally(() => ipcRenderer.removeListener('juntar:progresso', h))
  },
  /** Grava a edição somada e o projeto: só então a gravação juntada passa a existir. */
  concluirJuntar: (pasta: string, edicao: Record<string, unknown> | null): Promise<string> => ipcRenderer.invoke('gravacoes:concluirJuntar', pasta, edicao),
  descartarJuntar: (pasta: string): Promise<void> => ipcRenderer.invoke('gravacoes:descartarJuntar', pasta),
  cancelarJuntar: (): Promise<void> => ipcRenderer.invoke('gravacoes:cancelarJuntar'),
  /** Categorias e nomes das gravações (o processo principal confere e devolve o que ficou salvo). */
  organizacao: {
    ler: (): Promise<Organizacao> => ipcRenderer.invoke('organizacao:ler'),
    salvar: (o: Organizacao): Promise<Organizacao> => ipcRenderer.invoke('organizacao:salvar', o)
  },
  abrirProjeto: (
    pasta: string
  ): Promise<{
    projeto: Projeto
    video: ArrayBuffer
    audio: ArrayBuffer | null
    camera: ArrayBuffer | null
    sistema: ArrayBuffer | null
    legendas: Record<Idioma, Palavra[] | null>
    edicao: Record<string, unknown> | null
  }> =>
    ipcRenderer.invoke('projeto:abrir', pasta),
  gerarLegendas: (pasta: string, idioma: Idioma, aoProgredir: (p: ProgressoLegendas) => void): Promise<Palavra[]> => {
    const h = (_: unknown, p: ProgressoLegendas): void => aoProgredir(p)
    ipcRenderer.on('legendas:progresso', h)
    return ipcRenderer.invoke('legendas:gerar', pasta, idioma).finally(() => ipcRenderer.removeListener('legendas:progresso', h))
  },
  salvarLegendas: (pasta: string, palavras: Palavra[], idioma: Idioma): Promise<void> =>
    ipcRenderer.invoke('legendas:salvar', pasta, palavras, idioma),
  salvarEdicao: (pasta: string, edicao: Record<string, unknown>): Promise<void> => ipcRenderer.invoke('edicao:salvar', pasta, edicao),
  /** Oferta do momento (Black Friday etc.); null quando não há. */
  oferta: (): Promise<Oferta | null> => ipcRenderer.invoke('oferta:ler'),
  /** Licença Pro (conferida e guardada pelo processo principal). */
  licenca: {
    estado: (): Promise<EstadoLicenca> => ipcRenderer.invoke('licenca:estado'),
    ativar: (chave: string): Promise<EstadoLicenca> => ipcRenderer.invoke('licenca:ativar', chave),
    desativar: (): Promise<EstadoLicenca> => ipcRenderer.invoke('licenca:desativar'),
    aoMudar: (fn: (e: EstadoLicenca) => void): (() => void) => {
      const h = (_: unknown, e: EstadoLicenca): void => fn(e)
      ipcRenderer.on('licenca:mudou', h)
      return () => ipcRenderer.removeListener('licenca:mudou', h)
    }
  },
  /** Versão nova já baixada, esperando reiniciar (null = nenhuma). */
  atualizacao: {
    pronta: (): Promise<string | null> => ipcRenderer.invoke('atualizacao:pronta'),
    instalar: (): Promise<boolean> => ipcRenderer.invoke('atualizacao:instalar'),
    aoFicarPronta: (fn: (versao: string) => void): (() => void) => {
      const h = (_: unknown, v: string): void => fn(v)
      ipcRenderer.on('atualizacao:pronta', h)
      return () => ipcRenderer.removeListener('atualizacao:pronta', h)
    }
  },
  /** Link para compartilhar o Luneta.mp4 do projeto (servidor de links da Luneta). */
  link: {
    ler: (pasta: string): Promise<EstadoLink> => ipcRenderer.invoke('link:ler', pasta),
    criar: (pasta: string, meta: { titulo: string; duracao: number; largura: number; altura: number }, aoProgredir: (p: number) => void): Promise<EstadoLink> => {
      const h = (_: unknown, p: number): void => aoProgredir(p)
      ipcRenderer.on('link:progresso', h)
      return ipcRenderer.invoke('link:criar', pasta, meta).finally(() => ipcRenderer.removeListener('link:progresso', h))
    },
    cancelar: (): Promise<void> => ipcRenderer.invoke('link:cancelar'),
    apagar: (pasta: string): Promise<void> => ipcRenderer.invoke('link:apagar', pasta),
    copiar: (pasta: string): Promise<void> => ipcRenderer.invoke('link:copiar', pasta),
    abrir: (pasta: string): Promise<void> => ipcRenderer.invoke('link:abrir', pasta)
  },
  /** `dados` null = o vídeo já foi codificado pelo ffmpeg (canal do codificador, acima). */
  salvarExportacao: (
    pasta: string, dados: ArrayBuffer | null, pedacos: Pedaco[], srt: string | null, volumes: Volumes, voz: ModoVoz = 'original', musica: MusicaExportacao | null = null
  ): Promise<string> =>
    ipcRenderer.invoke('exportacao:salvar', pasta, dados, pedacos, srt, volumes, voz, musica),
  /** Música de fundo: as que vêm com a Luneta e as da pasta "Suas músicas" (Documentos\Luneta\Músicas). */
  musicas: {
    listar: (): Promise<MusicaDisponivel[]> => ipcRenderer.invoke('musicas:listar'),
    ler: (id: string): Promise<ArrayBuffer | null> => ipcRenderer.invoke('musicas:ler', id),
    /** Escolhe um arquivo no computador e copia para "Suas músicas"; devolve o id (null se cancelou). */
    adicionar: (): Promise<string | null> => ipcRenderer.invoke('musicas:adicionar'),
    abrirPasta: (): Promise<void> => ipcRenderer.invoke('musicas:abrirPasta')
  },
  /** Voz do microfone no modo pedido (sem ruído ou aula), preparada no computador; null se não há microfone. */
  vozNoModo: (pasta: string, modo: ModoVoz): Promise<ArrayBuffer | null> => ipcRenderer.invoke('audio:voz', pasta, modo),
  /** A partir do MP4 no tamanho e na taxa de quadros do GIF, salva Luneta.gif. */
  salvarGif: (pasta: string, dados: ArrayBuffer | null): Promise<string> => ipcRenderer.invoke('exportacao:gif', pasta, dados),
  mostrarArquivo: (caminho: string): Promise<void> => ipcRenderer.invoke('arquivo:mostrar', caminho),
  /** Põe o arquivo na área de transferência do Windows (para colar no WhatsApp, e-mail ou numa pasta). */
  copiarArquivo: (caminho: string): Promise<void> => ipcRenderer.invoke('arquivo:copiar', caminho),
  /** Pergunta onde salvar (começa em Vídeos) e copia o arquivo; null se a pessoa cancelar. */
  salvarArquivoComo: (caminho: string, nome: string): Promise<string | null> => ipcRenderer.invoke('arquivo:salvarComo', caminho, nome),
  /** Abre no Explorador o último vídeo salvo com salvarArquivoComo. */
  mostrarSalvo: (): Promise<void> => ipcRenderer.invoke('arquivo:mostrarSalvo'),
  aoConcluirGravacao: (fn: (pasta: string) => void): (() => void) => {
    const h = (_: unknown, pasta: string): void => fn(pasta)
    ipcRenderer.on('gravacao:concluida', h)
    return () => ipcRenderer.removeListener('gravacao:concluida', h)
  },
  aoErroGravacao: (fn: (msg: string) => void): (() => void) => {
    const h = (_: unknown, msg: string): void => fn(msg)
    ipcRenderer.on('gravacao:erro', h)
    return () => ipcRenderer.removeListener('gravacao:erro', h)
  }
}

export type Api = typeof api

contextBridge.exposeInMainWorld('api', api)
