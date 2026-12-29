// Cortar silêncios e vícios de fala ("é...", "hã...") automaticamente, usando os tempos de
// cada palavra das legendas. Numa demonstração de tela, silêncio com cliques é conteúdo (a
// pessoa está mostrando algo), então só cortamos pausas em que ninguém clicou.

import type { Corte, Palavra, Pedaco, Trecho } from '../../../shared/tipos'

export interface OpcoesSilencio {
  ativo: boolean
  minimo: number // pausa mínima (s) para cortar
  vicios: boolean // corta também "é", "hã", "hum"...
}

export const SILENCIO_PADRAO: OpcoesSilencio = { ativo: false, minimo: 1.2, vicios: true }

const VICIOS = /^(é+|eh+|hã+|ãh+|ahn+|hum+|hm+|uh+|um+|ah+|éé+)[.,!?…]*$/i
const FOLGA = 0.25 // segundos mantidos em cada ponta da pausa, para não cortar seco

export function ehVicio(texto: string): boolean {
  return VICIOS.test(texto.trim())
}

/** Trechos a remover dentro do corte, já ordenados e sem sobreposição. */
export function detectarSilencios(palavras: Palavra[], cliques: { t: number }[], corte: Corte, o: OpcoesSilencio): Trecho[] {
  if (!o.ativo || !palavras.length) return []
  const semClique = (a: number, b: number): boolean => !cliques.some((c) => c.t >= a - 0.3 && c.t <= b + 0.3)
  const brutos: Trecho[] = []

  const falas = o.vicios ? palavras.filter((p) => !ehVicio(p.texto)) : palavras
  if (o.vicios) {
    for (const p of palavras) if (ehVicio(p.texto) && semClique(p.inicio, p.fim)) brutos.push({ inicio: p.inicio, fim: p.fim })
  }
  // Pausas: antes da primeira fala, entre falas e depois da última.
  const marcos = [{ fim: corte.inicio }, ...falas, { inicio: corte.fim }] as { inicio?: number; fim?: number }[]
  for (let i = 0; i + 1 < marcos.length; i++) {
    const a = marcos[i].fim!, b = marcos[i + 1].inicio!
    if (b - a >= o.minimo && semClique(a, b)) brutos.push({ inicio: a + FOLGA, fim: b - FOLGA })
  }

  // Limita ao corte, ordena e junta o que se encosta.
  const dentro = brutos
    .map((t) => ({ inicio: Math.max(t.inicio, corte.inicio), fim: Math.min(t.fim, corte.fim) }))
    .filter((t) => t.fim - t.inicio > 0.15)
    .sort((x, y) => x.inicio - y.inicio)
  const juntos: Trecho[] = []
  for (const t of dentro) {
    const ultimo = juntos.at(-1)
    if (ultimo && t.inicio <= ultimo.fim + 0.05) ultimo.fim = Math.max(ultimo.fim, t.fim)
    else juntos.push({ ...t })
  }
  return juntos
}

export function trechoEm(remover: Trecho[], t: number): Trecho | null {
  return remover.find((r) => t >= r.inicio && t < r.fim) ?? null
}

export function duracaoRemovida(remover: Trecho[]): number {
  return remover.reduce((s, r) => s + r.fim - r.inicio, 0)
}

// ---- Trechos acelerados e o "mapa de tempo" do vídeo final ----

/** Trecho que a pessoa mandou acelerar (2×, 4×...), em segundos da gravação. */
export interface Acelerado extends Trecho {
  id: string
  velocidade: number
}

export const VELOCIDADES = [1.5, 2, 3, 4, 8]

/**
 * O que entra no vídeo final: os pedaços da gravação dentro do corte, sem os trechos
 * removidos, cada um com a sua velocidade. Cortar ganha de acelerar quando os dois se cruzam.
 */
export function montarPedacos(corte: Corte, remover: Trecho[], acelerados: Acelerado[]): Pedaco[] {
  const marcas = new Set([corte.inicio, corte.fim])
  for (const r of [...remover, ...acelerados]) {
    if (r.inicio > corte.inicio && r.inicio < corte.fim) marcas.add(r.inicio)
    if (r.fim > corte.inicio && r.fim < corte.fim) marcas.add(r.fim)
  }
  const ordem = [...marcas].sort((a, b) => a - b)
  const pedacos: Pedaco[] = []
  for (let i = 0; i + 1 < ordem.length; i++) {
    const a = ordem[i], b = ordem[i + 1], meio = (a + b) / 2
    if (b - a < 1e-3 || trechoEm(remover, meio)) continue
    const velocidade = acelerados.find((x) => meio >= x.inicio && meio < x.fim)?.velocidade ?? 1
    const ultimo = pedacos.at(-1)
    if (ultimo && Math.abs(ultimo.fim - a) < 1e-6 && ultimo.velocidade === velocidade) ultimo.fim = b
    else pedacos.push({ inicio: a, fim: b, velocidade })
  }
  return pedacos
}

export function pedacoEm(pedacos: Pedaco[], t: number): Pedaco | null {
  return pedacos.find((p) => t >= p.inicio && t < p.fim) ?? null
}

/** Tempo no vídeo final para um instante `t` da gravação. */
export function tempoSaida(t: number, pedacos: Pedaco[]): number {
  let saida = 0
  for (const p of pedacos) {
    if (t >= p.fim) saida += (p.fim - p.inicio) / p.velocidade
    else {
      if (t > p.inicio) saida += (t - p.inicio) / p.velocidade
      break
    }
  }
  return saida
}

/** O contrário: que instante da gravação aparece no tempo `s` do vídeo final. */
export function tempoGravacao(s: number, pedacos: Pedaco[]): number {
  let resta = s
  for (const p of pedacos) {
    const dur = (p.fim - p.inicio) / p.velocidade
    if (resta <= dur) return p.inicio + resta * p.velocidade
    resta -= dur
  }
  return pedacos.at(-1)?.fim ?? 0
}

export function duracaoSaida(pedacos: Pedaco[]): number {
  return pedacos.reduce((s, p) => s + (p.fim - p.inicio) / p.velocidade, 0)
}

/**
 * Sugere trechos para acelerar onde a pessoa estava digitando (rajadas de teclas comuns).
 * Não pega trechos com fala: voz acelerada fica estranha.
 */
export function trechosDeDigitacao(digitacaoMs: number[], falas: Palavra[] | null, corte: Corte): Trecho[] {
  const tempos = digitacaoMs.map((ms) => ms / 1000).filter((t) => t >= corte.inicio && t <= corte.fim)
  if (!tempos.length) return []
  const rajadas: Trecho[] = []
  let ini = tempos[0], fim = tempos[0], n = 1
  const fechar = (): void => {
    if (n >= 8 && fim - ini >= 1.5) rajadas.push({ inicio: Math.max(corte.inicio, ini - 0.1), fim: Math.min(corte.fim, fim + 0.3) })
  }
  for (const t of tempos.slice(1)) {
    if (t - fim <= 1.2) { fim = t; n++ } else { fechar(); ini = fim = t; n = 1 }
  }
  fechar()
  const comFala = (r: Trecho): boolean => !!falas?.some((p) => p.fim > r.inicio && p.inicio < r.fim && !ehVicio(p.texto))
  return rajadas.filter((r) => !comFala(r))
}
