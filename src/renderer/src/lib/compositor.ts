// O "motor" visual da Luneta. A mesma função desenha a prévia do editor e cada
// quadro da exportação, então o que você vê é exatamente o que sai no vídeo.

import type { EventoMouse, ModoVoz, Projeto, Volumes } from '../../../shared/tipos'
import { VOLUME_MUSICA_PADRAO } from '../../../shared/musicas'
import { desenharLegenda, type EstiloLegenda, type Frase } from './legendas'
import { desenharTextos, type TextoTela } from './textos'
import { CAMERA_PADRAO, desenharCamera, efeitoZoom, presencaDaVoz, raioDaForma, retanguloCamera, type EstiloCamera, type QuadroCamera } from './camera'
import { misturaDeLayouts, misturarRetangulos, regioesDivididas, type ConfigLayout, type Retangulo, type TrechoLayout } from './layouts'
import { desenharAreasOcultas, type AreaOculta, type Geometria } from './ocultar'
import { TECLAS_PADRAO, desenharTeclas, type Atalho, type EstiloTeclas } from './teclas'
import { desenharMarcaDagua } from './marcaDagua'
import { desenharMarcaPropria, type MarcaPropria } from './marcaPropria'
import { desenharFundoPro, ehFundoPro, type OpcoesFundoPro } from './fundosPro'

/** O que vai por cima da cena: legendas e títulos. */
export interface Sobreposicoes {
  legenda?: { frases: Frase[]; estilo: EstiloLegenda }
  textos?: TextoTela[]
  /**
   * Quadro da webcam no instante atual: null quando a câmera não tem imagem nesse momento,
   * ausente quando a gravação não tem câmera (ou ela não aparece): aí os layouts não valem.
   */
  camera?: { fonte: CanvasImageSource; w: number; h: number } | null
  /** Volume da voz a cada 1/30 s (para o balão pulsar ao falar) e onde o microfone começa. */
  voz?: { niveis: Float32Array; inicioSeg: number } | null
  /** Áreas com dados sensíveis (desfocadas, pixeladas ou com tarja). */
  areas?: AreaOculta[]
  /** Atalhos de teclado para mostrar na tela. */
  atalhos?: Atalho[]
  /**
   * Quanto tempo da gravação "passa" num quadro do vídeo final (1/60 s normalmente; mais em
   * trechos acelerados ou num GIF de poucos quadros). Define o rastro do desfoque de movimento.
   */
  obturador?: number
  /** Versão grátis: selo 'Feito com Luneta' no canto. */
  marcaDagua?: boolean
  /** Luneta Pro: o logo ou o nome da pessoa num canto da gravação. */
  marcaPropria?: { marca: MarcaPropria; logo: CanvasImageSource | null }
  /** Fundos da Pro: a imagem da pessoa ("Sua imagem") e as cores da marca. */
  fundoPro?: OpcoesFundoPro
  /**
   * Só na prévia do editor: redesenha o fundo animado da Pro no máximo estas vezes por segundo e
   * reaproveita a camada entre um quadro e outro (os fundos andam devagar, a diferença não se vê).
   * A exportação não passa isto e desenha o fundo em todos os quadros.
   */
  previaFundoHz?: number
}

export type Formato = '16:9' | '1:1' | '9:16'

export interface Ajustes {
  formato: Formato // 16:9 (YouTube, cursos), 1:1 (feed) ou 9:16 (Reels, TikTok, Shorts)
  zoom: number // quanto aproxima em cada clique (1 = sem zoom)
  segurarSeg: number // quanto tempo fica aproximado depois do clique
  anteciparSeg: number // começa a aproximar um pouco antes do clique
  suavidade: number // 1 = câmera rápida, 10 = bem lenta
  margem: number // % da largura usada como borda em volta do vídeo
  raio: number // cantos arredondados, em px na resolução final
  sombra: boolean
  fundo: string // id de um dos FUNDOS (grátis) ou de FUNDOS_PRO ('pro-…', animados)
  coresMarca?: [string, string] // fundo "Cores da sua marca" (Pro)
  cursor: number // tamanho do cursor (1 = normal)
  efeitoClique: boolean
  esconderCursorParado: boolean // o cursor some quando fica parado e volta ao mexer
  sincroniaMs: number // corrige atraso entre mouse e vídeo
  camera: EstiloCamera // balão da webcam e layout do vídeo inteiro
  layouts: TrechoLayout[] // trechos da faixa "Layouts": trocam o layout da câmera no meio do vídeo
  volumes: Volumes // volume do microfone e do som do sistema
  voz: ModoVoz // voz do microfone: original, sem ruído ou modo aula
  musica: string | null // música de fundo ('luneta:…' ou 'minha:…'); null = sem música
  musicaMuda: boolean // silencia a música sem perder a escolha nem o volume
  desfoqueMovimento: number // 0 = sem desfoque; 1 = rastro de um quadro inteiro (como uma câmera de cinema)
  teclas: EstiloTeclas // atalhos de teclado na tela
  moldura: MolduraCelular // moldura de aparelho em volta da gravação do celular
  celular?: boolean // gravação do celular: aparece inteira em qualquer formato (não é guardado pela pessoa; vem do projeto)
}

/** Moldura do celular em volta da tela gravada (só nas gravações do celular). */
export type MolduraCelular = 'escura' | 'clara' | 'nenhuma'

export const AJUSTES_PADRAO: Ajustes = {
  formato: '16:9',
  zoom: 2,
  segurarSeg: 1.6,
  anteciparSeg: 0.35,
  suavidade: 4,
  margem: 7,
  raio: 18,
  sombra: true,
  fundo: 'aurora',
  cursor: 1.3,
  efeitoClique: true,
  esconderCursorParado: false,
  sincroniaMs: 0,
  camera: CAMERA_PADRAO,
  layouts: [],
  // O som do sistema começa um pouco mais baixo, para a voz ficar na frente.
  volumes: { microfone: 1, sistema: 0.7, musica: VOLUME_MUSICA_PADRAO },
  voz: 'original',
  musica: null,
  musicaMuda: false,
  desfoqueMovimento: 0.5,
  teclas: TECLAS_PADRAO,
  moldura: 'nenhuma'
}

/** Fundo "mesh": uma cor base e manchas de cor suaves (x, y, raio em fração da largura). */
export interface Fundo {
  id: string
  nome: string
  base: string
  manchas: { x: number; y: number; r: number; cor: string }[]
}

