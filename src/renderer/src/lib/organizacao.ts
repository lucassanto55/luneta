// Filtro de categoria lembrado na tela inicial, e a gravação nova entrando na categoria aberta.

export const TODAS = 'todas'
export const SEM = 'sem'

export const nomeDaPasta = (pasta: string): string => pasta.split(/[\\/]/).pop() ?? pasta

export function lerFiltro(): string {
  try { return localStorage.getItem('luneta:categoria') ?? TODAS } catch { return TODAS }
}

export function lembrarFiltro(f: string): void {
  try { localStorage.setItem('luneta:categoria', f) } catch { /* sem armazenamento */ }
}

/** Gravação nova entra na categoria que estava aberta na tela inicial (se for uma categoria). */
export async function guardarNaCategoriaAtual(pasta: string): Promise<void> {
  const filtro = lerFiltro()
  if (filtro === TODAS || filtro === SEM) return
  const o = await window.api.organizacao.ler()
  if (!o.categorias.some((c) => c.id === filtro)) return
  await window.api.organizacao.salvar({ ...o, categoriaDe: { ...o.categoriaDe, [nomeDaPasta(pasta)]: filtro } })
}
