import { useRef, useState } from 'react'
import { ImagePlus, Sparkles, Trash2 } from './Icones'
import { CANTOS, prepararLogo, type MarcaPropria } from '../lib/marcaPropria'
import { Chave, Deslizante, Grupo } from './Inspetor'

interface Props {
  pro: boolean
  marca: MarcaPropria
  setMarca: (m: MarcaPropria) => void
  abrirPro: () => void
}

/** "Sua marca no vídeo": logo ou nome num canto da gravação (Luneta Pro), para todos os vídeos. */
export default function PainelMarca({ pro, marca, setMarca, abrirPro }: Props): React.JSX.Element {
  const arquivo = useRef<HTMLInputElement>(null)
  const [erro, setErro] = useState<string | null>(null)
  const mudar = (campo: Partial<MarcaPropria>): void => setMarca({ ...marca, ...campo })

  if (!pro) {
    return (
      <Grupo titulo="Sua marca" dica="Troque o selo “Feito com Luneta” pelo seu logo ou pelo seu nome, em todos os vídeos.">
        <button className="botao-fantasma largo" onClick={abrirPro}><Sparkles size={14} /> Disponível na Luneta Pro</button>
      </Grupo>
    )
  }

  async function escolher(f: File | undefined): Promise<void> {
    if (!f) return
    setErro(null)
    try { mudar({ logo: await prepararLogo(f), ativo: true }) } catch (e) { setErro((e as Error).message) }
  }

  return (
    <Grupo titulo="Sua marca" dica="Seu logo ou seu nome num canto do vídeo. Vale para todos os vídeos.">
      <Chave rotulo="Mostrar no vídeo" ligado={marca.ativo} aoMudar={(v) => mudar({ ativo: v })} />
      <div className="marca-logo">
        {marca.logo ? (
          <>
            <img src={marca.logo} alt="Seu logo" />
            <button className="botao-fantasma pequeno" onClick={() => arquivo.current?.click()}>Trocar</button>
            <button className="botao-icone" onClick={() => mudar({ logo: null })} aria-label="Tirar o logo" title="Tirar o logo"><Trash2 size={14} /></button>
          </>
        ) : (
          <button className="botao-fantasma largo" onClick={() => arquivo.current?.click()}><ImagePlus size={14} /> Escolher logo</button>
        )}
        <input ref={arquivo} type="file" accept="image/png,image/jpeg,image/svg+xml,image/webp" hidden
          onChange={(e) => { void escolher(e.target.files?.[0]); e.target.value = '' }} />
      </div>
      {erro && <p className="erro-marca" role="alert">{erro}</p>}
      <label className="campo-marca">
        <span>Texto (opcional)</span>
        <input type="text" maxLength={60} value={marca.texto} placeholder="Ex.: Prof.ª Helena · Matemática"
          onChange={(e) => mudar({ texto: e.target.value, ativo: true })} />
      </label>
      <div className="segmentado cantos-marca" role="radiogroup" aria-label="Canto">
        {CANTOS.map((c) => (
          <button key={c.id} role="radio" aria-checked={marca.canto === c.id} className={marca.canto === c.id ? 'ativo' : ''}
            onClick={() => mudar({ canto: c.id })} title={c.nome} aria-label={c.nome}>
            <span className={'canto-icone ' + c.id} aria-hidden />
          </button>
        ))}
      </div>
      <Deslizante rotulo="Tamanho" valor={`${Math.round(marca.escala * 100)}%`} min={0.5} max={2} passo={0.05} atual={marca.escala} aoMudar={(v) => mudar({ escala: v })} />
      <Deslizante rotulo="Opacidade" valor={`${Math.round(marca.opacidade * 100)}%`} min={0.3} max={1} passo={0.05} atual={marca.opacidade} aoMudar={(v) => mudar({ opacidade: v })} />
    </Grupo>
  )
}