export const FUNDOS: Fundo[] = [
  { id: 'aurora', nome: 'Aurora', base: '#1b1035', manchas: [
    { x: 0.1, y: 0.1, r: 0.75, cor: '#7c3aed' }, { x: 0.95, y: 0.2, r: 0.6, cor: '#ec4899' }, { x: 0.6, y: 1, r: 0.7, cor: '#f59e0b' }] },
  { id: 'brilho', nome: 'Brilho', base: '#2a0f1f', manchas: [
    { x: 0, y: 1, r: 0.8, cor: '#ff4d8d' }, { x: 1, y: 0, r: 0.8, cor: '#ffb547' }, { x: 0.5, y: 0.5, r: 0.4, cor: '#ff7a59' }] },
  { id: 'oceano', nome: 'Oceano', base: '#06202b', manchas: [
    { x: 0.15, y: 0.2, r: 0.7, cor: '#0ea5e9' }, { x: 0.9, y: 0.9, r: 0.75, cor: '#10b981' }, { x: 0.8, y: 0.1, r: 0.4, cor: '#6366f1' }] },
  { id: 'meia-noite', nome: 'Meia-noite', base: '#0b0d14', manchas: [
    { x: 0.2, y: 0, r: 0.6, cor: '#1e293b' }, { x: 0.9, y: 1, r: 0.6, cor: '#312e81' }] },
  { id: 'algodao', nome: 'Algodão', base: '#fbe7f3', manchas: [
    { x: 0, y: 0, r: 0.7, cor: '#fde68a' }, { x: 1, y: 0.3, r: 0.6, cor: '#c4b5fd' }, { x: 0.4, y: 1, r: 0.7, cor: '#f9a8d4' }] },
  { id: 'neve', nome: 'Neve', base: '#eef1f6', manchas: [
    { x: 0.1, y: 0.1, r: 0.6, cor: '#ffffff' }, { x: 0.9, y: 0.9, r: 0.7, cor: '#cbd5e1' }] }
]

const transparente = (hex: string): string => hex + '00'

/** O mesmo fundo em CSS, para as amostras do editor. */
export function fundoCss(f: Fundo): string {
  const camadas = f.manchas.map(
    (m) => `radial-gradient(circle at ${m.x * 100}% ${m.y * 100}%, ${m.cor} 0%, ${transparente(m.cor)} ${m.r * 100}%)`
  )
  return [...camadas, f.base].join(', ')
}

function desenharFundo(ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, f: Fundo, w: number, h: number): void {
  ctx.fillStyle = f.base
  ctx.fillRect(0, 0, w, h)
  for (const m of f.manchas) {
    const g = ctx.createRadialGradient(m.x * w, m.y * h, 0, m.x * w, m.y * h, m.r * w)
    g.addColorStop(0, m.cor)
    g.addColorStop(1, transparente(m.cor))
    ctx.fillStyle = g
    ctx.fillRect(0, 0, w, h)
  }
}

export const FPS_TRILHA = 60

interface Ponto { x: number; y: number }
/** Retângulo da gravação que aparece no quadro (px da gravação). */
export interface Camera { x: number; y: number; w: number; h: number }

/**
 * Um trecho de zoom da linha do tempo. Os automáticos nascem dos cliques; a pessoa pode mover,
 * esticar, apagar ou criar outros. `zoom` null = usa a "Aproximação" geral da aba Zoom.
 * `foco` null = segue o cursor (e mira o clique um pouco antes dele); senão, um ponto fixo da
 * gravação (fração 0–1).
 * `tipo` 'lupa': em vez de aproximar a tela, uma lupa redonda aumenta só o pedaço em volta do
 * cursor (ou do ponto fixo). `instantaneo`: entra e sai de uma vez, sem a animação.
 * Os dois são opcionais: projetos antigos não têm (= zoom com animação).
 */
export interface TrechoZoom {
  id: string
  inicio: number
  fim: number
  zoom: number | null
  foco: Ponto | null
  tipo?: 'zoom' | 'lupa'
  instantaneo?: boolean
}

export const ehLupa = (z: TrechoZoom): boolean => z.tipo === 'lupa'

export interface Trilhas {
  camera: Camera[]
  cursor: (Ponto | null)[]
  cliques: { t: number; x: number; y: number }[]
  /** Os zooms em uso (automáticos ou editados), em ordem; as lupas também estão aqui. */
  zooms: TrechoZoom[]
  /** Largura da vista sem zoom (para saber quanto a câmera está aproximada). */
  larguraBase: number
  /** Opacidade do cursor a cada 1/60 s (some parado). Vazio = sempre visível. */
  alfaCursor: number[]
}

type Mover = Extract<EventoMouse, { tipo: 'mover' }>

/** Rigidez da mola da câmera (a "Velocidade do zoom" da tela). */
const rigidezCamera = (ajustes: Ajustes): number => (160 / ajustes.suavidade ** 2) * 4

/**
 * Quanto antes do clique o zoom começa. A câmera leva um tempo para aproximar (a mola chega em
 * ~94% depois de 4,5/√rigidez s: 0,7 s na velocidade padrão); começar só 0,35 s antes deixava o
 * zoom em 1,7x no clique e terminando depois dele, como se viesse atrasado (visto em 17/10).
 * Agora ele começa a tempo de já estar perto do máximo quando o clique acontece.
 */
export function antecedenciaZoom(ajustes: Ajustes): number {
  return Math.max(ajustes.anteciparSeg, 4.5 / Math.sqrt(rigidezCamera(ajustes)))
}

/** Zooms automáticos: cada clique aproxima; cliques próximos viram um trecho só. */
export function zoomsAutomaticos(cliques: { t: number }[], ajustes: Ajustes): TrechoZoom[] {
  const lista: TrechoZoom[] = []
  const antes = antecedenciaZoom(ajustes)
  for (const c of cliques) {
    const inicio = Math.max(0, c.t - antes), fim = c.t + ajustes.segurarSeg
    const ultimo = lista.at(-1)
    if (ultimo && inicio <= ultimo.fim) ultimo.fim = Math.max(ultimo.fim, fim)
    else lista.push({ id: 'auto-' + lista.length, inicio, fim, zoom: null, foco: null })
  }
  return lista
}

/** Mola criticamente amortecida: chega no alvo suave, sem passar dele. */
function mola(rigidez: number): (atual: number, vel: number, alvo: number, dt: number) => [number, number] {
  const amort = 2 * Math.sqrt(rigidez)
  return (atual, vel, alvo, dt) => {
    const v = vel + (rigidez * (alvo - atual) - amort * vel) * dt
    return [atual + v * dt, v]
  }
}

/** Tamanho de referência de cada formato (as medidas são proporcionais, a resolução não importa). */
export const TAMANHO_FORMATO: Record<Formato, [number, number]> = {
  '16:9': [1920, 1080],
  '1:1': [1080, 1080],
  '9:16': [1080, 1920]
}

/**
 * Onde o vídeo fica dentro do quadro final. No 16:9 mostramos a tela inteira (mesma proporção
 * da gravação). No quadrado e no vertical, a área usa todo o espaço e a câmera recorta um
 * pedaço da tela, que segue o cursor; é isso que deixa o texto legível no celular.
 */
/**
 * Moldura do celular, com um Galaxy S25 Ultra como base (24/10, pedido do usuário): aro de metal
 * fino, borda de vidro preta em volta da tela (preta nas duas cores, como no aparelho), cantos
 * quase retos, botões de volume e de ligar na lateral direita e o furo da câmera no alto. Medidas
 * em fração da largura da tela: BORDA_MOLDURA é o total (aro + vidro), ARO_MOLDURA só o metal.
 */
