import {
  ALL_FORMATS,
  BufferSource,
  BufferTarget,
  Conversion,
  Input,
  Mp4OutputFormat,
  Output,
  QUALITY_HIGH,
  QUALITY_VERY_HIGH,
  VideoSample,
  VideoSampleSink
} from 'mediabunny'
import type { Pedaco } from '../../../shared/tipos'
import { pedacoEm, tempoGravacao, tempoSaida } from './cortes'
import { desenharQuadro, type Ajustes, type Sobreposicoes, type Trilhas } from './compositor'
import { LeitorCamera } from './camera'
import { cameraAparece } from './layouts'
import { ConversorNv12, LEITURAS_SIMULTANEAS } from './nv12'

export interface OpcoesExportacao {
  pasta: string
  /** MP4 final (60 fps) ou base de um GIF (poucos quadros, vira GIF depois). */
  qual: 'mp4' | 'gif'
  video: ArrayBuffer
  W: number
  H: number
  trilhas: Trilhas
  ajustes: Ajustes
  largura: number
  altura: number
  /** O que entra no vídeo final: trechos mantidos e a velocidade de cada um. */
  pedacos: Pedaco[]
  /** Quadros por segundo do arquivo final (60 no MP4; menos no GIF). */
  fps: number
  extras: Sobreposicoes
  /** Webcam (arquivo separado) e em que ponto do vídeo ela começa. */
  /** Arquivo da câmera e, para cada instante do vídeo, o ponto correspondente nele (null: sem câmera ali). */
  camera: { dados: ArrayBuffer; tempo: (t: number) => number | null } | null
  aoProgredir: (p: number) => void
  sinal: AbortSignal
}

/**
 * Gera o vídeo final. Primeiro tenta codificar pela placa de vídeo (ffmpeg); se não houver
 * encoder, usa o do Chromium (mais lento). Devolve o MP4 no segundo caso, ou null quando o
 * ffmpeg já gravou o arquivo na pasta do projeto.
 */
export async function exportarVideo(o: OpcoesExportacao): Promise<ArrayBuffer | null> {
  if (!o.pedacos.length) throw new Error('Não sobrou nada do vídeo depois dos cortes.')
  const leitorCamera = o.camera && cameraAparece(o.ajustes.camera, o.ajustes.layouts) ? await LeitorCamera.abrir(o.camera.dados) : null
  try {
    const tela = new OffscreenCanvas(o.largura, o.altura)
    const ctx = tela.getContext('2d', { alpha: false })!
    const quadros = montador(o, leitorCamera, ctx)
    // Placa de vídeo (ffmpeg) quando der; senão, o encoder do Chromium.
    const nv12 = ConversorNv12.criar(o.largura, o.altura)
    const canal = nv12 ? await CanalCodificador.abrir(o).catch(() => null) : null
    return nv12 && canal ? await pelaPlaca(o, quadros, tela, nv12, canal) : await pelaBiblioteca(o, quadros, tela)
  } finally {
    await leitorCamera?.fechar()
  }
}

/**
 * Escolhe e desenha os quadros do arquivo final. Cada quadro da gravação cai num ponto do vídeo
 * final (descontando cortes e acelerações) e preenche os quadros finais que faltam até ali.
 * Assim: fps cravado mesmo se a captura perdeu quadros; num trecho 4× só 1 a cada 4 quadros
 * é desenhado; e o GIF só desenha os quadros que usa.
 */
interface Montador {
  passo: number
  pendentes(t: number): number[]
  desenhar(n: number, imagem: VideoFrame): Promise<void>
}

