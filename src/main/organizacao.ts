// Organização das gravações: categorias criadas pela pessoa ("Videoaulas", "Testes"...), em que
// categoria cada gravação está e o nome que ela deu a cada uma. Fica em organizacao.json, na pasta
// de gravações, para acompanhar as gravações se a pasta for copiada para outro computador.
import { existsSync, readFileSync, renameSync, writeFileSync } from 'fs'
import { join } from 'path'
import type { Categoria, Organizacao } from '../shared/tipos'

const ARQUIVO = 'organizacao.json'
export const LIMITES = { categorias: 60, nome: 40, titulo: 80 }

export const ORGANIZACAO_VAZIA: Organizacao = { categorias: [], categoriaDe: {}, tituloDe: {} }

const ehId = (v: unknown): v is string => typeof v === 'string' && /^[a-z0-9]{1,16}$/.test(v)
// Nome da pasta de uma gravação (nunca um caminho: nada de barras nem "..").
const ehPasta = (v: string): boolean => /^[^\\/:*?"<>|]{1,120}$/.test(v) && v !== '.' && v !== '..'
const texto = (v: unknown, max: number): string | null => {
  if (typeof v !== 'string') return null
  const t = v.replace(/\s+/g, ' ').trim().slice(0, max)
  return t || null
}

/** Confere tudo o que veio da interface (ou do arquivo): o que não fizer sentido é descartado. */
export function limparOrganizacao(bruto: unknown): Organizacao {
  const o = (bruto && typeof bruto === 'object' ? bruto : {}) as Record<string, unknown>
  const categorias: Categoria[] = []
  for (const c of Array.isArray(o['categorias']) ? o['categorias'] : []) {
    const id = (c as Categoria)?.id
    const nome = texto((c as Categoria)?.nome, LIMITES.nome)
    if (ehId(id) && nome && !categorias.some((x) => x.id === id) && categorias.length < LIMITES.categorias) categorias.push({ id, nome })
  }
  const ids = new Set(categorias.map((c) => c.id))
  const categoriaDe: Record<string, string> = {}
  for (const [pasta, id] of Object.entries((o['categoriaDe'] as Record<string, unknown>) ?? {})) {
    if (ehPasta(pasta) && ehId(id) && ids.has(id)) categoriaDe[pasta] = id
  }
  const tituloDe: Record<string, string> = {}
  for (const [pasta, t] of Object.entries((o['tituloDe'] as Record<string, unknown>) ?? {})) {
    const titulo = texto(t, LIMITES.titulo)
    if (ehPasta(pasta) && titulo) tituloDe[pasta] = titulo
  }
  return { categorias, categoriaDe, tituloDe }
}

export function lerOrganizacao(base: string): Organizacao {
  const arq = join(base, ARQUIVO)
  if (!existsSync(arq)) return ORGANIZACAO_VAZIA
  try { return limparOrganizacao(JSON.parse(readFileSync(arq, 'utf8'))) } catch { return ORGANIZACAO_VAZIA }
}

/** Grava num arquivo temporário e troca: se o PC desligar no meio, o arquivo antigo fica inteiro. */
export function salvarOrganizacao(base: string, dados: unknown): Organizacao {
  const limpa = limparOrganizacao(dados)
  if (!existsSync(base)) return limpa
  const arq = join(base, ARQUIVO)
  writeFileSync(arq + '.tmp', JSON.stringify(limpa, null, 2))
  renameSync(arq + '.tmp', arq)
  return limpa
}

/** Tira uma gravação apagada da organização. */
export function esquecerGravacao(base: string, pasta: string): void {
  const o = lerOrganizacao(base)
  delete o.categoriaDe[pasta]
  delete o.tituloDe[pasta]
  salvarOrganizacao(base, o)
}
