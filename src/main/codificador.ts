// Codificação da exportação pela placa de vídeo. A interface desenha cada quadro final, converte
// para NV12 na GPU e manda os bytes por um MessagePort direto para cá; o ffmpeg codifica com o
// mesmo encoder da gravação (Intel, NVIDIA, AMD ou o do Windows).
//
// Por que assim (medido numa gravação 1080p de 16 s): o encoder em software do Chromium faz
// ~17 quadros/s; ipcRenderer travava a interface ~6 ms por MB; o MessagePort é o caminho que
// a documentação do Electron indica para muitos dados entre a página e o processo principal.

import { spawn } from 'child_process'
import { rmSync } from 'fs'
import type { MessagePortMain } from 'electron'
import { argumentosQualidade, caminhoFfmpeg, escolherEncoder } from './ffmpeg'

/**
 * Atende um codificador pedido pela interface. Mensagens que chegam pela porta:
 * ArrayBuffer = um quadro NV12; 'fim' = terminou; 'cancelar' = desistiu.
 * Respostas: { pronto } ao abrir, 'ok' quando um quadro foi aceito (controle de fluxo),
 * { concluido } ou { erro } no final.
 */
export async function atenderCodificador(porta: MessagePortMain, destino: string, largura: number, altura: number, fps: number): Promise<void> {
  let encoder: string
  try {
    encoder = await escolherEncoder()
  } catch (e) {
    porta.postMessage({ erro: (e as Error).message })
    porta.close()
    return
  }
  const processo = spawn(caminhoFfmpeg(), [
    '-hide_banner', '-loglevel', 'error', '-y',
    '-f', 'rawvideo', '-pix_fmt', 'nv12', '-s', `${largura}x${altura}`, '-r', String(fps), '-i', 'pipe:0',
    // A interface já converteu para BT.709 (faixa de vídeo); só marcamos isso no arquivo.
    '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv',
    '-c:v', encoder, ...argumentosQualidade(encoder), '-g', String(fps * 2),
    '-movflags', '+faststart', destino
  ], { windowsHide: true })
  let log = ''
  processo.stderr.on('data', (d) => (log = (log + d).slice(-4000)))
  processo.stdin.on('error', () => { /* o ffmpeg morreu; o erro vai no final */ })
  const terminou = new Promise<number>((r) => { processo.on('close', (c) => r(c ?? -1)); processo.on('error', () => r(-1)) })
  let encerrado = false

  porta.on('message', ({ data }) => {
    if (encerrado) return
    if (data === 'cancelar') {
      encerrado = true
      processo.kill()
      void terminou.then(() => rmSync(destino, { force: true }))
      porta.close()
      return
    }
    if (data === 'fim') {
      encerrado = true
      processo.stdin.end()
      void terminou.then((c) => {
        if (c !== 0) rmSync(destino, { force: true })
        porta.postMessage(c === 0 ? { concluido: true } : { erro: 'Falha ao codificar o vídeo: ' + log.slice(-400) })
        porta.close()
      })
      return
    }
    if (processo.exitCode !== null) {
      encerrado = true
      porta.postMessage({ erro: 'O codificador parou: ' + log.slice(-400) })
      porta.close()
      return
    }
    // Qualquer coisa que não seja um quadro encerra com erro (nunca derruba o app).
    const bytes = data instanceof ArrayBuffer ? Buffer.from(data)
      : ArrayBuffer.isView(data) ? Buffer.from(data.buffer, data.byteOffset, data.byteLength) : null
    if (!bytes) {
      encerrado = true
      processo.kill()
      void terminou.then(() => rmSync(destino, { force: true }))
      porta.postMessage({ erro: 'Quadro inválido recebido pelo codificador.' })
      porta.close()
      return
    }
    // Responde 'ok' só quando o ffmpeg aceitou o quadro: a interface nunca acumula mais que alguns.
    if (processo.stdin.write(bytes)) porta.postMessage('ok')
    else processo.stdin.once('drain', () => porta.postMessage('ok'))
  })
  porta.start()
  porta.postMessage({ pronto: true })
}
