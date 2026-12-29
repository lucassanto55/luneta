import { useEffect, useRef, useState } from 'react'

// Camada por cima da tela inteira para escolher a área a gravar: arrastar desenha o retângulo,
// Enter (ou o botão) confirma, Esc cancela. As medidas vão em pixels da tela (DIP) a partir do
// canto da tela; o processo principal converte para os pixels físicos da captura.

interface Ret { x: number; y: number; largura: number; altura: number }

const MINIMO = 32

export function SeletorArea(): React.JSX.Element {
  const [ret, setRet] = useState<Ret | null>(null)
  const inicio = useRef<{ x: number; y: number } | null>(null)
  const [arrastando, setArrastando] = useState(false)

  useEffect(() => {
    document.documentElement.classList.add('janela-flutuante')
    return () => document.documentElement.classList.remove('janela-flutuante')
  }, [])

  const valido = !!ret && ret.largura >= MINIMO && ret.altura >= MINIMO
  const confirmar = (): void => { if (valido) window.api.resultadoArea(ret) }
  const cancelar = (): void => window.api.resultadoArea(null)

  useEffect(() => {
    const tecla = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') cancelar()
      if (e.key === 'Enter') confirmar()
    }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  })

  const apertar = (e: React.PointerEvent): void => {
    if ((e.target as HTMLElement).closest('button')) return
    e.currentTarget.setPointerCapture(e.pointerId)
    inicio.current = { x: e.clientX, y: e.clientY }
    setArrastando(true)
    setRet({ x: e.clientX, y: e.clientY, largura: 0, altura: 0 })
  }
  const mover = (e: React.PointerEvent): void => {
    const i = inicio.current
    if (!i) return
    setRet({ x: Math.min(i.x, e.clientX), y: Math.min(i.y, e.clientY), largura: Math.abs(e.clientX - i.x), altura: Math.abs(e.clientY - i.y) })
  }
  const soltar = (): void => { inicio.current = null; setArrastando(false) }

  const escala = window.devicePixelRatio || 1
  return (
    <div className="seletor-area" onPointerDown={apertar} onPointerMove={mover} onPointerUp={soltar}>
      {ret && ret.largura > 0 ? (
        <div className="seletor-recorte" style={{ left: ret.x, top: ret.y, width: ret.largura, height: ret.altura }}>
          <span className="seletor-medida">{Math.round(ret.largura * escala)} × {Math.round(ret.altura * escala)}</span>
          {valido && !arrastando && (
            <span className="seletor-acoes">
              <button className="botao-brilho" onClick={confirmar}>Gravar esta área</button>
              <button className="botao-fantasma" onClick={cancelar}>Cancelar</button>
            </span>
          )}
        </div>
      ) : (
        <p className="seletor-dica">Arraste para escolher a área que vai ser gravada. <kbd>Enter</kbd> confirma, <kbd>Esc</kbd> cancela.</p>
      )}
    </div>
  )
}
