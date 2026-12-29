// Tipos compartilhados entre o processo principal (Node) e a interface (React).

export type EventoMouse =
  | { t: number; tipo: 'mover'; x: number; y: number }
  | { t: number; tipo: 'apertar' | 'soltar'; botao: 'esquerdo' | 'direito' | 'meio'; x: number; y: number }

/** Conteúdo de `projeto.json`, salvo ao lado de `gravacao.mp4`. */
export interface Projeto {
  versao: 1
  criadoEm: string
  /** Retângulo da tela gravada, em pixels físicos (mesmo sistema das coordenadas do mouse). */
  tela: { x: number; y: number; largura: number; altura: number }
  encoder: string
  duracaoSeg?: number
  /** Tempos em ms a partir do primeiro quadro do vídeo; coordenadas relativas à tela gravada. */
  eventos: EventoMouse[]
  /** Áudio do microfone, gravado em arquivo separado. `inicioMs`: em que ponto do vídeo o áudio começa. */
  audio?: { arquivo: string; microfone: string; inicioMs: number }
  /** Webcam, gravada em arquivo separado. `inicioMs`: em que ponto do vídeo a câmera começa. */
  camera?: {
    arquivo: string; dispositivo: string; inicioMs: number
    /**
     * Gravação com pausas: os trechos da câmera foram juntos num arquivo só. Para cada trecho do
     * vídeo, `videoSeg` é onde ele começa no vídeo e `cameraSeg` onde começa no arquivo da câmera
     * (null: a câmera não gravou nesse trecho). Sem `trechos`, vale `inicioMs`.
     */
    trechos?: { videoSeg: number; cameraSeg: number | null }[]
  }
  /** Som do sistema (o que sai pelas caixas de som), gravado à parte. */
  sistema?: { arquivo: string; inicioMs: number }
  /** Atalhos e teclas especiais (Ctrl+C, Enter, Esc...), com o tempo em ms. */
  teclas?: EventoTecla[]
  /** Instantes (ms) em que uma tecla comum foi digitada. Qual tecla não é guardado (privacidade: senhas). */
  digitacao?: number[]
  /** Marcadores postos durante a gravação (atalho Ctrl+Shift+M ou botão da barrinha), em ms. */
  marcadores?: number[]
  /** A gravação foi interrompida (PC travou, faltou luz) e a Luneta recuperou ao abrir. */
  recuperada?: boolean
  /**
   * Gravação do celular Android pelo cabo (no lugar da tela do computador). Não tem mouse nem
   * cliques; o som do celular vem em `sistema`. `android`: versão ("14"), se lida.
   */
  celular?: { nome: string; android: string | null }
  /** Gravação feita juntando outras (tela inicial, "Juntar gravações"): de onde veio cada parte. */
  juntada?: { nome: string; inicioSeg: number; duracaoSeg: number }[]
}

/** Uma gravação que entrou numa juntada, para a interface somar a edição de cada parte. */
export interface ParteJuntada {
  pasta: string
  inicioSeg: number
  duracaoSeg: number
  edicao: Record<string, unknown> | null
  /** Instantes (s, no tempo da parte) dos cliques do botão esquerdo dentro da tela gravada. */
  cliques: number[]
  /** Onde a imagem da parte ficou no vídeo juntado, em fração dele (inteira: 0, 0, 1, 1). */
  conteudo: { x: number; y: number; w: number; h: number }
  /** Legendas da parte (no tempo dela; português ou, sem ele, inglês), para os cortes de silêncio de cada uma. */
  palavras: Palavra[] | null
}

export interface ResultadoJuntar {
  pasta: string
  partes: ParteJuntada[]
}

/** Andamento do "Juntar gravações": a etapa (em palavras) e quanto dela já foi (null = sem medida). */
export interface ProgressoJuntar {
  etapa: string
  fracao: number | null
}

/**
 * Em que ponto do arquivo da câmera está o instante `t` (s) do vídeo; null se a câmera não
 * gravou nesse trecho. Gravações com pausas usam o mapa de trechos; as outras, `inicioMs`.
 */
export function tempoNaCamera(camera: NonNullable<Projeto['camera']>, t: number): number | null {
  const lista = camera.trechos
  if (!lista?.length) return t - camera.inicioMs / 1000
  let i = 0
  while (i + 1 < lista.length && lista[i + 1].videoSeg <= t) i++
  const tr = lista[i]
  return tr.cameraSeg === null ? null : t - tr.videoSeg + tr.cameraSeg
}