function montador(o: OpcoesExportacao, leitorCamera: LeitorCamera | null, ctx: OffscreenCanvasRenderingContext2D): Montador {
  const passo = 1 / o.fps
  let proximo = 0
  return {
    passo,
    /** Números dos quadros finais que a imagem da gravação do instante `t` deve preencher. */
    pendentes(t: number): number[] {
      if (!pedacoEm(o.pedacos, t)) return [] // trecho removido: nenhum quadro dele entra
      const ate = tempoSaida(t, o.pedacos) + passo / 2
      const lista: number[] = []
      // Limite de segurança: um buraco enorme na captura não vira milhares de quadros de uma vez.
      while (proximo * passo <= ate && lista.length < o.fps * 2) lista.push(proximo++)
      return lista
    },
    async desenhar(n: number, imagem: VideoFrame): Promise<void> {
      const t = tempoGravacao(n * passo, o.pedacos)
      const velocidade = pedacoEm(o.pedacos, t)?.velocidade ?? 1
      const tc = o.camera ? o.camera.tempo(t) : null
      const fonteCamera = leitorCamera && tc !== null ? await leitorCamera.em(tc) : null
      const extras: Sobreposicoes = {
        ...o.extras,
        obturador: passo * velocidade,
        // Sem câmera no vídeo: ausente (os layouts não valem); câmera sem imagem neste instante: null.
        camera: !leitorCamera ? undefined : fonteCamera ? { fonte: fonteCamera, w: leitorCamera.largura, h: leitorCamera.altura } : null
      }
      desenharQuadro(ctx, imagem, o.W, o.H, t, o.trilhas, o.ajustes, o.largura, o.altura, extras)
    }
  }
}

/**
 * Canal até o ffmpeg do processo principal (MessagePort). Os quadros vão direto, sem
 * passar pelo ipcRenderer, e o processo principal responde 'ok' a cada quadro aceito: nunca há mais
 * que alguns quadros a caminho, então a memória não cresce mesmo em vídeos longos.
 */
class CanalCodificador {
  private emVoo = 0
  private acordar: (() => void)[] = []
  private falha: Error | null = null
  private aoResponder: { ok: () => void; erro: (e: Error) => void } | null = null

  private constructor(private porta: MessagePort) {
    porta.onmessage = (e): void => this.receber(e.data)
  }

  static abrir(o: OpcoesExportacao): Promise<CanalCodificador> {
    const { port1, port2 } = new MessageChannel()
    const canal = new CanalCodificador(port1)
    const pronto = canal.resposta(10_000)
    window.postMessage({ luneta: 'codificador:abrir', pasta: o.pasta, qual: o.qual, largura: o.largura, altura: o.altura, fps: o.fps }, '*', [port2])
    return pronto.then(() => canal)
  }

  private resposta(limiteMs?: number): Promise<void> {
    return new Promise((ok, erro) => {
      const relogio = limiteMs ? setTimeout(() => erro(new Error('O codificador não respondeu.')), limiteMs) : 0
      this.aoResponder = { ok: () => { clearTimeout(relogio); ok() }, erro: (e) => { clearTimeout(relogio); erro(e) } }
    })
  }

  private receber(d: unknown): void {
    if (d === 'ok') {
      this.emVoo--
      this.acordar.shift()?.()
      return
    }
    const msg = d as { pronto?: boolean; concluido?: boolean; erro?: string }
    if (msg.erro) {
      this.falha = new Error(msg.erro)
      this.aoResponder?.erro(this.falha)
      this.acordar.splice(0).forEach((f) => f())
    } else if (msg.pronto || msg.concluido) this.aoResponder?.ok()
  }

  /** Envia o quadro e espera se já houver 4 a caminho. */
  async enviar(dados: ArrayBuffer): Promise<void> {
    if (this.falha) throw this.falha
    // Sem lista de transferência: o MessagePortMain do Electron não aceita ArrayBuffer
    // transferido (chega null). A cópia trava a página só ~5 ms por quadro 1080p (medido).
    this.porta.postMessage(dados)
    this.emVoo++
    while (this.emVoo >= 4) {
      await new Promise<void>((r) => this.acordar.push(r))
      if (this.falha) throw this.falha
    }
  }

  fechar(): Promise<void> {
    const fim = this.resposta()
    this.porta.postMessage('fim')
    return fim.finally(() => this.porta.close())
  }

  cancelar(): void {
    this.porta.postMessage('cancelar')
    this.porta.close()
  }
}

