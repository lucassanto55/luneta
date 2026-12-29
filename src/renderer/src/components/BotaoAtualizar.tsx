import { useEffect, useState } from 'react'
import { RefreshCw } from './Icones'

/**
 * Aparece na tela inicial quando uma versão nova já foi baixada em segundo plano.
 * Fica só na tela inicial para nunca interromper uma edição; quem não clicar recebe a
 * versão nova ao fechar o app.
 */
export default function BotaoAtualizar(): React.JSX.Element | null {
  const [versao, setVersao] = useState<string | null>(null)
  const [reiniciando, setReiniciando] = useState(false)
  useEffect(() => {
    let vivo = true
    window.api.atualizacao.pronta().then((v) => vivo && setVersao(v)).catch(() => {})
    const parar = window.api.atualizacao.aoFicarPronta(setVersao)
    return () => { vivo = false; parar() }
  }, [])
  if (!versao) return null
  return (
    <button
      className="botao-atualizar"
      disabled={reiniciando}
      title={`A versão ${versao} já foi baixada. A Luneta fecha e abre de novo em alguns segundos.`}
      onClick={async () => {
        setReiniciando(true)
        if (!(await window.api.atualizacao.instalar())) setReiniciando(false)
      }}
    >
      <RefreshCw size={13} className={reiniciando ? 'girando' : undefined} />
      {reiniciando ? 'Atualizando…' : 'Atualizar'}
    </button>
  )
}
