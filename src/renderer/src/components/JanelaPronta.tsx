import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, Copy, Download, ExternalLink, FolderOpen, Link2 } from './Icones'
import { guardarJanelaPronta, mostrarJanelaPronta } from '../lib/janelaPronta'

type Acao = 'link' | 'copiar' | 'salvar'

interface Props {
  pasta: string
  /** Prévia do editor (já com fundo, zoom e câmera): a janela mostra uma cópia pequena dela. */
  previa: React.RefObject<HTMLCanvasElement | null>
  duracao: number
  /** O editor terminou de carregar a gravação e já pode exportar. */
  pronto: boolean
  gratis: boolean
  resolucao: string
  /** Andamento da exportação do editor (0 a 1), ou null. */
  progresso: number | null
  /** Exporta o MP4 com a edição atual (a mesma do botão Exportar) e devolve o caminho. */
  gerarMp4: () => Promise<string>
  cancelarMp4: () => void
  metaLink: { titulo: string; duracao: number; largura: number; altura: number }
  nomeArquivo: string
  abrirPro: () => void
  aoFechar: () => void
}

const semPrefixoIpc = (e: unknown): string => (e as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')

function relogio(seg: number): string {
  const s = Math.max(0, Math.round(seg))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/** Dias inteiros até a data (ms), no mínimo 1: "funciona por 7 dias". */
function diasAte(ms: number): number {
  return Math.max(1, Math.round((ms - Date.now()) / 86_400_000))
}

/**
 * "Gravação pronta": aparece por cima do editor logo depois de parar a gravação, com o que a pessoa
 * mais faz em seguida. Esc ou "Editar" fecham (e cancelam o que estiver em andamento); a chave
 * desliga a janela para as próximas gravações.
 */
export default function JanelaPronta(p: Props): React.JSX.Element {
  const [rodando, setRodando] = useState<Acao | null>(null)
  const [enviando, setEnviando] = useState<number | null>(null)
  const [feito, setFeito] = useState<{ acao: Acao; texto: string } | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [ligada, setLigada] = useState(mostrarJanelaPronta)
  // MP4 já feito nesta janela e com que plano/resolução (ativar a Pro aqui pede um vídeo novo, sem selo).
  const mp4 = useRef<{ caminho: string; chave: string } | null>(null)
  const cancelado = useRef(false)
  // O que está em andamento agora (para cancelar certo, inclusive se a janela sumir no meio).
  const etapa = useRef<'video' | 'envio' | null>(null)
  const dialogo = useRef<HTMLDivElement>(null)
  const miniatura = useRef<HTMLCanvasElement>(null)
  const fecharRef = useRef<() => void>(() => {})

  // Cópia pequena da prévia, atualizada de vez em quando (a prévia em si continua no editor).
  useEffect(() => {
    const copiar = (): void => {
      const origem = p.previa.current, destino = miniatura.current
      if (!origem || !destino || !origem.width || !origem.height) return
      const caixaW = destino.clientWidth, caixaH = destino.clientHeight
      if (!caixaW || !caixaH) return
      const escala = Math.min(caixaW / origem.width, caixaH / origem.height) * devicePixelRatio
      const w = Math.round(origem.width * escala), h = Math.round(origem.height * escala)
      if (destino.width !== w || destino.height !== h) { destino.width = w; destino.height = h }
      destino.getContext('2d')?.drawImage(origem, 0, 0, w, h)
    }
    copiar()
    const id = setInterval(copiar, 400)
    return () => clearInterval(id)
  }, [p.previa])

  async function garantirMp4(): Promise<string> {
    const chave = `${p.gratis}|${p.resolucao}`
    if (mp4.current?.chave !== chave) {
      etapa.current = 'video'
      mp4.current = { caminho: await p.gerarMp4(), chave }
    }
    return mp4.current.caminho
  }

  /** Depois de cada espera: se a pessoa cancelou (Esc, Cancelar, Editar), nada mais acontece. */
  function seguir(): void {
    if (cancelado.current) throw new DOMException('Cancelado', 'AbortError')
  }

  async function executar(acao: Acao): Promise<void> {
    if (rodando || !p.pronto) return
    cancelado.current = false
    setRodando(acao)
    setFeito(null)
    setErro(null)
    try {
      const arquivo = await garantirMp4()
      seguir()
      etapa.current = null
      if (acao === 'link') {
        let estado = await window.api.link.ler(p.pasta)
        seguir()
        if (!estado.link || estado.desatualizado) {
          setEnviando(0)
          etapa.current = 'envio'
          estado = await window.api.link.criar(p.pasta, p.metaLink, setEnviando) // já copia o link
        } else await window.api.link.copiar(p.pasta)
        seguir()
        const dias = estado.link?.expiraEm ? diasAte(estado.link.expiraEm) : 0
        setFeito({ acao, texto: 'Link copiado. Cole no WhatsApp, no e-mail ou onde quiser.' + (dias ? ` Ele funciona por ${dias} dias.` : '') })
      } else if (acao === 'copiar') {
        await window.api.copiarArquivo(arquivo)
        seguir()
        setFeito({ acao, texto: 'Vídeo copiado. Cole com Ctrl+V na conversa do WhatsApp, no e-mail ou numa pasta.' })
      } else {
        const destino = await window.api.salvarArquivoComo(arquivo, p.nomeArquivo)
        if (destino && !cancelado.current) setFeito({ acao, texto: `Salvo como ${destino.split(/[\\/]/).pop()}.` })
      }
    } catch (e) {
      if (!cancelado.current && !/abort/i.test(String(e))) setErro(semPrefixoIpc(e))
    } finally {
      etapa.current = null
      setRodando(null)
      setEnviando(null)
    }
  }

  function cancelar(): void {
    cancelado.current = true
    if (etapa.current === 'envio') void window.api.link.cancelar()
    else if (etapa.current === 'video') p.cancelarMp4()
  }
  const cancelarRef = useRef(cancelar)
  useEffect(() => { cancelarRef.current = cancelar })
  // A janela pode sumir sem passar por "fechar" (ex.: o editor fechou): cancela o que ficou rodando.
  useEffect(() => () => cancelarRef.current(), [])

  function fechar(): void {
    if (rodando) cancelar()
    p.aoFechar()
  }
  useEffect(() => { fecharRef.current = fechar })

  useEffect(() => {
    const tecla = (e: KeyboardEvent): void => {
      if (document.querySelector('.modal-licenca')) return // a janela do Pro, por cima, cuida das teclas
      if (e.key === 'Escape') {
        e.preventDefault()
        fecharRef.current()
      } else if (e.key === 'Tab' && dialogo.current) {
        // O Tab dá a volta dentro da janela: o foco não escapa para o editor por trás.
        const focaveis = [...dialogo.current.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled)')]
        if (!focaveis.length) return
        const i = focaveis.indexOf(document.activeElement as HTMLElement)
        const proximo = e.shiftKey ? (i <= 0 ? focaveis.length - 1 : i - 1) : (i === -1 || i === focaveis.length - 1 ? 0 : i + 1)
        e.preventDefault()
        focaveis[proximo].focus()
      }
    }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  }, [])

  const acoes: { id: Acao; nome: string; sub: string; Icone: typeof Link2 }[] = [
    { id: 'link', nome: 'Copiar o link', sub: p.gratis ? 'Vale por 7 dias' : 'Abre no navegador', Icone: Link2 },
    { id: 'copiar', nome: 'Copiar o vídeo', sub: 'Cole no WhatsApp', Icone: Copy },
    { id: 'salvar', nome: 'Salvar o vídeo', sub: `MP4 em ${p.resolucao}`, Icone: Download }
  ]

  const andamento = enviando !== null
    ? { texto: 'Enviando o vídeo', valor: enviando }
    : rodando ? { texto: 'Preparando o vídeo', valor: p.progresso ?? 0 } : null

  // No body: dentro da .tela do editor, os filhos diretos viram position: relative.
  return createPortal(
    <div className="fundo-modal fundo-pronta">
      <div ref={dialogo} className="janela-pronta" role="dialog" aria-modal="true" aria-labelledby="titulo-pronta">
        <div className="pronta-previa">
          <canvas ref={miniatura} aria-hidden />
          <span className="pronta-duracao">{relogio(p.duracao)}</span>
        </div>
        <div className="pronta-texto">
          <h2 id="titulo-pronta">Gravação pronta</h2>
          <p>Mande agora do jeito que está ou abra no editor para ajustar.</p>
        </div>

        <div className="pronta-acoes">
          {acoes.map(({ id, nome, sub, Icone }, i) => {
            const ok = feito?.acao === id
            return (
              <button key={id} className={'pronta-acao' + (rodando === id ? ' rodando' : '') + (ok ? ' feito' : '')}
                style={{ animationDelay: `${60 + i * 40}ms` }}
                onClick={() => void executar(id)} disabled={!p.pronto || (rodando !== null && rodando !== id)}
                aria-busy={rodando === id} title={p.pronto ? undefined : 'Carregando a gravação…'}>
                <span className="pronta-icone">{ok ? <Check size={18} /> : <Icone size={18} />}</span>
                <strong>{nome}</strong>
                <span>{p.pronto ? sub : 'Carregando…'}</span>
              </button>
            )
          })}
        </div>

        <div className="pronta-estado" aria-live="polite">
          {andamento ? (
            <div className="pronta-andamento">
              <div className="pronta-andamento-linha">
                <span>{andamento.texto}… <b>{Math.round(andamento.valor * 100)}%</b></span>
                <button className="link-tempo" onClick={cancelar}>Cancelar</button>
              </div>
              <div className="barra-progresso"><span style={{ width: `${andamento.valor * 100}%` }} /></div>
            </div>
          ) : erro ? (
            <p className="aviso-erro inline">{erro}</p>
          ) : feito ? (
            <p className="pronta-feito">
              <span>{feito.texto}</span>
              {feito.acao === 'link' && (
                <button className="link-tempo" onClick={() => window.api.link.abrir(p.pasta)}><ExternalLink size={13} /> Abrir</button>
              )}
              {feito.acao === 'salvar' && (
                <button className="link-tempo" onClick={() => window.api.mostrarSalvo()}><FolderOpen size={13} /> Mostrar na pasta</button>
              )}
            </p>
          ) : p.gratis ? (
            <p className="pronta-gratis">
              Grátis: até 1080p, com o selo “Feito com Luneta”. <button className="link-tempo" onClick={p.abrirPro}>Sem selo na Pro</button>
            </p>
          ) : null}
        </div>

        <div className="pronta-rodape">
          <label className="chave pronta-chave">
            <input type="checkbox" role="switch" checked={ligada}
              onChange={(e) => { setLigada(e.target.checked); guardarJanelaPronta(e.target.checked) }} />
            <span className="trilho" aria-hidden><span className="bolinha" /></span>
            <span>Mostrar ao parar de gravar</span>
          </label>
          <button className="botao-brilho" onClick={fechar} autoFocus>
            Editar <kbd>Esc</kbd>
          </button>
        </div>
      </div>
    </div>,
    document.body
  )
}
