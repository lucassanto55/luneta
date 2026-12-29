// Layouts da câmera: um layout para o vídeo inteiro (câmera no canto,
// tela dividida ou só a tela) e trechos na faixa "Layouts" da linha do tempo que trocam o
// layout ali (câmera em tela cheia, dividida, no canto ou escondida). Toda troca é animada
// sozinha: a câmera e a tela deslizam e mudam de tamanho até o lugar novo.

export type TipoLayout = 'canto' | 'dividida' | 'cheia' | 'escondida'
/** O layout do vídeo inteiro não pode ser a câmera em tela cheia (a tela gravada sumiria). */
export type LayoutBase = Exclude<TipoLayout, 'cheia'>

export interface OpcoesDividida {
  proporcao: number // parte da tela gravada (0,5 a 0,8); o resto fica com a câmera
  inverter: boolean // câmera à esquerda (no vertical, em cima)
  margem: boolean // margem do fundo em volta e entre as duas; sem ela, ocupam o quadro inteiro
}

export const DIVIDIDA_PADRAO: OpcoesDividida = { proporcao: 0.7, inverter: false, margem: false }

/** Um trecho da faixa "Layouts". As opções que faltam vêm do layout do vídeo inteiro. */
export interface TrechoLayout {
  id: string
  inicio: number
  fim: number
  tipo: TipoLayout
  /** Desativado: o trecho fica na linha do tempo, mas o vídeo segue o layout de fora dele. */
  desativado?: boolean
  dividida?: OpcoesDividida
  /** No canto: posição e tamanho próprios neste trecho (senão, os do balão). */
  posicao?: { x: number; y: number }
  tamanho?: number
}

export const LAYOUTS: { id: TipoLayout; nome: string; dica: string }[] = [
  { id: 'canto', nome: 'No canto', dica: 'A câmera num balão por cima da tela.' },
  { id: 'dividida', nome: 'Dividida', dica: 'Tela e câmera lado a lado; no vertical, uma em cima da outra.' },
  { id: 'cheia', nome: 'Tela cheia', dica: 'Só a câmera, ocupando o vídeo inteiro.' },
  { id: 'escondida', nome: 'Só a tela', dica: 'A tela gravada, sem a câmera.' }
]

/** Layout já resolvido num momento (o do trecho ou o do vídeo inteiro). */
export interface ConfigLayout {
  tipo: TipoLayout
  dividida: OpcoesDividida
  posicao: { x: number; y: number } | null
  tamanho: number | null
}

/** O que o layout precisa saber do balão da câmera. */
export interface BaseLayout {
  layout: LayoutBase
  dividida: OpcoesDividida
}

/** Duração da troca de layout. A curva é de mola: anda rápido no começo e assenta devagar. */
export const DURACAO_TROCA = 0.7
const OMEGA = 10
const FIM_MOLA = 1 - (1 + OMEGA * DURACAO_TROCA) * Math.exp(-OMEGA * DURACAO_TROCA)

/** Progresso da troca (0 a 1) depois de `seg` segundos. */
export function progressoTroca(seg: number): number {
  const x = OMEGA * Math.min(Math.max(seg, 0), DURACAO_TROCA)
  return (1 - (1 + x) * Math.exp(-x)) / FIM_MOLA
}

const configBase = (b: BaseLayout): ConfigLayout => ({ tipo: b.layout, dividida: b.dividida, posicao: null, tamanho: null })
const configTrecho = (b: BaseLayout, l: TrechoLayout): ConfigLayout => ({
  tipo: l.tipo, dividida: l.dividida ?? b.dividida, posicao: l.posicao ?? null, tamanho: l.tamanho ?? null
})

/** Trechos que valem (sem os desativados), em ordem. */
const ativos = (trechos: TrechoLayout[]): TrechoLayout[] => trechos.filter((l) => !l.desativado && l.fim > l.inicio).sort((a, b) => a.inicio - b.inicio)

/** O trecho que manda no instante `t` (se dois se cruzam, vale o que começou depois). */
function trechoEm(lista: TrechoLayout[], t: number): TrechoLayout | null {
  let achado: TrechoLayout | null = null
  for (const l of lista) if (l.inicio <= t && t < l.fim) achado = l
  return achado
}

