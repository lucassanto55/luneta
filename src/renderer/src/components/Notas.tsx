import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Minus, Pause, Play, Plus, X } from './Icones'
import { lerNotas, salvarNotas, type ConfigNotas } from '../lib/notas'

// Notas da aula: o roteiro que a pessoa escreve antes de gravar e que aparece numa janelinha
// durante a gravação, rolando sozinha como um teleprompter. A janelinha fica fora do vídeo (o
// processo principal liga a proteção de conteúdo). As duas telas leem e gravam o mesmo
// localStorage (mesma origem), então não precisa mandar o texto pelo processo principal.

/** Janela para escrever (ou colar) o roteiro antes de gravar. */
export function ModalNotas({ aoFechar }: { aoFechar: (c: ConfigNotas) => void }): React.JSX.Element {
  const [c, setC] = useState(lerNotas)
  const fechar = (): void => { salvarNotas(c); aoFechar(c) }
  useEffect(() => {
    const tecla = (e: KeyboardEvent): void => { if (e.key === 'Escape') fechar() }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  })
  // No body (portal): a tela inicial tem um transform da animação de entrada, que prendia o fundo escuro nela.
  return createPortal(
    <div className="fundo-modal" onMouseDown={(e) => { if (e.target === e.currentTarget) fechar() }}>
      <div className="modal-licenca modal-notas" role="dialog" aria-modal="true" aria-labelledby="titulo-notas">
        <button className="botao-icone fechar-modal" onClick={fechar} aria-label="Fechar"><X size={16} /></button>
        <h2 id="titulo-notas">Notas da aula</h2>
        <p className="modal-notas-texto">Escreva ou cole o roteiro. Durante a gravação ele aparece numa janelinha perto da câmera, rolando sozinho, e não sai no vídeo.</p>
        <textarea className="campo-notas" value={c.texto} autoFocus spellCheck
          placeholder={'Ex.: 1. Apresentar o tema da aula\n2. Mostrar a planilha de vendas\n3. Explicar a fórmula SOMA'}
          onChange={(e) => setC({ ...c, texto: e.target.value, ativo: c.ativo || !!e.target.value.trim() })} />
        <label className="notas-opcao">
          <span>Mostrar durante a gravação</span>
          <span className="chave">
            <input type="checkbox" role="switch" checked={c.ativo} onChange={(e) => setC({ ...c, ativo: e.target.checked })} aria-label="Mostrar as notas durante a gravação" />
            <span className="trilho" aria-hidden><span className="bolinha" /></span>
          </span>
        </label>
        <label className="notas-opcao">
          <span>Rolar sozinho, como teleprompter</span>
          <span className="chave">
            <input type="checkbox" role="switch" checked={c.rolar} onChange={(e) => setC({ ...c, rolar: e.target.checked })} aria-label="Rolar as notas sozinhas" />
            <span className="trilho" aria-hidden><span className="bolinha" /></span>
          </span>
        </label>
        <button className="botao-brilho" onClick={fechar}>Pronto</button>
      </div>
    </div>,
    document.body
  )
}

/** A janelinha das notas durante a gravação. Para de rolar quando a gravação pausa. */
export function JanelaNotas(): React.JSX.Element {
  const [c, setC] = useState(lerNotas)
  const [pausada, setPausada] = useState(false)
  const [rolando, setRolando] = useState(() => lerNotas().rolar)
  const caixa = useRef<HTMLDivElement>(null)

  useEffect(() => {
    document.documentElement.classList.add('janela-flutuante')
    const a = window.api.aoEstadoGravacao((e) => setPausada(e.pausada))
    return () => { a(); document.documentElement.classList.remove('janela-flutuante') }
  }, [])

  // Ajustes de velocidade e tamanho ficam guardados para a próxima aula.
  useEffect(() => { salvarNotas(c) }, [c])

  useEffect(() => {
    if (!rolando || pausada) return
    let id = 0, antes = performance.now(), sobra = 0
    const passo = (agora: number): void => {
      const el = caixa.current
      if (el) {
        sobra += ((agora - antes) / 1000) * c.velocidade
        const inteiro = Math.floor(sobra)
        if (inteiro) { el.scrollTop += inteiro; sobra -= inteiro }
      }
      antes = agora
      id = requestAnimationFrame(passo)
    }
    id = requestAnimationFrame(passo)
    return () => cancelAnimationFrame(id)
  }, [rolando, pausada, c.velocidade])

  const mudar = (campo: 'velocidade' | 'tamanho', delta: number, min: number, max: number): void =>
    setC((x) => ({ ...x, [campo]: Math.min(max, Math.max(min, x[campo] + delta)) }))

  return (
    <div className="janela-notas">
      <div className="notas-controles">
        <span className="notas-alca" title="Arraste para mudar de lugar">Notas</span>
        <button className="barra-botao" onClick={() => setRolando((r) => !r)} aria-label={rolando ? 'Parar a rolagem' : 'Rolar sozinho'}
          title={rolando ? 'Parar a rolagem' : 'Rolar sozinho'}>
          {rolando ? <Pause size={14} fill="currentColor" /> : <Play size={14} fill="currentColor" />}
        </button>
        <span className="notas-grupo" aria-label="Velocidade">
          <button className="barra-botao" onClick={() => mudar('velocidade', -6, 6, 120)} aria-label="Mais devagar" title="Mais devagar"><Minus size={13} /></button>
          <span className="notas-rotulo">Velocidade</span>
          <button className="barra-botao" onClick={() => mudar('velocidade', 6, 6, 120)} aria-label="Mais rápido" title="Mais rápido"><Plus size={13} /></button>
        </span>
        <span className="notas-grupo" aria-label="Tamanho da letra">
          <button className="barra-botao" onClick={() => mudar('tamanho', -2, 14, 60)} aria-label="Letra menor" title="Letra menor"><Minus size={13} /></button>
          <span className="notas-rotulo">Aa</span>
          <button className="barra-botao" onClick={() => mudar('tamanho', 2, 14, 60)} aria-label="Letra maior" title="Letra maior"><Plus size={13} /></button>
        </span>
      </div>
      <div className="notas-texto" ref={caixa} style={{ fontSize: c.tamanho }}>
        {c.texto.trim() ? c.texto : 'Sem notas. Escreva o roteiro em "Notas da aula", na tela inicial.'}
        <div className="notas-fim" aria-hidden />
      </div>
    </div>
  )
}