const BORDA_MOLDURA = 0.034
const ARO_MOLDURA = 0.009
const RAIO_TELA_CELULAR = 0.06
const VIDRO_MOLDURA = '#050506'
const CORES_MOLDURA: Record<Exclude<MolduraCelular, 'nenhuma'>, { claro: string; escuro: string; botao: string }> = {
  escura: { claro: '#6b6e78', escuro: '#25272d', botao: '#3a3c44' }, // titânio preto
  clara: { claro: '#f4f5f7', escuro: '#a7abb4', botao: '#c3c6cd' } // titânio prata
}

export function areaVideo(ajustes: Ajustes, outW: number, outH: number, W: number, H: number): { x0: number; y0: number; cw: number; ch: number } {
  // Margem: % da largura no 16:9; % do lado menor nos outros (senão sobraria pouco vídeo no vertical).
  const m = (ajustes.margem / 100) * (ajustes.formato === '16:9' ? outW : Math.min(outW, outH))
  const livreW = Math.max(1, outW - 2 * m), livreH = Math.max(1, outH - 2 * m)
  // Gravação do celular aparece inteira em qualquer formato; a moldura
  // também precisa caber. (Só no celular: gravações da tela continuam preenchendo o 1:1 e o 9:16.)
  if (ajustes.formato === '16:9' || ajustes.celular || ajustes.moldura !== 'nenhuma') {
    const b = ajustes.moldura !== 'nenhuma' ? BORDA_MOLDURA * W : 0
    const escala = Math.min(livreW / (W + 2 * b), livreH / (H + 2 * b))
    const cw = W * escala, ch = H * escala
    return { x0: (outW - cw) / 2, y0: (outH - ch) / 2, cw, ch }
  }
  return { x0: m, y0: m, cw: livreW, ch: livreH }
}

/**
 * Calcula, para cada 1/60 s do vídeo, onde a câmera está e onde o cursor está.
 * W e H são as dimensões do vídeo gravado; as coordenadas do mouse são convertidas para elas.
 * `zoomsEditados` null = zooms automáticos pelos cliques.
 */
export function calcularTrilhas(
  projeto: Projeto, ajustes: Ajustes, duracaoSeg: number, W: number, H: number, zoomsEditados: TrechoZoom[] | null = null
): Trilhas {
  // Proporção da "janela" da câmera = proporção da área do vídeo no quadro final.
  const [refW, refH] = TAMANHO_FORMATO[ajustes.formato]
  const area = areaVideo(ajustes, refW, refH, W, H)
  const aspecto = area.cw / area.ch
  // Vista sem zoom: o maior retângulo com essa proporção que cabe na gravação.
  const h0 = Math.min(H, W / aspecto), w0 = h0 * aspecto
  const recorta = w0 < W - 1 || h0 < H - 1
  const ex = W / projeto.tela.largura, ey = H / projeto.tela.altura
  const desloc = ajustes.sincroniaMs / 1000
  const dentro = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < W && y < H
  const movimentos = projeto.eventos
    .filter((e): e is Mover => e.tipo === 'mover')
    .map((e) => ({ t: e.t / 1000 + desloc, x: e.x * ex, y: e.y * ey }))
  const cliques = projeto.eventos
    .filter((e) => e.tipo === 'apertar' && e.botao === 'esquerdo')
    .map((e) => ({ t: e.t / 1000 + desloc, x: e.x * ex, y: e.y * ey }))
    .filter((c) => dentro(c.x, c.y))
  const zooms = [...(zoomsEditados ?? zoomsAutomaticos(cliques, ajustes))].sort((a, b) => a.inicio - b.inicio)
  // A lupa não mexe na câmera: só os zooms de verdade movem a vista.
  const zoomsCamera = zooms.filter((z) => !ehLupa(z))

  const total = Math.max(1, Math.ceil(duracaoSeg * FPS_TRILHA))
  const dt = 1 / FPS_TRILHA
  const passoCam = mola(rigidezCamera(ajustes))
  const passoCur = mola(900)
  const antes = antecedenciaZoom(ajustes)

  const camera: Camera[] = []
  const cursor: (Ponto | null)[] = []
  // Cursor parado some: momentos em que ele andou (mais de 3 px) ou clicou. Depois de 1,8 s sem
  // nada, apaga em 0,4 s; volta em 0,15 s ao mexer.
  const alfaCursor: number[] = []
  const atividade: number[] = []
  if (ajustes.esconderCursorParado) {
    for (let i = 1; i < movimentos.length; i++) {
      if (Math.hypot(movimentos[i].x - movimentos[i - 1].x, movimentos[i].y - movimentos[i - 1].y) > 3) atividade.push(movimentos[i].t)
    }
    atividade.push(...cliques.map((c) => c.t), 0)
    atividade.sort((a, b) => a - b)
  }
  let iAtiv = 0, alfa = 1
  let z = 1, cx = W / 2, cy = H / 2, vz = 0, vx = 0, vy = 0
  let mx = movimentos[0]?.x ?? W / 2, my = movimentos[0]?.y ?? H / 2, vmx = 0, vmy = 0
  let iMov = 0, iClique = 0
  let fx = W / 2, fy = H / 2 // foco da câmera quando aproximada
  let anterior: TrechoZoom | undefined // trecho do quadro anterior (para o zoom instantâneo)

  for (let i = 0; i < total; i++) {
    const t = i * dt
    while (iMov + 1 < movimentos.length && movimentos[iMov + 1].t <= t) iMov++
    while (iClique < cliques.length && cliques[iClique].t < t) iClique++
    const real = movimentos[iMov]

    // Alvo da câmera: o trecho de zoom que cobre agora. Num ponto fixo, mira ele. Seguindo o
    // cursor: pouco antes de um clique mira o ponto do clique (onde o mouse vai chegar); depois
    // segue o cursor, para o mouse não sair do quadro enquanto está aproximado.
    // Sem zoom: no 16:9 mostra a tela toda; no quadrado/vertical segue o cursor também.
    const trecho = zoomsCamera.find((s) => t >= s.inicio && t <= s.fim)
    // No quadrado/vertical o recorte já amplia a tela; o zoom vem pela metade.
    const nivel = trecho ? trecho.zoom ?? ajustes.zoom : 1
    const zAlvo = trecho ? (recorta ? 1 + (nivel - 1) / 2 : nivel) : 1
    const proximo = cliques[iClique]
    const clique = trecho && !trecho.foco && proximo && proximo.t <= trecho.fim && proximo.t - t <= antes ? proximo : null
    const seguir = zAlvo > 1 || recorta
    if (trecho?.foco) { fx = trecho.foco.x * W; fy = trecho.foco.y * H }
    else if (clique) { fx = clique.x; fy = clique.y }
    else if (seguir && real && dentro(real.x, real.y)) {
      // Zona morta: o foco só anda quando o cursor sai do miolo (metade central) da vista.
      const mx2 = w0 / zAlvo / 4, my2 = h0 / zAlvo / 4
      fx = Math.min(Math.max(fx, real.x - mx2), real.x + mx2)
      fy = Math.min(Math.max(fy, real.y - my2), real.y + my2)
    }
    const alvo = seguir ? { z: zAlvo, x: fx, y: fy } : { z: 1, x: W / 2, y: H / 2 }
    // Zoom instantâneo: ao entrar e ao sair do trecho a câmera pula direto, sem a mola.
    if (trecho !== anterior && (trecho?.instantaneo || anterior?.instantaneo)) {
      z = alvo.z; cx = alvo.x; cy = alvo.y; vz = vx = vy = 0
    } else {
      ;[z, vz] = passoCam(z, vz, alvo.z, dt)
      ;[cx, vx] = passoCam(cx, vx, alvo.x, dt)
      ;[cy, vy] = passoCam(cy, vy, alvo.y, dt)
    }
    anterior = trecho
    // Cursor: posição real até agora, suavizada de leve (tira os tremidos da mão).
    let cur: Ponto | null = null
    if (real) {
      ;[mx, vmx] = passoCur(mx, vmx, real.x, dt)
      ;[my, vmy] = passoCur(my, vmy, real.y, dt)
      if (dentro(real.x, real.y)) cur = { x: mx, y: my }
    }
    cursor.push(cur)

    const zz = Math.max(1, z), vw = w0 / zz, vh = h0 / zz
    const prenderX = (v: number): number => Math.min(Math.max(v, 0), W - vw)
    const prenderY = (v: number): number => Math.min(Math.max(v, 0), H - vh)
    let x = prenderX(cx - vw / 2), y = prenderY(cy - vh / 2)
    // Aproximada, a câmera não deixa o mouse sair do quadro: a mola sozinha atrasa e, com o
    // mouse rápido, ele sumia por mais de 1 s (visto em 17/10). Num ponto fixo, a câmera fica parada.
    // A correção é suave (30% da distância por quadro, no máximo 3 vistas por segundo): quando o
    // mouse sai da tela e volta longe, a câmera vai até ele em vez de pular de uma vez.
    if (cur && !trecho?.foco && (zz > 1.01 || recorta)) {
      const mgx = vw * 0.06, mgy = vh * 0.06, teto = (3 * vw) / FPS_TRILHA
      const suave = (de: number, para: number): number => de + Math.min(Math.max((para - de) * 0.3, -teto), teto)
      const nx = prenderX(suave(x, Math.min(Math.max(x, cur.x + mgx - vw), cur.x - mgx)))
      const ny = prenderY(suave(y, Math.min(Math.max(y, cur.y + mgy - vh), cur.y - mgy)))
      // A mola continua de onde o mouse levou a câmera (sem puxar de volta para longe dele).
      if (nx !== x) { cx += nx - x; if (Math.sign(vx) !== Math.sign(nx - x)) vx = 0; x = nx }
      if (ny !== y) { cy += ny - y; if (Math.sign(vy) !== Math.sign(ny - y)) vy = 0; y = ny }
    }
    camera.push({ x, y, w: vw, h: vh })

    if (ajustes.esconderCursorParado) {
      while (iAtiv + 1 < atividade.length && atividade[iAtiv + 1] <= t) iAtiv++
      const alvoAlfa = t - atividade[iAtiv] > 1.8 ? 0 : 1
      alfa += Math.min(Math.max(alvoAlfa - alfa, -dt / 0.4), dt / 0.15)
      alfaCursor.push(Math.round(alfa * 1000) / 1000)
    }
  }
  return { camera, cursor, cliques, zooms, larguraBase: w0, alfaCursor }
}

