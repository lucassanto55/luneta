import { useEffect, useRef, useState } from 'react'
import { Check, KeyRound, Sparkles, X } from './Icones'
import type { EstadoLicenca } from '../../../shared/tipos'

interface Props {
  estado: EstadoLicenca | null
  fechar: () => void
}

const semPrefixoIpc = (e: unknown): string => (e as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
const data = (ms: number): string => new Date(ms).toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' })

const URL_COMPRAR = 'https://lunetaapp.com/comprar?utm_source=app&utm_campaign=painel-pro'
const VANTAGENS = ['Sem a marca d’água “Feito com Luneta”', 'Sua marca (logo ou nome) nos vídeos', 'Exportação em 2K e 4K', 'Fundos animados e bordas animadas para a câmera', 'Legendas também em inglês', 'Links para compartilhar que não expiram (até 2 GB)', 'Em até 3 computadores seus']

/** Janela da Luneta Pro: ativar a chave, ver o plano e desativar este computador. */
export default function PainelLicenca({ estado, fechar }: Props): React.JSX.Element {
  const [chave, setChave] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [confirmar, setConfirmar] = useState(false)
  const campo = useRef<HTMLInputElement>(null)

  useEffect(() => {
    campo.current?.focus()
    const esc = (e: KeyboardEvent): void => { if (e.key === 'Escape') fechar() }
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [fechar])

  async function ativar(e: React.FormEvent): Promise<void> {
    e.preventDefault()
    setErro(null)
    setOcupado(true)
    try {
      await window.api.licenca.ativar(chave)
      setChave('')
    } catch (er) {
      setErro(semPrefixoIpc(er))
    } finally {
      setOcupado(false)
    }
  }

  async function desativar(): Promise<void> {
    setErro(null)
    setOcupado(true)
    try {
      await window.api.licenca.desativar()
      setConfirmar(false)
    } catch (er) {
      setErro(semPrefixoIpc(er))
    } finally {
      setOcupado(false)
    }
  }

  // Aceita colar com espaços ou minúsculas; mostra no formato LUN-XXXXX-...
  const formatar = (v: string): string => v.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 27)

  return (
    <div className="fundo-modal" onMouseDown={(e) => { if (e.target === e.currentTarget) fechar() }}>
      <div className="modal-licenca" role="dialog" aria-modal="true" aria-labelledby="titulo-licenca">
        <button className="botao-icone fechar-modal" onClick={fechar} aria-label="Fechar"><X size={16} /></button>
        <div className="selo-pro"><Sparkles size={18} /></div>
        <h2 id="titulo-licenca">{estado?.pro ? 'Você tem a Luneta Pro' : 'Luneta Pro'}</h2>

        {estado?.pro ? (
          <>
            <ul className="detalhes-licenca">
              <li><span>Plano</span><strong>{estado.plano === 'vitalicio' ? 'Vitalício' : 'Anual'}</strong></li>
              {estado.expiraEm ? <li><span>Renova em</span><strong>{data(estado.expiraEm)}</strong></li> : null}
              <li><span>Conta</span><strong>{estado.email}</strong></li>
              {estado.validoAte ? <li><span>Funciona sem internet até</span><strong>{data(estado.validoAte)}</strong></li> : null}
            </ul>
            <ul className="vantagens">
              {VANTAGENS.map((v) => <li key={v}><Check size={14} /> {v}</li>)}
            </ul>
            {confirmar ? (
              <div className="confirmar">
                <span>Desativar a Luneta Pro neste computador? A vaga fica livre para usar em outro.</span>
                <button className="botao-fantasma" onClick={desativar} disabled={ocupado}>Desativar</button>
                <button className="botao-fantasma" onClick={() => setConfirmar(false)}>Manter</button>
              </div>
            ) : (
              <button className="botao-fantasma largo" onClick={() => setConfirmar(true)}>Desativar neste computador</button>
            )}
          </>
        ) : (
          <>
            <p className="painel-info">Você está na versão grátis: tudo liberado, com a marca “Feito com Luneta” no vídeo.</p>
            <ul className="vantagens">
              {VANTAGENS.map((v) => <li key={v}><Check size={14} /> {v}</li>)}
            </ul>
            {estado?.aviso && <p className="aviso-erro inline">{estado.aviso}</p>}
            {/* Abre no navegador (o app manda todo link novo para o navegador padrão). */}
            <a className="botao-brilho largo comprar-pro" href={URL_COMPRAR} target="_blank" rel="noreferrer">
              <Sparkles size={14} /> Comprar a Luneta Pro
            </a>
            <p className="painel-info centro">Pix ou cartão em até 12x, em reais. Garantia de 30 dias.</p>
            <form className="form-chave" onSubmit={ativar}>
              <label htmlFor="campo-chave">Já comprou? Cole a chave que chegou no seu e-mail</label>
              <div className="linha-chave">
                <KeyRound size={16} />
                <input id="campo-chave" ref={campo} value={chave} onChange={(e) => setChave(formatar(e.target.value))}
                  placeholder="LUN-XXXXX-XXXXX-XXXXX-XXXXX" spellCheck={false} autoComplete="off" />
              </div>
              <button className="botao-fantasma largo" type="submit" disabled={ocupado || chave.length < 27}>
                {ocupado ? 'Ativando…' : 'Ativar'}
              </button>
            </form>
          </>
        )}
        {erro && <p className="aviso-erro inline">{erro}</p>}
      </div>
    </div>
  )
}

/** Botão da barra do topo: "Luneta Pro" na versão grátis, selo discreto quando já é Pro. */
export function BotaoPro({ licenca, abrir }: { licenca: EstadoLicenca | null; abrir: () => void }): React.JSX.Element | null {
  if (!licenca) return null
  return licenca.pro ? (
    <button className="selo-pro-barra" onClick={abrir} title="Sua licença Luneta Pro"><Sparkles size={13} /> Pro</button>
  ) : (
    <button className="botao-pro" onClick={abrir} title="Tirar a marca d’água e ter links permanentes"><Sparkles size={14} /> Luneta Pro</button>
  )
}
