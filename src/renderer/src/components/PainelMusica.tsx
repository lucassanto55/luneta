import { useEffect, useRef, useState } from 'react'
import { Check, FolderOpen, Play, Plus, Square } from './Icones'
import type { MusicaDisponivel } from '../../../shared/tipos'
import { Chave, Deslizante, Grupo } from './Inspetor'

interface Props {
  musica: string | null
  volume: number
  muda: boolean
  escolher: (id: string | null) => void
  setVolume: (v: number) => void
  setMuda: (m: boolean) => void
  /** O vídeo da prévia começou a tocar: a prévia da música para. */
  tocandoVideo: boolean
  pausarVideo: () => void
}

/**
 * Música de fundo: a lista das que vêm com a Luneta, por categoria, com
 * Tocar/Parar para ouvir antes; "Suas músicas" (pasta Documentos\Luneta\Músicas); volume só da música.
 */
export default function PainelMusica({ musica, volume, muda, escolher, setVolume, setMuda, tocandoVideo, pausarVideo }: Props): React.JSX.Element {
  const [lista, setLista] = useState<MusicaDisponivel[]>([])
  const [ouvindo, setOuvindo] = useState<string | null>(null)
  const previa = useRef<HTMLAudioElement | null>(null)
  const urlPrevia = useRef<string | null>(null)

  const atualizar = (): void => { window.api.musicas.listar().then(setLista).catch(() => {}) }
  useEffect(() => {
    atualizar()
    // A pessoa pode pôr músicas na pasta pelo Explorador: a lista se atualiza ao voltar para a Luneta.
    window.addEventListener('focus', atualizar)
    return () => window.removeEventListener('focus', atualizar)
  }, [])

  // Cada pedido de prévia tem um número; parar (ou sair da aba) invalida o que ainda está carregando.
  const pedido = useRef(0)
  function pararPrevia(): void {
    pedido.current++
    previa.current?.pause()
    if (urlPrevia.current) URL.revokeObjectURL(urlPrevia.current)
    urlPrevia.current = null
    setOuvindo(null)
  }
  useEffect(() => pararPrevia, [])
  useEffect(() => { if (tocandoVideo) pararPrevia() }, [tocandoVideo])

  async function ouvir(id: string): Promise<void> {
    const outra = ouvindo !== id
    pararPrevia()
    if (!outra) return
    pausarVideo()
    setOuvindo(id)
    const meu = pedido.current
    const dados = await window.api.musicas.ler(id).catch(() => null)
    if (meu !== pedido.current) return
    if (!dados) { setOuvindo(null); return }
    urlPrevia.current = URL.createObjectURL(new Blob([dados]))
    const a = previa.current ?? (previa.current = new Audio())
    a.src = urlPrevia.current
    a.volume = 0.6
    a.onended = () => setOuvindo(null)
    a.play().catch(() => setOuvindo(null))
  }

  async function adicionar(): Promise<void> {
    const id = await window.api.musicas.adicionar()
    if (!id) return
    atualizar()
    escolher(id)
  }

  const categorias = [...new Set(lista.map((m) => m.categoria))]
  if (!categorias.includes('Suas músicas')) categorias.push('Suas músicas')
  const escolhida = lista.find((m) => m.id === musica)

  const linha = (id: string | null, nome: string): React.JSX.Element => (
    <li key={id ?? 'nenhuma'} className={'musica' + (musica === id ? ' escolhida' : '')}>
      {id ? (
        <button className="botao-icone ouvir" onClick={() => void ouvir(id)} aria-label={ouvindo === id ? `Parar ${nome}` : `Ouvir ${nome}`}
          title={ouvindo === id ? 'Parar' : 'Ouvir antes de escolher'}>
          {ouvindo === id ? <Square size={11} fill="currentColor" /> : <Play size={12} fill="currentColor" />}
        </button>
      ) : <span className="ouvir-vazio" />}
      <button role="radio" aria-checked={musica === id} className="nome-musica" onClick={() => escolher(id)}>
        <span>{nome}</span>
        {musica === id && <Check size={14} />}
      </button>
    </li>
  )

  return (
    <>
      <Grupo titulo="Música de fundo" dica="Toca baixinho atrás da sua voz, do começo ao fim do vídeo (recomeça se acabar antes). Use ▶ para ouvir antes de escolher.">
        <ul className="lista-musicas" role="radiogroup" aria-label="Música de fundo">
          {linha(null, 'Sem música')}
        </ul>
        {categorias.map((c) => (
          <div key={c} className="categoria-musicas">
            <h4>{c}</h4>
            <ul className="lista-musicas" role="radiogroup" aria-label={c}>
              {lista.filter((m) => m.categoria === c).map((m) => linha(m.id, m.nome))}
            </ul>
            {c === 'Suas músicas' && (
              <>
                {!lista.some((m) => m.categoria === c) && (
                  <p className="grupo-dica">Ponha arquivos de música (MP3, M4A, WAV) na pasta de músicas da Luneta para eles aparecerem aqui.</p>
                )}
                <div className="acoes-musicas">
                  <button className="botao-fantasma" onClick={() => void adicionar()}><Plus size={14} /> Adicionar uma música…</button>
                  <button className="botao-fantasma" onClick={() => void window.api.musicas.abrirPasta()} title="Documentos\Luneta\Músicas">
                    <FolderOpen size={14} /> Abrir a pasta
                  </button>
                </div>
              </>
            )}
          </div>
        ))}
      </Grupo>
      {musica && (
        <Grupo titulo="Volume da música" dica={escolhida ? `${escolhida.nome}. O microfone e o som do sistema têm o volume deles embaixo da prévia.` : 'A música escolhida não foi encontrada. Escolha outra.'}>
          <Deslizante rotulo="Volume" valor={muda ? 'Sem som' : `${Math.round(volume * 100)}%`} min={0} max={1} passo={0.01} atual={volume}
            aoMudar={(v) => { setVolume(v); if (muda && v > 0) setMuda(false) }} />
          <Chave rotulo="Silenciar a música" ligado={muda} aoMudar={setMuda} />
        </Grupo>
      )}
    </>
  )
}