/** O layout de destino num instante (sem a animação): o do trecho que cobre `t` ou o do vídeo inteiro. */
export function layoutNoInstante(base: BaseLayout, trechos: TrechoLayout[], t: number): { config: ConfigLayout; trecho: TrechoLayout | null } {
  const trecho = trechoEm(ativos(trechos), t)
  return { config: trecho ? configTrecho(base, trecho) : configBase(base), trecho }
}

/**
 * Mistura de layouts no instante `t`: cada item pesa `peso` (a soma dá 1). Fora das trocas há um
 * item só. Numa troca, o layout novo entra com o progresso da mola e o anterior (que pode ser,
 * ele mesmo, uma troca ainda no meio) sai; assim trechos curtos não dão pulo.
 */
export function misturaDeLayouts(base: BaseLayout, trechos: TrechoLayout[], t: number): { config: ConfigLayout; peso: number }[] {
  const lista = ativos(trechos)
  const pontos = [...new Set(lista.flatMap((l) => [l.inicio, l.fim]))].filter((p) => p > 0).sort((a, b) => b - a)
  const qual = (x: number): TrechoLayout | null => trechoEm(lista, x)
  const config = (l: TrechoLayout | null): ConfigLayout => (l ? configTrecho(base, l) : configBase(base))
  const mistura = (x: number, nivel: number): { config: ConfigLayout; peso: number }[] => {
    const agora = qual(x)
    // Última mudança de layout até `x` (um começo ou fim de trecho onde o layout troca de fato).
    const c = pontos.find((p) => p <= x && qual(p - 1e-4) !== qual(p))
    // Trechos têm no mínimo 0,2 s, então cabem poucas trocas em 0,7 s; o limite só evita laço sem fim.
    if (c === undefined || x - c >= DURACAO_TROCA || nivel > 16) return [{ config: config(agora), peso: 1 }]
    const p = progressoTroca(x - c)
    return [...mistura(c - 1e-4, nivel + 1).map((m) => ({ ...m, peso: m.peso * (1 - p) })), { config: config(agora), peso: p }]
  }
  return mistura(t, 0)
}

/** Se a câmera aparece em algum momento (senão nem vale a pena ler os quadros dela). */
export function cameraAparece(base: BaseLayout & { ativo: boolean }, trechos: TrechoLayout[]): boolean {
  return base.ativo && (base.layout !== 'escondida' || ativos(trechos).some((l) => l.tipo !== 'escondida'))
}

export interface Retangulo { x: number; y: number; w: number; h: number; raio: number }

/**
 * Tela dividida: onde ficam a tela gravada e a câmera. Lado a lado no 16:9 e no quadrado; uma
 * em cima da outra no vertical. `margem` em px (0 = ocupam o quadro inteiro, sem cantos).
 */
export function regioesDivididas(o: OpcoesDividida, outW: number, outH: number, margem: number, raio: number): { tela: Retangulo; camera: Retangulo } {
  const m = o.margem ? margem : 0
  const r = m > 0 ? raio : 0
  const deitado = outW >= outH
  const livre = (deitado ? outW : outH) - 2 * m - m // margem nas pontas e entre as duas
  const parteTela = Math.round(livre * Math.min(0.85, Math.max(0.15, o.proporcao)))
  const parteCam = livre - parteTela
  const primeiro = o.inverter ? parteCam : parteTela
  const a = m, b = m + primeiro + m
  const outro = (deitado ? outH : outW) - 2 * m
  const ret = (inicio: number, tamanho: number): Retangulo =>
    deitado ? { x: inicio, y: m, w: tamanho, h: outro, raio: r } : { x: m, y: inicio, w: outro, h: tamanho, raio: r }
  return o.inverter
    ? { camera: ret(a, parteCam), tela: ret(b, parteTela) }
    : { tela: ret(a, parteTela), camera: ret(b, parteCam) }
}

/** Soma ponderada de retângulos (a posição no meio de uma troca). */
export function misturarRetangulos(itens: { r: Retangulo; peso: number }[]): Retangulo {
  const s = { x: 0, y: 0, w: 0, h: 0, raio: 0 }
  for (const { r, peso } of itens) {
    s.x += r.x * peso; s.y += r.y * peso; s.w += r.w * peso; s.h += r.h * peso; s.raio += r.raio * peso
  }
  return s
}
