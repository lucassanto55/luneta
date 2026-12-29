// Edição de uma gravação juntada (tela inicial, "Juntar gravações"): soma o que a pessoa já tinha
// feito em cada parte, para nada se perder ao juntar. O visual (fundo, câmera, cursor, estilo das
// legendas, música) vem da 1ª parte, como num vídeo só; o que tem tempo (cortes, acelerados,
// textos, áreas ocultas, zooms, layouts) vem de todas, cada um no lugar da sua parte.

import type { ParteJuntada } from '../../../shared/tipos'
import { AJUSTES_PADRAO, zoomsAutomaticos, type Ajustes, type TrechoZoom } from './compositor'
import { SILENCIO_PADRAO, detectarSilencios, type Acelerado, type OpcoesSilencio } from './cortes'
import type { AreaOculta } from './ocultar'
import type { TextoTela } from './textos'
import type { TrechoLayout } from './layouts'

interface Trecho { inicio: number; fim: number }

/** O que interessa de um edicao.json (o resto, como o estilo das legendas, passa como está). */
interface EdicaoParte {
  ajustes?: Partial<Ajustes> & { layouts?: TrechoLayout[] }
  textos?: TextoTela[]
  silencio?: Partial<OpcoesSilencio>
  corte?: Trecho | null
  acelerados?: Acelerado[]
  cortados?: (Trecho & { id: string })[]
  areas?: AreaOculta[]
  zooms?: TrechoZoom[] | null
  [chave: string]: unknown
}

const novoId = (): string => Math.random().toString(36).slice(2, 9)
const r3 = (n: number): number => Math.round(n * 1000) / 1000

/**
 * Leva um trecho do tempo da parte para o do vídeo juntado (cortado nas pontas da parte); null se
 * ele ficou todo fora dela.
 */
function noJuntado<T extends Trecho>(t: T, p: ParteJuntada): T | null {
  const inicio = Math.max(0, t.inicio), fim = Math.min(p.duracaoSeg, t.fim)
  if (fim - inicio < 0.01) return null
  return { ...t, inicio: r3(inicio + p.inicioSeg), fim: r3(fim + p.inicioSeg) }
}

// Ajustes que mudam os zooms automáticos (quando entram, quanto ficam e quanto aproximam).
const CHAVES_ZOOM = ['zoom', 'segurarSeg', 'anteciparSeg', 'suavidade'] as const

export function juntarEdicoes(partes: ParteJuntada[]): Record<string, unknown> | null {
  const edicoes = partes.map((p) => (p.edicao ?? {}) as EdicaoParte)
  if (!edicoes.some((e) => Object.keys(e).length > 0)) return null
  const ajustesDe = (e: EdicaoParte): Ajustes => ({ ...AJUSTES_PADRAO, ...e.ajustes }) as Ajustes
  const silencioDe = (e: EdicaoParte): OpcoesSilencio => ({ ...SILENCIO_PADRAO, ...e.silencio })
  // Zooms: se alguma parte teve os zooms mexidos, ou se elas têm ajustes de zoom diferentes, cada
  // parte entra com a lista escrita (as automáticas, com os zooms que os cliques e os ajustes dela
  // dariam, e a intensidade dela): senão o ajuste da 1ª valeria para todas (achado do Codex).
  const zoomDiferente = edicoes.some((e) => CHAVES_ZOOM.some((k) => ajustesDe(e)[k] !== ajustesDe(edicoes[0])[k]))
  const escreverZooms = zoomDiferente || edicoes.some((e) => Array.isArray(e.zooms))
  // Cortes de silêncio: o editor recalcula sobre o vídeo inteiro, e na junção isso corta errado (uma
  // parte sem fala inteira vira uma "pausa" antes da 1ª fala da seguinte; achado do Codex). Então os
  // silêncios de cada parte em que estavam ligados viram cortes escritos e o recálculo fica desligado.
  const silencioPorParte = edicoes.some((e) => silencioDe(e).ativo)

  const textos: TextoTela[] = [], acelerados: Acelerado[] = [], cortados: (Trecho & { id: string })[] = []
  const areas: AreaOculta[] = [], zooms: TrechoZoom[] = [], layouts: TrechoLayout[] = []
  partes.forEach((p, i) => {
    const e = edicoes[i], c = p.conteudo, ajustes = ajustesDe(e)
    // Posição na imagem da parte (fração) → posição no vídeo juntado (a parte pode estar menor, no meio).
    const fx = (x: number): number => c.x + x * c.w, fy = (y: number): number => c.y + y * c.h
    const desloc = ajustes.sincroniaMs / 1000
    const cliques = p.cliques.map((t) => ({ t: t + desloc }))
    for (const t of e.textos ?? []) { const j = noJuntado(t, p); if (j) textos.push({ ...j, id: novoId() }) }
    for (const a of e.acelerados ?? []) { const j = noJuntado(a, p); if (j) acelerados.push({ ...j, id: novoId() }) }
    for (const k of e.cortados ?? []) { const j = noJuntado(k, p); if (j) cortados.push({ ...j, id: novoId() }) }
    // O começo e o fim aparados de cada parte viram trechos cortados no meio do vídeo juntado.
    if (e.corte) {
      if (e.corte.inicio > 0.01) cortados.push({ id: novoId(), inicio: r3(p.inicioSeg), fim: r3(p.inicioSeg + Math.min(e.corte.inicio, p.duracaoSeg)) })
      if (e.corte.fim < p.duracaoSeg - 0.01) cortados.push({ id: novoId(), inicio: r3(p.inicioSeg + Math.max(0, e.corte.fim)), fim: r3(p.inicioSeg + p.duracaoSeg) })
    }
    if (silencioPorParte && silencioDe(e).ativo && p.palavras?.length) {
      const corte = e.corte ?? { inicio: 0, fim: p.duracaoSeg }
      for (const s of detectarSilencios(p.palavras, cliques, corte, silencioDe(e))) {
        const j = noJuntado(s, p)
        if (j) cortados.push({ ...j, id: novoId() })
      }
    }
    for (const a of e.areas ?? []) {
      const j = noJuntado(a, p)
      if (j) areas.push({ ...j, id: novoId(), x: fx(a.x), y: fy(a.y), w: a.w * c.w, h: a.h * c.h })
    }
    for (const l of e.ajustes?.layouts ?? []) { const j = noJuntado(l, p); if (j) layouts.push({ ...j, id: novoId() }) }
    if (escreverZooms) {
      const lista = Array.isArray(e.zooms) ? e.zooms : zoomsAutomaticos(cliques, ajustes)
      for (const z of lista) {
        const j = noJuntado(z, p)
        if (j) zooms.push({ ...j, id: novoId(), zoom: z.zoom ?? ajustes.zoom, foco: z.foco ? { x: fx(z.foco.x), y: fy(z.foco.y) } : null })
      }
    }
  })

  const primeira = edicoes[0]
  const resultado: Record<string, unknown> = { ...primeira }
  delete resultado.corte
  if (primeira.ajustes || layouts.length) resultado.ajustes = { ...(primeira.ajustes ?? AJUSTES_PADRAO), layouts }
  if (silencioPorParte) resultado.silencio = { ...silencioDe(primeira), ativo: false }
  resultado.textos = textos
  resultado.acelerados = acelerados
  resultado.cortados = cortados
  resultado.areas = areas
  resultado.zooms = escreverZooms ? zooms : null
  return resultado
}
