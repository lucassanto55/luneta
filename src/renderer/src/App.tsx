import { useCallback, useEffect, useState } from 'react'
import Inicio from './components/Inicio'
import { guardarNaCategoriaAtual } from './lib/organizacao'
import Editor from './components/Editor'
import PainelLicenca from './components/PainelLicenca'
import { useLicenca } from './lib/licenca'
import { pararSomSistema, pausarSomSistema } from './lib/somSistema'
import { mostrarJanelaPronta } from './lib/janelaPronta'

function App(): React.JSX.Element {
  const [pastaAberta, setPastaAberta] = useState<string | null>(null)
  // Gravação que acabou de terminar: o editor abre com a janela "Gravação pronta" por cima.
  const [recemGravado, setRecemGravado] = useState<{ pasta: string } | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)
  const licenca = useLicenca()
  const [janelaPro, setJanelaPro] = useState(false)
  const abrirPro = useCallback((): void => setJanelaPro(true), [])
  const fecharPro = useCallback((): void => setJanelaPro(false), [])

  useEffect(() => {
    const a = window.api.aoConcluirGravacao((pasta) => {
      setPastaAberta(pasta)
      setRecemGravado(mostrarJanelaPronta() ? { pasta } : null)
      guardarNaCategoriaAtual(pasta).catch(() => { /* fica sem categoria */ })
    })
    const b = window.api.aoErroGravacao((msg) => setErro(msg))
    // O som do sistema é gravado aqui na interface; o processo principal o pede ao parar.
    const c = window.api.aoPedirSomSistema(pararSomSistema)
    const d = window.api.aoAvisoGravacao((msg) => setAviso(msg))
    const e = window.api.aoPausarSomSistema(pausarSomSistema)
    // Gravação interrompida (PC travou, faltou luz, o app fechou): a Luneta recupera ao abrir. Pode
    // levar meio minuto; enquanto isso, avisa (antes a lista ficava vazia, parecendo que tudo sumiu).
    window.api.recuperandoGravacao().then((sim) => {
      if (sim) setAviso('A última gravação foi interrompida. A Luneta está recuperando ela agora; ela aparece na lista em instantes.')
    }).catch(() => {})
    window.api.gravacoesRecuperadas().then((lista) => {
      if (!lista.length) { setAviso((a) => (a?.startsWith('A última gravação foi interrompida. A Luneta está recuperando') ? null : a)); return }
      const min = (s: number): string => (s >= 60 ? `${Math.floor(s / 60)} min ${Math.round(s % 60)} s` : `${Math.round(s)} s`)
      setAviso(lista.length === 1
        ? `A última gravação foi interrompida, mas a Luneta recuperou ${min(lista[0].duracaoSeg)}. Ela já está na lista.`
        : `${lista.length} gravações interrompidas foram recuperadas. Elas já estão na lista.`)
    }).catch(() => {})
    return () => { a(); b(); c(); d(); e() }
  }, [])

  return (
    <>
      {erro && (
        <div className="aviso-erro" role="alert">
          <span>{erro}</span>
          <button onClick={() => setErro(null)} aria-label="Fechar aviso">×</button>
        </div>
      )}
      {aviso && !erro && (
        <div className="aviso-erro aviso-info" role="status">
          <span>{aviso}</span>
          <button onClick={() => setAviso(null)} aria-label="Fechar aviso">×</button>
        </div>
      )}
      {pastaAberta ? (
        <Editor pasta={pastaAberta} aoVoltar={() => { setPastaAberta(null); setRecemGravado(null) }} licenca={licenca} abrirPro={abrirPro} recemGravado={recemGravado} />
      ) : (
        <Inicio aoAbrir={(p) => { setRecemGravado(null); setPastaAberta(p) }} aoErro={setErro} licenca={licenca} abrirPro={abrirPro} />
      )}
      {janelaPro && <PainelLicenca estado={licenca} fechar={fecharPro} />}
    </>
  )
}

export default App