// Seta do cursor desenhada em vetor (fica nítida em qualquer zoom).
const SETA = new Path2D('M0 0 L0 17 L4 13 L7 20 L9 19 L6 12 L12 12 Z')

const misturar = (a: number, b: number, f: number): number => a + (b - a) * f

/** Câmera num instante qualquer, interpolada entre as amostras de 1/60 s (movimento contínuo). */
export function cameraEm(trilhas: Trilhas, t: number): Camera {
  const lista = trilhas.camera
  const f = Math.min(Math.max(t * FPS_TRILHA, 0), lista.length - 1)
  const i = Math.floor(f), a = lista[i], b = lista[Math.min(i + 1, lista.length - 1)], p = f - i
  return { x: misturar(a.x, b.x, p), y: misturar(a.y, b.y, p), w: misturar(a.w, b.w, p), h: misturar(a.h, b.h, p) }
}

function cursorEm(trilhas: Trilhas, t: number): Ponto | null {
  const lista = trilhas.cursor
  const f = Math.min(Math.max(t * FPS_TRILHA, 0), lista.length - 1)
  const i = Math.floor(f), a = lista[i], b = lista[Math.min(i + 1, lista.length - 1)]
  if (!a) return null
  if (!b) return a
  return { x: misturar(a.x, b.x, f - i), y: misturar(a.y, b.y, f - i) }
}

/** Margem do fundo na tela dividida: a mesma "Margem" da aba Fundo, medida pelo lado menor. */
const margemDividida = (ajustes: Ajustes, outW: number, outH: number): number => (ajustes.margem / 100) * Math.min(outW, outH)

/** Mistura de layouts no instante (null = sem câmera: a tela fica sempre no lugar de sempre). */
function layoutsEm(ajustes: Ajustes, t: number, comCamera: boolean): { config: ConfigLayout; peso: number }[] | null {
  return comCamera && ajustes.camera.ativo ? misturaDeLayouts(ajustes.camera, ajustes.layouts ?? [], t) : null
}

/**
 * Onde a tela gravada fica no quadro final e o raio dos cantos. Sem layout dividido é a área de
 * sempre; na tela dividida, a parte dela; no meio de uma troca, o caminho entre as duas.
 */
export function quadroDaTela(ajustes: Ajustes, outW: number, outH: number, W: number, H: number, mistura: { config: ConfigLayout; peso: number }[] | null): Retangulo {
  const area = areaVideo(ajustes, outW, outH, W, H)
  // Com a moldura do celular, os cantos da tela são os do aparelho.
  const raio = ajustes.margem > 0 ? ajustes.raio * (Math.min(outW, outH) / 1080) : 0
  const normal: Retangulo = { x: area.x0, y: area.y0, w: area.cw, h: area.ch, raio: ajustes.moldura !== 'nenhuma' ? RAIO_TELA_CELULAR * area.cw : raio }
  if (!mistura || mistura.every((m) => m.config.tipo !== 'dividida')) return normal
  const m = margemDividida(ajustes, outW, outH)
  return misturarRetangulos(mistura.map(({ config, peso }) => ({
    r: config.tipo === 'dividida' ? regioesDivididas(config.dividida, outW, outH, m, raio).tela : normal, peso
  })))
}