async function pelaPlaca(o: OpcoesExportacao, quadros: Montador, tela: OffscreenCanvas, nv12: ConversorNv12, canal: CanalCodificador): Promise<null> {
  const inicio = o.pedacos[0].inicio, fim = o.pedacos.at(-1)!.fim
  const input = new Input({ source: new BufferSource(o.video), formats: ALL_FORMATS })
  // Quadros sendo lidos da GPU / enviados. Saem sempre na ordem (cada envio espera o anterior).
  const emVoo: Promise<void>[] = []
  let cadeia: Promise<void> = Promise.resolve()
  try {
    const trilha = await input.getPrimaryVideoTrack()
    if (!trilha) throw new Error('A gravação não tem vídeo.')
    for await (const amostra of new VideoSampleSink(trilha).samples(inicio, fim)) {
      try {
        if (o.sinal.aborted) break
        const numeros = quadros.pendentes(amostra.timestamp)
        if (!numeros.length) continue
        const imagem = amostra.toVideoFrame()
        try {
          for (const n of numeros) {
            // O buffer de leitura da GPU só é reaproveitado depois que o quadro dele saiu.
            if (emVoo.length >= LEITURAS_SIMULTANEAS) await emVoo.shift()
            await quadros.desenhar(n, imagem)
            const lido = nv12.converter(tela)
            cadeia = Promise.all([lido, cadeia]).then(([dados]) => canal.enviar(dados))
            emVoo.push(cadeia)
          }
        } finally {
          imagem.close()
        }
        o.aoProgredir(Math.min(1, (amostra.timestamp - inicio) / (fim - inicio)))
      } finally {
        amostra.close()
      }
    }
    await Promise.all(emVoo)
  } catch (e) {
    for (const p of emVoo) p.catch(() => {}) // já vamos lançar o primeiro erro
    canal.cancelar()
    throw e
  } finally {
    input.dispose()
  }
  if (o.sinal.aborted) {
    canal.cancelar()
    throw new DOMException('Exportação cancelada', 'AbortError')
  }
  await canal.fechar()
  return null
}

/** Caminho reserva: codifica com o encoder do Chromium (em software nesta máquina de teste). */
async function pelaBiblioteca(o: OpcoesExportacao, quadros: Montador, tela: OffscreenCanvas): Promise<ArrayBuffer> {
  const inicio = o.pedacos[0].inicio, fim = o.pedacos.at(-1)!.fim
  const input = new Input({ source: new BufferSource(o.video), formats: ALL_FORMATS })
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() })
  const conversao = await Conversion.init({
    input,
    output,
    trim: { start: inicio, end: fim },
    video: {
      codec: 'avc',
      bitrate: o.qual === 'gif' ? QUALITY_VERY_HIGH : QUALITY_HIGH,
      forceTranscode: true,
      hardwareAcceleration: 'no-preference',
      processedWidth: o.largura,
      processedHeight: o.altura,
      process: async (amostra) => {
        // Com corte, o mediabunny entrega o tempo já contado a partir do início do corte.
        const numeros = quadros.pendentes(amostra.timestamp + inicio)
        if (!numeros.length) return null
        const imagem = amostra.toVideoFrame()
        const saida: VideoSample[] = []
        try {
          for (const n of numeros) {
            await quadros.desenhar(n, imagem)
            saida.push(new VideoSample(tela, { timestamp: n * quadros.passo, duration: quadros.passo }))
          }
        } finally {
          imagem.close()
        }
        return saida
      }
    }
  })
  if (!conversao.isValid) {
    throw new Error('Não foi possível exportar: ' + conversao.discardedTracks.map((d) => d.reason).join(', '))
  }
  conversao.onProgress = (p) => o.aoProgredir(p)
  const cancelar = (): void => void conversao.cancel()
  o.sinal.addEventListener('abort', cancelar)
  try {
    await conversao.execute()
  } finally {
    o.sinal.removeEventListener('abort', cancelar)
  }
  return (output.target as BufferTarget).buffer!
}
