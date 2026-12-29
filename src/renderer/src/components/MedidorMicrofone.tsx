import { useEffect, useRef, useState } from 'react'

// Medidor ao vivo do microfone escolhido, na tela inicial. Mostra se o som está chegando antes
// de gravar e avisa quando o microfone fica mudo (visto em 18/10: o microfone virtual do
// SteelSeries Sonar entregava silêncio, -68 dB, e a aula saía sem voz).

/**
 * Abaixo disso, por 4 s seguidos, o som está baixo demais para uma aula (fala normal fica entre
 * -35 e -20 dB). Em 18/10 o Sonar ficava em -62 dB de média com picos raros: o aviso também vale
 * para "quase mudo", não só para silêncio total. Calado, a pessoa vê o aviso e é convidada a falar.
 */
const BAIXO_DB = -45

export function MedidorMicrofone({ nome }: { nome: string }): React.JSX.Element {
  const barra = useRef<HTMLSpanElement>(null)
  const [mudo, setMudo] = useState(false)
  const [estourando, setEstourando] = useState(false)
  const [falhou, setFalhou] = useState(false)

  useEffect(() => {
    let cancelado = false, id = 0
    let fluxo: MediaStream | null = null, contexto: AudioContext | null = null
    async function abrir(): Promise<void> {
      const dispositivos = await navigator.mediaDevices.enumerateDevices()
      // O nome do Windows é o mesmo que o navegador vê (às vezes com "Padrão - " na frente).
      const alvo = dispositivos.find((d) => d.kind === 'audioinput' && d.deviceId !== 'default' && d.label.startsWith(nome.slice(0, 30)))
      fluxo = await navigator.mediaDevices.getUserMedia({
        audio: { ...(alvo ? { deviceId: { exact: alvo.deviceId } } : {}), echoCancellation: false, noiseSuppression: false, autoGainControl: false }
      })
      if (cancelado) { fluxo.getTracks().forEach((t) => t.stop()); return }
      contexto = new AudioContext()
      const analisador = contexto.createAnalyser()
      analisador.fftSize = 1024
      contexto.createMediaStreamSource(fluxo).connect(analisador)
      const amostras = new Float32Array(analisador.fftSize)
      let ultimoSom = performance.now(), estavaMudo = false, ultimoEstouro = -1e9, estouros = 0, estavaEstourando = false
      const passo = (agora: number): void => {
        analisador.getFloatTimeDomainData(amostras)
        let soma = 0, pico = 0
        for (const a of amostras) { soma += a * a; pico = Math.max(pico, Math.abs(a)) }
        // Estourando: o som bate no máximo (distorce e não tem conserto depois). Vários trechos em
        // poucos segundos = microfone alto demais ou perto demais (visto em 18/10 no do notebook).
        if (pico > 0.98) { estouros = agora - ultimoEstouro < 3000 ? estouros + 1 : 1; ultimoEstouro = agora }
        const agoraEstourando = estouros >= 4 && agora - ultimoEstouro < 3000
        if (agoraEstourando !== estavaEstourando) { estavaEstourando = agoraEstourando; setEstourando(agoraEstourando) }
        const db = 10 * Math.log10(soma / amostras.length + 1e-12)
        // -60 dB = barra vazia, -10 dB = cheia.
        if (barra.current) barra.current.style.transform = `scaleX(${Math.min(1, Math.max(0, (db + 60) / 50))})`
        if (db > BAIXO_DB) ultimoSom = agora
        const agoraMudo = agora - ultimoSom > 4000
        if (agoraMudo !== estavaMudo) { estavaMudo = agoraMudo; setMudo(agoraMudo) }
        id = requestAnimationFrame(passo)
      }
      id = requestAnimationFrame(passo)
    }
    abrir().catch(() => { if (!cancelado) setFalhou(true) })
    return () => {
      cancelado = true
      cancelAnimationFrame(id)
      fluxo?.getTracks().forEach((t) => t.stop())
      void contexto?.close()
    }
  }, [nome])

  if (falhou) return <span className="medidor-aviso">Não consegui ouvir este microfone. Escolha outro.</span>
  return (
    <span className="medidor-microfone">
      <span className="medidor-trilho" aria-hidden><span ref={barra} className="medidor-nivel" /></span>
      {estourando && <span className="medidor-aviso" role="status">Som estourando: afaste um pouco o microfone ou baixe o volume dele no Windows.</span>}
      {mudo && !estourando && <span className="medidor-aviso" role="status">Som muito baixo ou nenhum som. Fale algo; se a barra quase não mexer, escolha outro microfone.</span>}
    </span>
  )
}