/**
 * Pedaço da vista com a proporção `aspecto` (a parte da tela dividida é mais estreita que o
 * vídeo): centrado, mas sem deixar o cursor sair (anda só quando o cursor chega perto da borda).
 */
function recortarVista(cam: Camera, aspecto: number, cursor: Ponto | null): Camera {
  const atual = cam.w / cam.h
  if (Math.abs(atual - aspecto) < 1e-3) return cam
  const prender = (v: number, min: number, max: number): number => Math.min(Math.max(v, min), max)
  if (aspecto < atual) {
    const w = cam.h * aspecto
    let x = cam.x + (cam.w - w) / 2
    if (cursor) x = prender(x, cursor.x + w * 0.1 - w, cursor.x - w * 0.1)
    return { x: prender(x, cam.x, cam.x + cam.w - w), y: cam.y, w, h: cam.h }
  }
  const h = cam.w / aspecto
  let y = cam.y + (cam.h - h) / 2
  if (cursor) y = prender(y, cursor.y + h * 0.1 - h, cursor.y - h * 0.1)
  return { x: cam.x, y: prender(y, cam.y, cam.y + cam.h - h), w: cam.w, h }
}

/**
 * Onde a gravação aparece no quadro final no instante `t`. `comCamera`: a gravação tem câmera
 * e ela aparece (os layouts da câmera mudam o lugar da tela).
 */
export function geometria(trilhas: Trilhas, ajustes: Ajustes, t: number, W: number, H: number, outW: number, outH: number, comCamera = false): Geometria {
  return geometriaComLayout(trilhas, ajustes, t, W, H, outW, outH, layoutsEm(ajustes, t, comCamera))
}

function geometriaComLayout(
  trilhas: Trilhas, ajustes: Ajustes, t: number, W: number, H: number, outW: number, outH: number, mistura: { config: ConfigLayout; peso: number }[] | null
): Geometria & { raio: number } {
  const q = quadroDaTela(ajustes, outW, outH, W, H, mistura)
  const cam = recortarVista(cameraEm(trilhas, t), q.w / q.h, cursorEm(trilhas, t))
  return { x0: q.x, y0: q.y, cw: q.w, ch: q.h, cam, k: q.w / cam.w, raio: q.raio }
}

/** A câmera nos layouts (balão, tela cheia, metade do vídeo ou no meio de uma troca). */
function quadroDaCamera(
  ajustes: Ajustes, mistura: { config: ConfigLayout; peso: number }[], outW: number, outH: number, zoom: number, presenca: number
): QuadroCamera {
  const e = ajustes.camera
  const raioTela = ajustes.margem > 0 ? ajustes.raio * (Math.min(outW, outH) / 1080) : 0
  const m = margemDividida(ajustes, outW, outH)
  const itens = mistura.map(({ config: c, peso }) => {
    const balao = { ...e, x: c.posicao?.x ?? e.x, y: c.posicao?.y ?? e.y, tamanho: c.tamanho ?? e.tamanho }
    if (c.tipo === 'cheia') return { peso, r: { x: 0, y: 0, w: outW, h: outH, raio: 0 }, alfa: 1, enfeite: 0, sombra: 0 }
    if (c.tipo === 'dividida') {
      const r = regioesDivididas(c.dividida, outW, outH, m, raioTela).camera
      return { peso, r, alfa: 1, enfeite: 0, sombra: c.dividida.margem && m > 0 ? 1 : 0 }
    }
    const b = retanguloCamera(balao, outW, outH, zoom)
    if (c.tipo === 'escondida') {
      // Some encolhendo um pouco no lugar do balão (e volta do mesmo jeito).
      const k = 0.85
      return { peso, r: { x: b.x + (b.w * (1 - k)) / 2, y: b.y + (b.h * (1 - k)) / 2, w: b.w * k, h: b.h * k, raio: raioDaForma(e.forma, b) * k }, alfa: 0, enfeite: 1, sombra: 1 }
    }
    return { peso, r: { ...b, raio: raioDaForma(e.forma, b) }, alfa: efeitoZoom(e, zoom).opacidade * presenca, enfeite: 1, sombra: 1 }
  })
  const soma = (f: (i: (typeof itens)[number]) => number): number => itens.reduce((s, i) => s + f(i) * i.peso, 0)
  const r = misturarRetangulos(itens)
  return { r: { x: r.x, y: r.y, w: r.w, h: r.h }, raio: r.raio, alfa: soma((i) => i.alfa), enfeite: soma((i) => i.enfeite), sombra: soma((i) => i.sombra) }
}

/**
 * Desenha um quadro completo no contexto `ctx` (tamanho outW × outH).
 * `fonte` é o quadro original da gravação (W × H) no instante `t` (segundos).
 */
export function desenharQuadro(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  fonte: CanvasImageSource,
  W: number,
  H: number,
  t: number,
  trilhas: Trilhas,
  ajustes: Ajustes,
  outW: number,
  outH: number,
  extras?: Sobreposicoes
): void {
  const mistura = layoutsEm(ajustes, t, extras?.camera !== undefined)
  let quadroCam: QuadroCamera | undefined
  const cam = extras?.camera && ajustes.camera.ativo ? extras.camera : null
  let zoom = 0, voz = 0, presenca = 1
  if (cam && extras) {
    // 0 = sem zoom, 1 = no zoom máximo do clique: o balão encolhe junto.
    const aproximacao = trilhas.larguraBase / cameraEm(trilhas, t).w
    zoom = ajustes.zoom > 1 ? Math.min(1, Math.max(0, (aproximacao - 1) / (ajustes.zoom - 1))) : 0
    const iVoz = extras.voz ? Math.round((t - extras.voz.inicioSeg) * 30) : -1
    voz = extras.voz ? extras.voz.niveis[iVoz] ?? 0 : 0
    // Sumir quando a pessoa não fala: só com microfone (sem o envelope da voz, fica sempre).
    presenca = ajustes.camera.esconderNoSilencio && extras.voz ? presencaDaVoz(extras.voz.niveis)[iVoz] ?? 1 : 1
    // Só o balão no lugar de sempre: desenha como sempre. Senão, a câmera vai para o quadro do layout.
    const soBalao = mistura?.length === 1 && mistura[0].config.tipo === 'canto' && !mistura[0].config.posicao && mistura[0].config.tamanho === null
    if (mistura && !soBalao) quadroCam = quadroDaCamera(ajustes, mistura, outW, outH, zoom, presenca)
  }
  // Câmera em tela cheia (já parada): ela cobre tudo, não precisa desenhar a tela por baixo.
  const cobreTudo = !!cam && !!quadroCam && quadroCam.alfa > 0.999 && quadroCam.r.x <= 0.5 && quadroCam.r.y <= 0.5 &&
    quadroCam.r.w >= outW - 1 && quadroCam.r.h >= outH - 1
  if (!cobreTudo) desenharCena(ctx, fonte, W, H, t, trilhas, ajustes, outW, outH, extras, mistura)
  if (cam && extras) {
    desenharCamera(ctx, cam.fonte, cam.w, cam.h, ajustes.camera, outW, outH, zoom, t, voz, !extras.marcaDagua, presenca, quadroCam)
  }
  if (extras?.legenda) desenharLegenda(ctx, extras.legenda.frases, extras.legenda.estilo, t, outW, outH)
  if (extras?.textos?.length) desenharTextos(ctx, extras.textos, t, outW, outH)
  if (extras?.atalhos?.length) desenharTeclas(ctx, extras.atalhos, ajustes.teclas, t, outW, outH)
  if (extras?.marcaPropria) desenharMarcaPropria(ctx, outW, outH, areaVideo(ajustes, outW, outH, W, H), extras.marcaPropria.marca, extras.marcaPropria.logo)
  if (extras?.marcaDagua) desenharMarcaDagua(ctx, outW, outH, areaVideo(ajustes, outW, outH, W, H))
}

