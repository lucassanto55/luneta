// "Meus estilos": estilos de legenda salvos pela pessoa (a marca pessoal dela).
// Ficam no armazenamento local do app, valendo para todas as gravações.

import { ESTILO_LEGENDA_PADRAO, type EstiloLegenda } from './legendas'

export interface EstiloSalvo {
  id: string
  nome: string
  estilo: EstiloLegenda
}

const CHAVE = 'luneta:meusEstilos'

export function listarEstilos(): EstiloSalvo[] {
  try {
    const lista = JSON.parse(localStorage.getItem(CHAVE) ?? '[]') as EstiloSalvo[]
    return lista.map((s) => ({ ...s, estilo: { ...ESTILO_LEGENDA_PADRAO, ...s.estilo } }))
  } catch {
    return []
  }
}

function gravar(lista: EstiloSalvo[]): void {
  try { localStorage.setItem(CHAVE, JSON.stringify(lista)) } catch { /* sem armazenamento */ }
}

export function salvarEstilo(nome: string, estilo: EstiloLegenda): EstiloSalvo[] {
  const lista = [...listarEstilos(), { id: 'meu-' + Math.random().toString(36).slice(2, 9), nome, estilo }]
  gravar(lista)
  return lista
}

export function apagarEstilo(id: string): EstiloSalvo[] {
  const lista = listarEstilos().filter((s) => s.id !== id)
  gravar(lista)
  return lista
}

export function estiloSalvo(id: string): EstiloLegenda | null {
  return listarEstilos().find((s) => s.id === id)?.estilo ?? null
}
