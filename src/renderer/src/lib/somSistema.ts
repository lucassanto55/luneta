// Som do sistema (o que sai pelas caixas de som), gravado pelo "loopback" do Windows.
// O FFmpeg não tem captura de loopback no Windows; o Chromium tem: o processo principal
// responde ao getDisplayMedia com { audio: 'loopback' } e aqui gravamos só a faixa de áudio.

let gravador: MediaRecorder | null = null
let fluxo: MediaStream | null = null
let pedacos: Blob[] = []
let inicioEpoch = 0

/**
 * Pede o som do sistema ao Windows. Às vezes ele não libera a saída de som na hora ("Could not
 * start audio source", visto pelo usuário em 24/10: fone que acabou de ligar, outro programa usando
 * o som): tenta de novo uma vez e, se falhar, explica em português.
 */
async function abrirLoopback(): Promise<MediaStream> {
  const pedir = (): Promise<MediaStream> => navigator.mediaDevices.getDisplayMedia({
    video: true,
    audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 2 }
  })
  try {
    return await pedir()
  } catch {
    await new Promise((r) => setTimeout(r, 700))
    try {
      return await pedir()
    } catch {
      throw new Error('O Windows não liberou o som do sistema agora. Confira se uma caixa de som ou fone está ligado e tente de novo; se continuar, desligue "Som do sistema" para gravar sem ele.')
    }
  }
}

/** Começa a gravar o som do sistema. Devolve o instante (ms desde 1970) em que começou. */
export async function iniciarSomSistema(): Promise<number> {
  await descartarSomSistema()
  // Sem o processamento de voz do Chromium: o supressor de ruído abafava sons contínuos
  // (música, um bipe) e o áudio vinha em mono. O som do sistema tem que sair fiel ao original.
  fluxo = await abrirLoopback()
  // O pedido precisa ter vídeo, mas só queremos o áudio.
  fluxo.getVideoTracks().forEach((t) => t.stop())
  const audio = fluxo.getAudioTracks()
  if (!audio.length) throw new Error('O Windows não entregou o som do sistema.')
  pedacos = []
  gravador = new MediaRecorder(new MediaStream(audio), { mimeType: 'audio/webm;codecs=opus', audioBitsPerSecond: 192_000 })
  // Cada pedaço de 1 s também vai para o disco na hora (salvamento contínuo): se o PC travar,
  // o som do sistema é recuperado junto com o resto da gravação.
  gravador.ondataavailable = (e) => {
    if (!e.data.size) return
    pedacos.push(e.data)
    void e.data.arrayBuffer().then((b) => window.api.pedacoSomSistema(b)).catch(() => {})
  }
  await new Promise<void>((resolve) => {
    gravador!.onstart = () => {
      inicioEpoch = performance.timeOrigin + performance.now()
      window.api.inicioSomSistema(inicioEpoch)
      resolve()
    }
    gravador!.start(1000)
  })
  return inicioEpoch
}

/** Para a gravação e devolve o áudio (webm/opus) e o instante em que começou. */
export async function pararSomSistema(): Promise<{ dados: ArrayBuffer; inicioEpoch: number } | null> {
  const g = gravador
  if (!g) return null
  await new Promise<void>((resolve) => {
    g.onstop = () => resolve()
    g.stop()
  })
  fluxo?.getTracks().forEach((t) => t.stop())
  gravador = null
  fluxo = null
  const dados = await new Blob(pedacos, { type: 'audio/webm' }).arrayBuffer()
  pedacos = []
  return dados.byteLength ? { dados, inicioEpoch } : null
}

/** Pausa junto com a gravação: o arquivo sai sem os trechos pausados, como o vídeo. */
export function pausarSomSistema(pausar: boolean): void {
  if (!gravador) return
  if (pausar && gravador.state === 'recording') gravador.pause()
  else if (!pausar && gravador.state === 'paused') gravador.resume()
}

export async function descartarSomSistema(): Promise<void> {
  if (gravador && gravador.state !== 'inactive') await pararSomSistema()
  fluxo?.getTracks().forEach((t) => t.stop())
  gravador = null
  fluxo = null
  pedacos = []
}
