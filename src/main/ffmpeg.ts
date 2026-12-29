import { app } from 'electron'
import { spawn } from 'child_process'
import { existsSync, renameSync, rmSync, statSync } from 'fs'
import { join } from 'path'
import type { ModoVoz, Pedaco } from '../shared/tipos'

/** Caminho do ffmpeg.exe: empacotado em resources/ no app instalado, ou ../ferramentas no desenvolvimento. */
export function caminhoFfmpeg(): string {
  const candidatos = [
    process.env['DEMOSHINE_FFMPEG'],
    join(process.resourcesPath, 'ffmpeg', 'ffmpeg.exe'),
    join(app.getAppPath(), '..', 'ferramentas', 'ffmpeg-master-latest-win64-lgpl', 'bin', 'ffmpeg.exe')
  ]
  const achado = candidatos.find((c) => c && existsSync(c))
  if (!achado) throw new Error('ffmpeg.exe não encontrado. Defina DEMOSHINE_FFMPEG ou coloque em resources/ffmpeg.')
  return achado
}

export function rodarFfmpeg(args: string[]): Promise<{ codigo: number; saida: string }> {
  return new Promise((resolve) => {
    const p = spawn(caminhoFfmpeg(), args, { windowsHide: true })
    let saida = ''
    p.stderr.on('data', (d) => (saida += d))
    p.on('close', (codigo) => resolve({ codigo: codigo ?? -1, saida }))
    p.on('error', (e) => resolve({ codigo: -1, saida: String(e) }))
  })
}

export interface TrilhaAudio {
  arquivo: string
  inicioSeg: number // em que ponto do vídeo esse áudio começa
  volume: number
}

/**
 * Junta o áudio (microfone e/ou som do sistema) ao vídeo exportado, que sai sem som.
 * `pedacos` são os trechos da gravação que entraram no vídeo, na ordem e com a velocidade de
 * cada um: o áudio é recortado igual e os trechos acelerados ficam mais rápidos sem afinar a
 * voz (atempo mantém o tom).
 * `musica` (música de fundo) segue o relógio do vídeo final, não o da gravação: como no Screen
 * Studio, começa no 0 do vídeo, recomeça do início quando acaba e tem volume fixo do começo ao fim.
 */
export async function juntarAudio(
  videoSemAudio: string, trilhas: TrilhaAudio[], pedacos: Pedaco[], destino: string, musica: { arquivo: string; volume: number } | null = null
): Promise<void> {
  const fim = pedacos.at(-1)?.fim ?? 0
  const entradas: string[] = []
  const cadeias: string[] = []
  const s = (n: number): string => n.toFixed(3)
  trilhas.forEach((t, i) => {
    entradas.push('-i', t.arquivo)
    // Primeiro, o áudio no relógio da gravação (0 = 1º quadro do vídeo), completado com
    // silêncio até o fim, para todo pedaço ter som (mesmo além do fim do arquivo).
    const alinhar = t.inicioSeg > 0
      ? `adelay=${Math.round(t.inicioSeg * 1000)}:all=1`
      : `atrim=start=${s(-t.inicioSeg)},asetpts=PTS-STARTPTS`
    const base = `[${i + 1}:a]aresample=48000,${alinhar},apad=whole_dur=${s(fim)},volume=${t.volume.toFixed(2)}`
    if (pedacos.length === 1 && pedacos[0].velocidade === 1) {
      cadeias.push(`${base},atrim=${s(pedacos[0].inicio)}:${s(pedacos[0].fim)},asetpts=PTS-STARTPTS[a${i}]`)
      return
    }
    // Vários pedaços: uma cópia do áudio para cada um, recortada (e acelerada), depois emendadas.
    cadeias.push(`${base},asplit=${pedacos.length}${pedacos.map((_, j) => `[c${i}_${j}]`).join('')}`)
    pedacos.forEach((p, j) => {
      const tempo = p.velocidade !== 1 ? `,atempo=${p.velocidade}` : ''
      cadeias.push(`[c${i}_${j}]atrim=${s(p.inicio)}:${s(p.fim)},asetpts=PTS-STARTPTS${tempo}[p${i}_${j}]`)
    })
    cadeias.push(`${pedacos.map((_, j) => `[p${i}_${j}]`).join('')}concat=n=${pedacos.length}:v=0:a=1[a${i}]`)
  })
  const fontes = trilhas.map((_, i) => `[a${i}]`)
  if (musica) {
    const duracao = pedacos.reduce((soma, p) => soma + (p.fim - p.inicio) / p.velocidade, 0)
    entradas.push('-stream_loop', '-1', '-i', musica.arquivo)
    cadeias.push(`[${trilhas.length + 1}:a]aresample=48000,volume=${musica.volume.toFixed(3)},atrim=0:${s(duracao)},asetpts=PTS-STARTPTS[m]`)
    fontes.push('[m]')
  }
  // Mais de uma fonte (microfone + sistema + música): mistura sem abaixar o volume de cada uma.
  const mistura = fontes.length > 1 ? `;${fontes.join('')}amix=inputs=${fontes.length}:normalize=0:duration=longest[a]` : ''
  const saidaAudio = fontes.length > 1 ? '[a]' : fontes[0]
  const { codigo, saida } = await rodarFfmpeg([
    '-hide_banner', '-loglevel', 'error', '-y',
    '-i', videoSemAudio, ...entradas,
    '-filter_complex', cadeias.join(';') + mistura,
    '-map', '0:v', '-map', saidaAudio, '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k',
    '-movflags', '+faststart', destino
  ])
  if (codigo !== 0) throw new Error('Falha ao juntar o áudio: ' + saida.slice(-500))
}

