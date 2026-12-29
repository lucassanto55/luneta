import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { AppWindow, RefreshCw, X } from './Icones'
import type { JanelaAberta } from '../../../preload'

interface Props {
  atual: string | null
  escolher: (j: JanelaAberta) => void
  fechar: () => void
}

/**
 * Escolher uma janela aberta para gravar só ela, pela miniatura e pelo nome. Na hora de gravar ela vem para a frente e a gravação é o retângulo dela.
 */
export default function EscolhaJanela({ atual, escolher, fechar }: Props): React.JSX.Element {
  const [janelas, setJanelas] = useState<JanelaAberta[] | null>(null)
  const [erro, setErro] = useState(false)

  const atualizar = (): void => {
    setErro(false)
    setJanelas(null)
    window.api.listarJanelas().then(setJanelas).catch(() => { setJanelas([]); setErro(true) })
  }
  useEffect(() => {
    atualizar()
    const tecla = (e: KeyboardEvent): void => { if (e.key === 'Escape') fechar() }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  }, [])

  // No body (portal), como as notas: a tela inicial tem um transform que prenderia o fundo escuro nela.
  return createPortal(
    <div className="fundo-modal" onMouseDown={(e) => { if (e.target === e.currentTarget) fechar() }}>
      <div className="modal-licenca modal-janelas" role="dialog" aria-modal="true" aria-labelledby="titulo-janelas">
        <button className="botao-icone fechar-modal" onClick={fechar} aria-label="Fechar"><X size={16} /></button>
        <h2 id="titulo-janelas">Gravar uma janela</h2>
        <p className="modal-janelas-texto">
          Na hora de gravar, ela vem para a frente e só ela entra no vídeo. Deixe a janela parada no lugar enquanto grava.
        </p>
        {janelas === null ? (
          <p className="janelas-vazio">Procurando as janelas abertas…</p>
        ) : janelas.length === 0 ? (
          <p className="janelas-vazio">{erro ? 'Não consegui listar as janelas.' : 'Nenhuma janela aberta para gravar. Abra o programa e atualize.'}</p>
        ) : (
          <ul className="grade-janelas" role="listbox" aria-label="Janelas abertas">
            {janelas.map((j) => (
              <li key={j.hwnd}>
                <button role="option" aria-selected={atual === j.hwnd} className={'cartao-janela' + (atual === j.hwnd ? ' ativo' : '')}
                  onClick={() => escolher(j)} title={j.nome}>
                  <span className="cartao-janela-miniatura">
                    {j.miniatura ? <img src={j.miniatura} alt="" draggable={false} /> : (
                      <span className="janela-minimizada">
                        {j.icone ? <img src={j.icone} alt="" width={32} height={32} /> : <AppWindow size={28} aria-hidden />}
                        <span>Minimizada</span>
                      </span>
                    )}
                  </span>
                  <span className="cartao-janela-nome">
                    {j.icone ? <img src={j.icone} alt="" width={16} height={16} /> : <AppWindow size={15} aria-hidden />}
                    <span>{j.nome}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <button className="botao-fantasma pequeno atualizar-janelas" onClick={atualizar}><RefreshCw size={13} aria-hidden /> Atualizar a lista</button>
      </div>
    </div>,
    document.body
  )
}
