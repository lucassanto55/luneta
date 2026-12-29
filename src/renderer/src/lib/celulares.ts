import { useEffect, useState } from 'react'
import type { Celular } from '../../../shared/aparelhos'

// Celulares Android ligados pelo cabo, para a tela inicial (ver components/FonteCelular.tsx).

/** Lista os celulares a cada 2 s enquanto `ativo` (o adb é rápido; a pessoa liga o cabo e aparece sozinho). */
export function useCelulares(ativo: boolean): { celulares: Celular[]; procurando: boolean } {
  const [celulares, setCelulares] = useState<Celular[]>([])
  const [procurando, setProcurando] = useState(true)
  useEffect(() => {
    if (!ativo) return
    let vivo = true
    let relogio: ReturnType<typeof setTimeout> | undefined
    const buscar = async (): Promise<void> => {
      const lista = await window.api.listarCelulares().catch(() => [] as Celular[])
      if (!vivo) return
      setCelulares(lista)
      setProcurando(false)
      relogio = setTimeout(() => void buscar(), 2000)
    }
    void buscar()
    return () => { vivo = false; clearTimeout(relogio) }
  }, [ativo])
  return { celulares, procurando: ativo && procurando }
}

/** O celular a gravar: o escolhido, se ainda estiver na lista; senão o primeiro pronto (ou o primeiro de todos). */
export function celularAtual(celulares: Celular[], serial: string): Celular | null {
  return celulares.find((c) => c.serial === serial) ?? celulares.find((c) => c.situacao === 'pronto') ?? celulares[0] ?? null
}
