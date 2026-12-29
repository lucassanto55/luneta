import { useEffect, useState } from 'react'
import { Flag, Pause, Play, Square } from './Icones'

// Janelinhas que aparecem durante a gravação. O Windows as deixa de fora da captura (o processo
// principal liga a proteção de conteúdo), então elas ficam visíveis para a pessoa e não no vídeo.

function useJanelaFlutuante(): void {
  useEffect(() => {
    document.documentElement.classList.add('janela-flutuante')
    return () => document.documentElement.classList.remove('janela-flutuante')
  }, [])
}

const relogio = (s: number): string => {
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), seg = s % 60
  const dois = (n: number): string => String(n).padStart(2, '0')
  return h ? `${h}:${dois(m)}:${dois(seg)}` : `${dois(m)}:${dois(seg)}`
}

/** Barrinha no alto da tela: tempo gravado, pausar/retomar, marcador e parar. Arrastável. */
export function BarraGravacao(): React.JSX.Element {
  useJanelaFlutuante()
  const [estado, setEstado] = useState({ pausada: false, segundos: 0 })
  const [marcou, setMarcou] = useState(0)
  const [ocupada, setOcupada] = useState(false)

  useEffect(() => {
    void window.api.estadoGravacao().then(setEstado)
    const a = window.api.aoEstadoGravacao(setEstado)
    const b = window.api.aoMarcar(() => setMarcou((n) => n + 1))
    return () => { a(); b() }
  }, [])

  // O aviso "Marcado" some sozinho.
  useEffect(() => {
    if (!marcou) return
    const id = setTimeout(() => setMarcou(0), 1400)
    return () => clearTimeout(id)
  }, [marcou])

  const pausar = async (): Promise<void> => {
    setOcupada(true)
    try { await window.api.alternarPausa() } finally { setOcupada(false) }
  }

  return (
    <div className={`barra-gravacao${estado.pausada ? ' pausada' : ''}`} role="toolbar" aria-label="Controles da gravação">
      <div className="barra-alca" title="Arraste para mudar de lugar">
        <span className="barra-ponto" aria-hidden />
        <output className="barra-tempo" aria-label="Tempo gravado">{marcou ? 'Marcado' : estado.pausada ? 'Pausada' : relogio(estado.segundos)}</output>
      </div>
      <button className="barra-botao" onClick={() => void pausar()} disabled={ocupada}
        title={estado.pausada ? 'Retomar (Ctrl+Shift+Espaço)' : 'Pausar (Ctrl+Shift+Espaço)'} aria-label={estado.pausada ? 'Retomar' : 'Pausar'}>
        {estado.pausada ? <Play size={15} fill="currentColor" /> : <Pause size={15} fill="currentColor" />}
      </button>
      <button className="barra-botao" onClick={() => void window.api.marcarMomento()} disabled={estado.pausada}
        title="Pôr um marcador aqui (Ctrl+Shift+M)" aria-label="Pôr marcador">
        <Flag size={15} />
      </button>
      <button className="barra-botao parar" onClick={() => void window.api.pararGravacao()} title="Parar e abrir no editor (Ctrl+Shift+X)" aria-label="Parar gravação">
        <Square size={13} fill="currentColor" />
      </button>
    </div>
  )
}

/** Contagem regressiva no meio da tela antes de a gravação começar. */
export function Contagem({ segundos }: { segundos: number }): React.JSX.Element {
  useJanelaFlutuante()
  const [n, setN] = useState(segundos)
  useEffect(() => {
    if (n <= 0) return
    const id = setTimeout(() => setN(n - 1), 1000)
    return () => clearTimeout(id)
  }, [n])
  return (
    <div className="contagem" role="timer" aria-live="assertive">
      {n > 0 && <span key={n} className="contagem-numero">{n}</span>}
    </div>
  )
}