function desenharCena(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  fonte: CanvasImageSource,
  W: number,
  H: number,
  t: number,
  trilhas: Trilhas,
  ajustes: Ajustes,
  outW: number,
  outH: number,
  extras: Sobreposicoes | undefined,
  mistura: { config: ConfigLayout; peso: number }[] | null
): void {
  const g = geometriaComLayout(trilhas, ajustes, t, W, H, outW, outH, mistura)
  const { x0, y0, cw, ch, cam, k, raio } = g
  const u = Math.min(outW, outH) / 1080 // unidade: medidas pensadas para o lado menor = 1080
  // Moldura do celular em volta da tela. Na tela dividida a tela vira um recorte: a moldura some
  // aos poucos durante a troca (e a sombra fica na tela, como sem moldura).
  const pesoMoldura = ajustes.moldura === 'nenhuma' ? 0 : mistura ? mistura.reduce((soma, m) => soma + (m.config.tipo === 'dividida' ? 0 : m.peso), 0) : 1
  const bm = pesoMoldura > 0.5 ? BORDA_MOLDURA * cw : 0
  const [sx, sy, sw, sh, sr] = [x0 - bm, y0 - bm, cw + 2 * bm, ch + 2 * bm, raio + bm]

  // Fundo e sombra não mudam de um quadro para o outro: são desenhados uma vez e reaproveitados.
  // (A sombra é um desfoque grande; refazer a cada quadro era o que mais pesava na placa de vídeo.)
  // No meio de uma troca de layout a moldura anda a cada quadro: aí o fundo vem pronto e só a
  // sombra é desenhada na hora (por 0,7 s), em vez de criar uma camada nova por quadro.
  const trocando = !!mistura && mistura.length > 1
  const sombraNaHora = (): void => {
    if (!ajustes.sombra || ajustes.margem <= 0) return
    ctx.save()
    ctx.shadowColor = 'rgba(0,0,0,0.45)'
    ctx.shadowBlur = 48 * u
    ctx.shadowOffsetY = 16 * u
    ctx.fillStyle = '#000'
    ctx.beginPath()
    ctx.roundRect(sx, sy, sw, sh, sr)
    ctx.fill()
    ctx.restore()
  }
  // Fundos animados da Pro mudam a cada quadro; a sombra continua vindo pronta de uma camada.
  if (ehFundoPro(ajustes.fundo) && !extras?.marcaDagua) {
    const opcoes = { ...extras?.fundoPro, cores: ajustes.coresMarca }
    if (extras?.previaFundoHz) ctx.drawImage(fundoProDaPrevia(ajustes.fundo, outW, outH, t, opcoes, extras.previaFundoHz), 0, 0)
    else desenharFundoPro(ctx, ajustes.fundo, outW, outH, t, opcoes)
    if (trocando) sombraNaHora()
    else ctx.drawImage(camadaFundo(ajustes, outW, outH, sx, sy, sw, sh, sr, u, true), 0, 0)
  } else if (trocando) {
    ctx.drawImage(camadaFundo(ajustes, outW, outH, 0, 0, 0, 0, 0, u, false, true), 0, 0)
    sombraNaHora()
  } else ctx.drawImage(camadaFundo(ajustes, outW, outH, sx, sy, sw, sh, sr, u), 0, 0)
  if (pesoMoldura > 0.01 && ajustes.moldura !== 'nenhuma') desenharMoldura(ctx, ajustes.moldura, x0, y0, cw, ch, raio, pesoMoldura)

  // Quanto a gravação está ampliada em relação a caber inteira no quadro (cursor e efeitos acompanham).
  const ampliacao = k / Math.min(outW / W, outH / H)
  // Rastro do desfoque de movimento: o intervalo da gravação que "passa" durante um quadro.
  const rastro = ajustes.desfoqueMovimento * (extras?.obturador ?? 1 / FPS_TRILHA)

  ctx.save()
  ctx.beginPath()
  ctx.roundRect(x0, y0, cw, ch, raio)
  ctx.clip()
  ctx.imageSmoothingQuality = 'high'
  // Na tela dividida a vista é um recorte da câmera (mais estreito): o rastro do desfoque também.
  desenharTela(ctx, fonte, (x) => recortarVista(cameraEm(trilhas, x), cw / ch, cursorEm(trilhas, x)), t, rastro, g)
  if (extras?.areas?.length) desenharAreasOcultas(ctx, fonte, W, H, extras.areas, t, g)

  // Gravação → quadro final
  const paraSaida = (px: number, py: number): [number, number] => [x0 + (px - cam.x) * k, y0 + (py - cam.y) * k]

  if (ajustes.efeitoClique) {
    for (const c of trilhas.cliques) {
      const p = (t - c.t) / 0.45
      if (p < 0 || p > 1) continue
      const [sx, sy] = paraSaida(c.x, c.y)
      ctx.beginPath()
      ctx.arc(sx, sy, (10 + p * 38) * u * Math.max(1, ampliacao * 0.7), 0, Math.PI * 2)
      ctx.strokeStyle = `rgba(255,255,255,${(1 - p) * 0.85})`
      ctx.lineWidth = 3.5 * u
      ctx.stroke()
    }
  }

  const pos = cursorEm(trilhas, t)
  const alfaCur = trilhas.alfaCursor.length ? trilhas.alfaCursor[Math.min(trilhas.alfaCursor.length - 1, Math.max(0, Math.round(t * FPS_TRILHA)))] : 1
  if (pos && alfaCur > 0.01) {
    const [sx, sy] = paraSaida(pos.x, pos.y)
    const s = 2.1 * ajustes.cursor * u * Math.max(1, ampliacao * 0.75)
    // "Aperta" o cursor por um instante quando há clique
    const apertando = trilhas.cliques.some((c) => t >= c.t && t - c.t < 0.12)
    const escala = s * (apertando ? 0.85 : 1)
    // Cursor rápido deixa um rastro curto (só quando anda bastante dentro de um quadro).
    const antes = rastro > 0 ? cursorEm(trilhas, t - rastro) : null
    if (antes) {
      const [ax, ay] = paraSaida(antes.x, antes.y)
      const distancia = Math.hypot(sx - ax, sy - ay)
      const copias = Math.min(5, Math.floor(distancia / (7 * u)))
      for (let j = 0; j < copias; j++) {
        const f = (j + 1) / (copias + 1)
        desenharCursor(ctx, misturar(ax, sx, f), misturar(ay, sy, f), escala, 0.32 * f * alfaCur)
      }
    }
    desenharCursor(ctx, sx, sy, escala, alfaCur)
  }
  ctx.restore()
  if (pesoMoldura > 0.01 && ajustes.moldura !== 'nenhuma') desenharFrenteMoldura(ctx, x0, y0, cw, ch, raio, pesoMoldura)
  desenharLupa(ctx, fonte, W, H, t, trilhas, ajustes, g, extras, u, alfaCur)
}

