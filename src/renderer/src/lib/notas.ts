// Notas da aula (roteiro do teleprompter), guardadas no localStorage. A tela inicial e a
// janelinha da gravação têm a mesma origem, então as duas leem e gravam o mesmo lugar.

export interface ConfigNotas {
  texto: string
  /** Mostrar as notas durante a gravação. */
  ativo: boolean
  rolar: boolean
  /** Velocidade da rolagem, em pixels por segundo. */
  velocidade: number
  /** Tamanho da letra, em pixels. */
  tamanho: number
}

const CHAVE = 'luneta:notas'
const PADRAO: ConfigNotas = { texto: '', ativo: false, rolar: true, velocidade: 28, tamanho: 26 }

export function lerNotas(): ConfigNotas {
  try {
    const salvo = localStorage.getItem(CHAVE)
    return salvo ? { ...PADRAO, ...(JSON.parse(salvo) as Partial<ConfigNotas>) } : PADRAO
  } catch {
    return PADRAO
  }
}

export function salvarNotas(c: ConfigNotas): void {
  try { localStorage.setItem(CHAVE, JSON.stringify(c)) } catch { /* sem armazenamento */ }
}
