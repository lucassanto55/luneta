import { useEffect, useState } from 'react'
import { Check, Copy, ExternalLink, Link2, RefreshCw, Trash2 } from './Icones'
import type { EstadoLink } from '../../../shared/tipos'

interface Props {
  pasta: string
  /** Dados do vídeo para a página do link. */
  meta: { titulo: string; duracao: number; largura: number; altura: number }
  /** Muda a cada exportação: relê o estado do link (o vídeo pode ter mudado). */
  versao: string | null
}

const semPrefixoIpc = (e: unknown): string => (e as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')

/** "Criar link para compartilhar", no painel de exportar (depois de exportar o MP4). */
export default function PainelLink({ pasta, meta, versao }: Props): React.JSX.Element | null {
  const [estado, setEstado] = useState<EstadoLink | null>(null)
  const [progresso, setProgresso] = useState<number | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [copiado, setCopiado] = useState(false)
  const [confirmarApagar, setConfirmarApagar] = useState(false)

  useEffect(() => {
    window.api.link.ler(pasta).then(setEstado).catch(() => setEstado(null))
  }, [pasta, versao])

  async function criar(): Promise<void> {
    setErro(null)
    setProgresso(0)
    try {
      setEstado(await window.api.link.criar(pasta, meta, setProgresso))
      setCopiado(true) // o link já vai para a área de transferência
      setTimeout(() => setCopiado(false), 2500)
    } catch (e) {
      const msg = semPrefixoIpc(e)
      if (!/abort/i.test(msg)) setErro(msg)
    } finally {
      setProgresso(null)
    }
  }

  async function copiar(): Promise<void> {
    await window.api.link.copiar(pasta)
    setCopiado(true)
    setTimeout(() => setCopiado(false), 2000)
  }

  async function apagar(): Promise<void> {
    setErro(null)
    try {
      await window.api.link.apagar(pasta)
      setEstado(await window.api.link.ler(pasta))
    } catch (e) {
      setErro(semPrefixoIpc(e))
    } finally {
      setConfirmarApagar(false)
    }
  }

  if (!estado || (!estado.temVideo && !estado.link)) return null

  return (
    <div className="painel-link">
      {progresso !== null ? (
        <>
          <div className="barra-progresso"><span style={{ width: `${progresso * 100}%` }} /></div>
          <button className="botao-fantasma largo" onClick={() => window.api.link.cancelar()}>
            Enviando… {Math.round(progresso * 100)}% · Cancelar
          </button>
        </>
      ) : estado.link ? (
        <>
          <div className="link-pronto">
            <input readOnly value={estado.link.url} aria-label="Link do vídeo" onFocus={(e) => e.currentTarget.select()} />
            <button className="botao-icone" onClick={copiar} title="Copiar link" aria-label="Copiar link">
              {copiado ? <Check size={15} /> : <Copy size={15} />}
            </button>
            <button className="botao-icone" onClick={() => window.api.link.abrir(pasta)} title="Abrir no navegador" aria-label="Abrir no navegador">
              <ExternalLink size={15} />
            </button>
            <button className="botao-icone" onClick={() => setConfirmarApagar(true)} title="Apagar link" aria-label="Apagar link">
              <Trash2 size={15} />
            </button>
          </div>
          {copiado && <p className="painel-info sucesso">Link copiado. É só colar no WhatsApp, e-mail ou onde quiser.</p>}
          {confirmarApagar && (
            <div className="confirmar">
              <span>Apagar o vídeo do link? Quem tiver o link não vai mais conseguir assistir.</span>
              <button className="botao-fantasma" onClick={apagar}>Apagar</button>
              <button className="botao-fantasma" onClick={() => setConfirmarApagar(false)}>Manter</button>
            </div>
          )}
          {estado.desatualizado && estado.temVideo && (
            <button className="botao-fantasma largo" onClick={criar} title="Envia o vídeo novo (o link muda)">
              <RefreshCw size={14} /> Você exportou de novo: atualizar o link
            </button>
          )}
        </>
      ) : (
        <>
          <button className="botao-fantasma largo" onClick={criar}>
            <Link2 size={16} /> Criar link para compartilhar
          </button>
          <p className="painel-info">Quem tiver o link assiste no navegador. O vídeo não aparece em buscas, e você pode apagar quando quiser.</p>
        </>
      )}
      {erro && <p className="aviso-erro inline">{erro}</p>}
    </div>
  )
}