export interface EventoTecla {
  t: number
  teclas: string[]
}

/** Trecho da gravação que entra no vídeo final, tocado na `velocidade` indicada (1 = normal). */
export interface Pedaco {
  inicio: number
  fim: number
  velocidade: number
}

/**
 * Como a voz do microfone sai: original, sem ruído (ventilador, teclado, ambiente) ou "aula"
 * (sem ruído, com a voz em destaque e o volume por igual). Tudo processado no computador.
 */
export type ModoVoz = 'original' | 'limpa' | 'aula'

/** Volume de cada fonte de áudio na exportação (1 = original, 0 = mudo). */
export interface Volumes {
  microfone: number
  sistema: number
  /** Música de fundo (padrão 5%); ausente nas edições antigas. */
  musica?: number
}

/** Uma música de fundo da lista do editor: as que vêm com a Luneta ou as da pasta "Suas músicas". */
export interface MusicaDisponivel {
  id: string // 'luneta:<id>' ou 'minha:<nome do arquivo>'
  nome: string
  categoria: string
}

/** A música escolhida, para a exportação. */
export interface MusicaExportacao {
  id: string
  volume: number
}

/** Uma palavra falada, com o tempo em segundos no vídeo (legendas.json). */
export interface Palavra {
  inicio: number
  fim: number
  texto: string
}

export type Idioma = 'pt' | 'en'

/** Andamento das legendas: baixando o reconhecimento de voz (só na primeira vez) ou ouvindo o áudio. */
export interface ProgressoLegendas {
  etapa: 'modelo' | 'audio'
  fracao: number
}

/** Trecho de tempo do vídeo, em segundos. */
export interface Trecho {
  inicio: number
  fim: number
}

/** Trecho do vídeo a manter, em segundos. */
export interface Corte {
  inicio: number
  fim: number
}

export interface ResumoGravacao {
  pasta: string
  nome: string
  criadoEm: string
  duracaoSeg: number | null
  /** Miniatura em data URL (JPEG), ou null se ainda não existir. */
  miniatura: string | null
  exportado: boolean
  /** Tem link de compartilhamento ativo (apagar a gravação apaga o link também). */
  temLink: boolean
}

/** Categoria criada pela pessoa para organizar as gravações. */
export interface Categoria {
  id: string
  nome: string
}

/** organizacao.json: categorias, a categoria de cada gravação e os nomes dados a elas (chave = nome da pasta). */
export interface Organizacao {
  categorias: Categoria[]
  categoriaDe: Record<string, string>
  tituloDe: Record<string, string>
}

export interface EstadoGravacao {
  gravando: boolean
  inicio?: number
}

/** Link para compartilhar um vídeo exportado (link.json na pasta do projeto). */
export interface LinkCompartilhado {
  id: string
  url: string
  /** Token que permite apagar o vídeo do servidor (só fica neste computador). */
  dono: string
  criadoEm: string
  /** Link da versão grátis: some nesta data (ms). null = permanente (Pro). */
  expiraEm: number | null
  /** Tamanho e data do Luneta.mp4 enviado, para saber se ele mudou depois. */
  tamanho: number
  modificadoMs: number
}

export interface EstadoLink {
  link: LinkCompartilhado | null
  /** O vídeo foi exportado de novo depois do link: o link mostra a versão antiga. */
  desatualizado: boolean
  /** Existe um Luneta.mp4 exportado para enviar. */
  temVideo: boolean
}

/** Licença Pro neste computador (conferida pelo processo principal). */
/** Oferta do momento que o servidor manda (ex.: Black Friday), mostrada na tela inicial do grátis. */
export interface Oferta {
  id: string
  titulo: string
  detalhe: string
  url: string
}

export interface EstadoLicenca {
  pro: boolean
  plano?: 'anual' | 'vitalicio'
  /** E-mail mascarado (lu***@gmail.com). */
  email?: string
  /** Fim do plano anual (ms); null = vitalício. */
  expiraEm?: number | null
  /** Até quando funciona sem internet (ms). */
  validoAte?: number
  /** Algo para mostrar à pessoa (venceu, precisa de internet...). */
  aviso?: string
}