// Uma camada de fundo por tamanho/estilo (prévia e exportação têm tamanhos diferentes).
const camadas = new Map<string, OffscreenCanvas>()

/** Fundo + sombra da moldura, prontos para um drawImage só. */
// Camada do fundo animado na prévia: refeita quando o fundo, o tamanho, as cores ou a imagem mudam,
// ou quando passou 1/hz segundo do vídeo (para a frente ou para trás).
const cacheFundoPro = { chave: '', imagem: undefined as unknown, t: -1, camada: null as OffscreenCanvas | null }
function fundoProDaPrevia(id: string, outW: number, outH: number, t: number, o: OpcoesFundoPro, hz: number): OffscreenCanvas {
  const chave = `${id}|${outW}|${outH}|${o.cores?.join(',') ?? ''}`
  const c = cacheFundoPro
  if (!c.camada || c.chave !== chave || c.imagem !== o.imagem || Math.abs(t - c.t) >= 1 / hz) {
    if (!c.camada || c.camada.width !== outW || c.camada.height !== outH) c.camada = new OffscreenCanvas(outW, outH)
    const x = c.camada.getContext('2d')!
    x.clearRect(0, 0, outW, outH)
    desenharFundoPro(x, id, outW, outH, t, o)
    c.chave = chave; c.imagem = o.imagem; c.t = t
  }
  return c.camada
}

function camadaFundo(
  ajustes: Ajustes, outW: number, outH: number, x0: number, y0: number, cw: number, ch: number, raio: number, u: number, soSombra = false, semSombra = false
): OffscreenCanvas {
  const sombra = ajustes.sombra && ajustes.margem > 0 && !semSombra
  const chave = [soSombra ? '(sombra)' : ajustes.fundo, outW, outH, x0, y0, cw, ch, raio, sombra].map((v) => (typeof v === 'number' ? v.toFixed(2) : v)).join('|')
  let camada = camadas.get(chave)
  if (camada) return camada
  if (camadas.size > 6) camadas.clear() // tamanhos antigos (janela redimensionada, outro formato)
  camada = new OffscreenCanvas(outW, outH)
  const c = camada.getContext('2d')!
  if (!soSombra) desenharFundo(c, FUNDOS.find((f) => f.id === ajustes.fundo) ?? FUNDOS[0], outW, outH)
  if (sombra) {
    c.shadowColor = 'rgba(0,0,0,0.45)'
    c.shadowBlur = 48 * u
    c.shadowOffsetY = 16 * u
    c.fillStyle = '#000'
    c.beginPath()
    c.roundRect(x0, y0, cw, ch, raio)
    c.fill()
  }
  camadas.set(chave, camada)
  return camada
}

/**
 * Desenha a tela gravada. Quando a câmera anda rápido (zoom entrando/saindo, panorâmica),
 * tira várias "fotos" ao longo do rastro e tira a média, como o obturador de uma câmera.
 * Parada ou devagar, desenha uma vez só: quase todos os quadros ficam no caminho rápido.
 */
function desenharTela(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  fonte: CanvasImageSource,
  vistaEm: (t: number) => Camera,
  t: number,
  rastro: number,
  g: Geometria
): void {
  const { x0, y0, cw, ch, cam } = g
  let amostras = 1
  let a = cam, b = cam
  if (rastro > 0) {
    a = vistaEm(t - rastro / 2)
    b = vistaEm(t + rastro / 2)
    // Quanto a imagem anda no quadro final durante o rastro (bordas do recorte).
    const escala = cw / cam.w
    const anda = Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y), Math.abs(a.x + a.w - b.x - b.w), Math.abs(a.y + a.h - b.y - b.h)) * escala
    if (anda > 1.5) amostras = Math.min(8, Math.ceil(anda / 3))
  }
  if (amostras === 1) {
    ctx.drawImage(fonte, cam.x, cam.y, cam.w, cam.h, x0, y0, cw, ch)
    return
  }
  // Média acumulada: a amostra j entra com peso 1/(j+1), então no fim todas pesam igual.
  for (let j = 0; j < amostras; j++) {
    const f = j / (amostras - 1)
    ctx.globalAlpha = 1 / (j + 1)
    ctx.drawImage(fonte, misturar(a.x, b.x, f), misturar(a.y, b.y, f), misturar(a.w, b.w, f), misturar(a.h, b.h, f), x0, y0, cw, ch)
  }
  ctx.globalAlpha = 1
}

/**
 * Corpo do celular em volta da tela: borda lisa da cor escolhida, um aro fino por fora (a lateral
 * de metal) e um brilho de 1 px por dentro. A tela é desenhada depois, por cima.
 */
function desenharMoldura(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, tipo: Exclude<MolduraCelular, 'nenhuma'>,
  x: number, y: number, w: number, h: number, raio: number, alfa: number
): void {
  const c = CORES_MOLDURA[tipo]
  const b = BORDA_MOLDURA * w, aro = Math.max(1, ARO_MOLDURA * w)
  ctx.save()
  ctx.globalAlpha = Math.min(1, alfa)
  // Botões na lateral direita (por trás do corpo, saindo um pouco): volume em cima, ligar embaixo.
  const saida = Math.max(1, 0.006 * w), grossura = 0.012 * w, xb = x + w + b - grossura + saida
  ctx.fillStyle = c.botao
  for (const [de, ate] of [[0.2, 0.31], [0.36, 0.43]]) {
    ctx.beginPath()
    ctx.roundRect(xb, y + de * h, grossura, (ate - de) * h, grossura / 2)
    ctx.fill()
  }
  // Aro de metal, com reflexo: mais claro em cima à esquerda, mais escuro embaixo à direita.
  const brilho = ctx.createLinearGradient(x - b, y - b, x + w + b, y + h + b)
  brilho.addColorStop(0, c.claro)
  brilho.addColorStop(0.45, c.escuro)
  brilho.addColorStop(0.55, c.escuro)
  brilho.addColorStop(1, c.claro)
  ctx.beginPath()
  ctx.roundRect(x - b, y - b, w + 2 * b, h + 2 * b, raio + b)
  ctx.fillStyle = brilho
  ctx.fill()
  // Vidro preto (a tela é desenhada por cima; a borda dela vem depois, em desenharFrenteMoldura).
  ctx.beginPath()
  ctx.roundRect(x - b + aro, y - b + aro, w + 2 * (b - aro), h + 2 * (b - aro), raio + b - aro)
  ctx.fillStyle = VIDRO_MOLDURA
  ctx.fill()
  ctx.restore()
}

