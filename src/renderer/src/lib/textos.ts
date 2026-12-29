// Títulos e chamadas na tela ("Passo 1", "Link na bio"...). Usam o mesmo motor das
// legendas, com um estilo pronto ou um estilo salvo pela pessoa.

import { aplicarEstiloPronto, desenharLegenda, ESTILO_LEGENDA_PADRAO, type EstiloLegenda, type Frase } from './legendas'
import { estiloSalvo } from './estilosUsuario'

export interface TextoTela {
  id: string
  texto: string
  inicio: number
  fim: number
  estilo: string // id de um estilo pronto ou de um estilo salvo
  posicaoY: number
  tamanho: number
}

export const SUGESTOES = ['Passo 1', 'Clique aqui 👆', 'Link na bio 🔗', 'Inscreva-se 🔔', 'Antes ➜ Depois', 'Atenção ⚠️']

export function novoTexto(texto: string, t: number, dur: number): TextoTela {
  return {
    id: Math.random().toString(36).slice(2, 9),
    texto,
    inicio: Math.max(0, t),
    fim: Math.min(dur, t + 3),
    estilo: 'impacto',
    posicaoY: 0.16,
    tamanho: 1
  }
}

function estiloDoTexto(tx: TextoTela): EstiloLegenda {
  const base = estiloSalvo(tx.estilo) ?? aplicarEstiloPronto(tx.estilo, ESTILO_LEGENDA_PADRAO)
  // Título não "fala": sem destaque de palavra, sem emoji automático, frase inteira de uma vez.
  return {
    ...base, ativo: true, modo: 'frase', palavrasPorFrase: 99, destaque: false, emojis: false,
    posicaoY: tx.posicaoY, tamanho: base.tamanho * tx.tamanho
  }
}

export function desenharTextos(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  textos: TextoTela[],
  t: number,
  outW: number,
  outH: number
): void {
  for (const tx of textos) {
    if (t < tx.inicio || t > tx.fim || !tx.texto.trim()) continue
    const palavras = tx.texto.trim().split(/\s+/).map((texto) => ({ inicio: tx.inicio, fim: tx.fim, texto }))
    // fim - 0.2: a legenda segura 0,2 s a mais por padrão; o título some exatamente no fim.
    const frase: Frase = { inicio: tx.inicio, fim: tx.fim - 0.2, palavras }
    desenharLegenda(ctx, [frase], estiloDoTexto(tx), t, outW, outH)
  }
}
