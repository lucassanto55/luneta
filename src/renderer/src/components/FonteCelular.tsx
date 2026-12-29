import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { Cable, CircleCheck, Smartphone, TriangleAlert, Usb, X } from './Icones'
import { PASSOS_DEPURACAO, avisoDoCelular, gravaSomDoCelular, type Celular } from '../../../shared/aparelhos'

// Gravar o celular Android pelo cabo, na tela inicial: a lista dos aparelhos ligados (atualizada a
// cada 2 s enquanto o celular é a fonte), o que fazer em cada situação e, quando há mais de um
// pronto, qual gravar. Escolhe o aparelho, desbloqueia, grava.

interface Props {
  celulares: Celular[]
  atual: Celular | null
  procurando: boolean
  escolher: (serial: string) => void
}

/** Logo abaixo da linha "Celular": escolher o aparelho, o aviso da situação e os passos da depuração USB. */
export function PainelCelular({ celulares, atual, procurando, escolher }: Props): React.JSX.Element {
  const aviso = avisoDoCelular(atual)
  const pronto = atual?.situacao === 'pronto'
  return (
    <div className={'painel-celular' + (pronto ? ' pronto' : '')} aria-live="polite">
      {celulares.length > 1 && (
        <label className="celular-escolha">
          <Smartphone size={14} aria-hidden />
          <select value={atual?.serial ?? ''} onChange={(e) => escolher(e.target.value)} aria-label="Celular a gravar">
            {celulares.map((c) => <option key={c.serial} value={c.serial}>{c.nome}{c.situacao === 'pronto' ? '' : ' (sem autorização)'}</option>)}
          </select>
        </label>
      )}
      <p className="celular-aviso">
        {procurando ? <Usb size={15} aria-hidden /> : pronto ? <CircleCheck size={15} aria-hidden /> : <TriangleAlert size={15} aria-hidden />}
        <span>
          <strong>{procurando ? 'Procurando o celular…' : aviso.titulo}</strong>
          {!procurando && <span>{aviso.detalhe}</span>}
        </span>
      </p>
      {!procurando && !atual && (
        <ol className="celular-passos" aria-label="Como ativar a depuração USB">
          {PASSOS_DEPURACAO.map((p) => <li key={p}>{p}</li>)}
        </ol>
      )}
    </div>
  )
}

/**
 * Antes de gravar o celular: o cartão de preparo (desbloquear
 * antes, não bloquear durante, permitir se o celular perguntar) e o botão de começar. Enter começa,
 * Esc cancela. Vai direto no body (portal): a tela inicial tem um transform da animação de entrada,
 * que prendia o fundo escuro dentro dela em vez da janela inteira.
 */
export function CartaoPreparo({ celular, comecar, cancelar }: { celular: Celular; comecar: () => void; cancelar: () => void }): React.JSX.Element {
  useEffect(() => {
    const tecla = (e: KeyboardEvent): void => { if (e.key === 'Escape') cancelar() }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  }, [cancelar])
  return createPortal(
    <div className="fundo-modal" onMouseDown={(e) => { if (e.target === e.currentTarget) cancelar() }}>
      <div className="modal-licenca cartao-preparo" role="dialog" aria-modal="true" aria-labelledby="titulo-preparo">
        <button className="botao-icone fechar-modal" onClick={cancelar} aria-label="Cancelar"><X size={16} /></button>
        <span className="preparo-icones" aria-hidden><Smartphone size={26} /><Cable size={22} /></span>
        <h2 id="titulo-preparo">Gravar {celular.nome}</h2>
        <p>Desbloqueie o celular antes de começar e não deixe a tela dele apagar até o fim da gravação. Se o celular perguntar, toque em <strong>Permitir</strong>.</p>
        <p className="preparo-som">{gravaSomDoCelular(celular.android) ? 'O som do celular é gravado junto (e fica mudo nele enquanto grava).' : 'Este Android é anterior ao 11: o som do celular não é gravado; o microfone, sim.'}</p>
        <button className="botao-brilho" onClick={comecar} autoFocus>Começar a gravar</button>
      </div>
    </div>,
    document.body
  )
}