/**
 * Converte o MP4 exportado (já no tamanho e na taxa de quadros do GIF) em GIF. Uma paleta
 * de 256 cores é calculada para este vídeo e só a parte que muda de um quadro para o outro é
 * regravada (diff_mode): GIFs bem menores, sem perder a nitidez do texto.
 */
export async function converterGif(mp4: string, destino: string): Promise<void> {
  const { codigo, saida } = await rodarFfmpeg([
    '-hide_banner', '-loglevel', 'error', '-y', '-i', mp4,
    '-filter_complex', '[0:v]split[a][b];[a]palettegen=max_colors=256:stats_mode=full[p];[b][p]paletteuse=dither=sierra2_4a:diff_mode=rectangle',
    '-loop', '0', destino
  ])
  if (codigo !== 0) throw new Error('Falha ao criar o GIF: ' + saida.slice(-500))
}

async function listarDispositivos(tipo: 'audio' | 'video'): Promise<string[]> {
  const { saida } = await rodarFfmpeg(['-hide_banner', '-list_devices', 'true', '-f', 'dshow', '-i', 'dummy'])
  return [...saida.matchAll(new RegExp(`"([^"]+)" \\(${tipo}\\)`, 'g'))].map((m) => m[1])
}

/** Nomes dos microfones (dispositivos de áudio DirectShow). */
export const listarMicrofones = (): Promise<string[]> => listarDispositivos('audio')

/** Nomes das webcams (dispositivos de vídeo DirectShow). */
export const listarCameras = (): Promise<string[]> => listarDispositivos('video')

// Ordem de preferência: placa NVIDIA, Intel, AMD e, por último, o encoder do próprio Windows.
// Drivers desatualizados fazem o NVENC falhar (visto na máquina de teste), por isso o teste real.
const ENCODERS = ['h264_nvenc', 'h264_qsv', 'h264_amf', 'h264_mf']
let encoderEscolhido: Promise<string> | null = null

export function escolherEncoder(): Promise<string> {
  encoderEscolhido ??= (async () => {
    for (const enc of ENCODERS) {
      const { codigo } = await rodarFfmpeg([
        '-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=s=640x360:r=30:d=0.2',
        '-pix_fmt', 'nv12', '-c:v', enc, '-f', 'null', '-'
      ])
      if (codigo === 0) return enc
    }
    throw new Error('Nenhum encoder de vídeo H.264 funcionou nesta máquina.')
  })()
  return encoderEscolhido
}

export function argumentosQualidade(encoder: string): string[] {
  switch (encoder) {
    case 'h264_nvenc': return ['-preset', 'p5', '-rc', 'vbr', '-cq', '19', '-b:v', '0']
    case 'h264_qsv': return ['-global_quality', '20']
    case 'h264_amf': return ['-quality', 'quality', '-rc', 'cqp', '-qp_i', '19', '-qp_p', '21']
    default: return ['-b:v', '16M']
  }
}

/**
 * Filtros da voz (medidos em 18/10 com fala e ruído rosa de teste; diferença entre fala e
 * silêncio: original 12,6 dB, sem ruído 26,8 dB, aula 55 dB). "Aula" também deixa o volume por
 * igual (compressor e loudnorm a -16 LUFS, o padrão de vídeos na internet).
 */
const FILTROS_VOZ: Record<Exclude<ModoVoz, 'original'>, string> = {
  limpa: 'highpass=f=70,afftdn=nr=18:nf=-30:tn=1,lowpass=f=14000',
  aula: 'highpass=f=80,afftdn=nr=24:nf=-30:tn=1,agate=threshold=0.015:ratio=6:attack=8:release=300:range=0.05,' +
    'acompressor=threshold=-20dB:ratio=3:attack=10:release=200:makeup=2,loudnorm=I=-16:TP=-1.5:LRA=11,aresample=48000'
}

/**
 * Arquivo da voz no modo pedido, ao lado do original (audio-limpa.m4a, audio-aula.m4a). Feito uma
 * vez e reaproveitado; o tempo não muda (mesmo começo e duração do original).
 */
export async function vozNoModo(original: string, modo: ModoVoz): Promise<string> {
  if (modo === 'original' || !existsSync(original)) return original
  const destino = original.replace(/\.m4a$/, `-${modo}.m4a`)
  if (existsSync(destino) && statSync(destino).mtimeMs >= statSync(original).mtimeMs) return destino
  const temporario = destino.replace(/\.m4a$/, '.preparando.m4a')
  const { codigo, saida } = await rodarFfmpeg(['-hide_banner', '-loglevel', 'error', '-y', '-i', original, '-af', FILTROS_VOZ[modo], '-c:a', 'aac', '-b:a', '160k', temporario])
  if (codigo !== 0 || !existsSync(temporario)) {
    rmSync(temporario, { force: true })
    throw new Error('Não consegui preparar a voz: ' + saida.trim().slice(0, 200))
  }
  rmSync(destino, { force: true })
  renameSync(temporario, destino)
  return destino
}