/**
 * Por cima da tela: a borda de vidro preta com a beirada de dentro suavizada (o recorte da tela
 * deixa uma escadinha nos cantos; esta faixa, desenhada com suavização, cobre 1 px dela) e o furo
 * da câmera no alto, como no aparelho.
 */
function desenharFrenteMoldura(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, x: number, y: number, w: number, h: number, raio: number, alfa: number
): void {
  const b = BORDA_MOLDURA * w, aro = Math.max(1, ARO_MOLDURA * w), d = 1
  ctx.save()
  ctx.globalAlpha = Math.min(1, alfa)
  ctx.beginPath()
  ctx.roundRect(x - b + aro, y - b + aro, w + 2 * (b - aro), h + 2 * (b - aro), raio + b - aro)
  ctx.roundRect(x + d, y + d, w - 2 * d, h - 2 * d, Math.max(0, raio - d))
  ctx.fillStyle = VIDRO_MOLDURA
  ctx.fill('evenodd')
  // Furo da câmera: no centro, perto do alto da tela, com um reflexo pequeno de lente.
  const r = 0.014 * w, cx = x + w / 2, cy = y + 0.022 * w + r
  ctx.beginPath()
  ctx.arc(cx, cy, r, 0, Math.PI * 2)
  ctx.fillStyle = '#000'
  ctx.fill()
  ctx.beginPath()
  ctx.arc(cx - r * 0.3, cy - r * 0.3, r * 0.28, 0, Math.PI * 2)
  ctx.fillStyle = 'rgba(120,140,255,0.35)'
  ctx.fill()
  ctx.restore()
}

/** Quanto a lupa está aberta no instante (0 a 1): cresce em 0,25 s e fecha em 0,2 s. */
export function aberturaLupa(l: TrechoZoom, t: number): number {
  const p = Math.min(1, Math.max(0, Math.min((t - l.inicio) / 0.25, (l.fim - t) / 0.2)))
  return 1 - (1 - p) ** 3
}

/**
 * Lupa: um círculo que aumenta o pedaço da gravação em volta do cursor (ou do ponto fixo), sem
 * mover a tela. A imagem vem da gravação original (nítida); as áreas ocultas e o cursor são
 * desenhados de novo dentro dela, para nada escondido aparecer ampliado.
 */
function desenharLupa(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, fonte: CanvasImageSource, W: number, H: number, t: number,
  trilhas: Trilhas, ajustes: Ajustes, g: Geometria, extras: Sobreposicoes | undefined, u: number, alfaCur: number
): void {
  const lupa = trilhas.zooms.find((z) => ehLupa(z) && t > z.inicio && t < z.fim)
  if (!lupa) return
  const a = aberturaLupa(lupa, t)
  if (a <= 0.01) return
  const cur = cursorEm(trilhas, t)
  const p = lupa.foco ? { x: lupa.foco.x * W, y: lupa.foco.y * H } : cur ?? { x: W / 2, y: H / 2 }
  const nivel = Math.max(1.2, lupa.zoom ?? ajustes.zoom)
  const kk = g.k * nivel
  const raio = 0.17 * Math.min(g.cw, g.ch) * (0.82 + 0.18 * a)
  // O círculo fica em cima do ponto, mas sem sair do quadro da tela.
  const limitar = (v: number, de: number, ate: number): number => (ate < de ? (de + ate) / 2 : Math.min(Math.max(v, de), ate))
  const cx = limitar(g.x0 + (p.x - g.cam.x) * g.k, g.x0 + raio * 0.6, g.x0 + g.cw - raio * 0.6)
  const cy = limitar(g.y0 + (p.y - g.cam.y) * g.k, g.y0 + raio * 0.6, g.y0 + g.ch - raio * 0.6)
  const vista: Camera = { x: p.x - raio / kk, y: p.y - raio / kk, w: (2 * raio) / kk, h: (2 * raio) / kk }

  ctx.save()
  ctx.globalAlpha = a
  // Sombra por baixo do vidro.
  ctx.save()
  ctx.shadowColor = 'rgba(0,0,0,0.5)'
  ctx.shadowBlur = 36 * u
  ctx.shadowOffsetY = 12 * u
  ctx.fillStyle = '#0b0d16'
  ctx.beginPath()
  ctx.arc(cx, cy, raio, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()

  ctx.save()
  ctx.beginPath()
  ctx.arc(cx, cy, raio, 0, Math.PI * 2)
  ctx.clip()
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(fonte, vista.x, vista.y, vista.w, vista.h, cx - raio, cy - raio, 2 * raio, 2 * raio)
  const gLupa: Geometria = { x0: cx - raio, y0: cy - raio, cw: 2 * raio, ch: 2 * raio, cam: vista, k: kk }
  if (extras?.areas?.length) desenharAreasOcultas(ctx, fonte, W, H, extras.areas, t, gLupa)
  if (cur && alfaCur > 0.01) {
    const s = 2.1 * ajustes.cursor * u * Math.min(2.2, Math.max(1.3, nivel * 0.75))
    desenharCursor(ctx, cx + (cur.x - p.x) * kk, cy + (cur.y - p.y) * kk, s, alfaCur)
  }
  ctx.restore()

  // Aro do vidro: uma linha clara e um brilho fino por dentro.
  ctx.lineWidth = 3 * u
  ctx.strokeStyle = 'rgba(238,243,255,0.9)'
  ctx.beginPath()
  ctx.arc(cx, cy, raio, 0, Math.PI * 2)
  ctx.stroke()
  ctx.lineWidth = 1.5 * u
  ctx.strokeStyle = 'rgba(139,232,255,0.35)'
  ctx.beginPath()
  ctx.arc(cx, cy, raio - 3 * u, 0, Math.PI * 2)
  ctx.stroke()
  ctx.restore()
}

function desenharCursor(ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, x: number, y: number, escala: number, alfa: number): void {
  ctx.save()
  ctx.globalAlpha = alfa
  ctx.translate(x, y)
  ctx.scale(escala, escala)
  ctx.shadowColor = 'rgba(0,0,0,0.35)'
  ctx.shadowBlur = 4
  ctx.shadowOffsetY = 1
  ctx.fillStyle = '#fff'
  ctx.fill(SETA)
  ctx.shadowColor = 'transparent'
  ctx.lineJoin = 'round'
  ctx.lineWidth = 1.3
  ctx.strokeStyle = '#111'
  ctx.stroke(SETA)
  ctx.restore()
}
