import { useEffect, useState } from 'react'
import type { EstadoLicenca } from '../../../shared/tipos'

/** Estado da licença Pro, atualizado quando ela muda (ativou, desativou, renovou, venceu). */
export function useLicenca(): EstadoLicenca | null {
  const [estado, setEstado] = useState<EstadoLicenca | null>(null)
  useEffect(() => {
    let vivo = true
    window.api.licenca.estado().then((e) => vivo && setEstado(e)).catch(() => vivo && setEstado({ pro: false }))
    const parar = window.api.licenca.aoMudar(setEstado)
    return () => { vivo = false; parar() }
  }, [])
  return estado
}
