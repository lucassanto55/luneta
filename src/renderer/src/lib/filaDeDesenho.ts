// Miniaturas desenhadas uma por quadro, em vez de todas de uma vez ao abrir uma aba. Medido em
// 21/10 com o processador 4× mais lento: as 10 de legenda prendiam a janela 682 ms (cada estilo
// usa uma fonte nova), as 24 de fundo da Pro ~390 ms e as 17 bordas ~260 ms.
const fila: (() => void)[] = []
let pedido = 0

/** Põe um desenho na fila; devolve a função que o tira (para o cleanup do useEffect). */
export function naFila(desenhar: () => void): () => void {
  fila.push(desenhar)
  pedido ||= requestAnimationFrame(proximo)
  return () => {
    const i = fila.indexOf(desenhar)
    if (i >= 0) fila.splice(i, 1)
  }
}

function proximo(): void {
  fila.shift()?.()
  pedido = fila.length ? requestAnimationFrame(proximo) : 0
}
