import { existsSync, readFileSync, statSync, writeFileSync } from 'fs'
import { join } from 'path'
import { spawn } from 'child_process'
import { caminhoFfmpeg } from './ffmpeg'

// Fita de miniaturas da linha do tempo. Antes, o editor abria uma segunda cópia do vídeo e pulava
// de ponto em ponto para tirar as fotinhas: cada pulo decodifica desde o último quadro-chave, e
// isso levava 10 s numa gravação de tela e 15 s numa do celular (24/10), disputando a placa de
// vídeo com o play — era o "trava logo depois de gravar" que o usuário via. Agora o ffmpeg tira cada
// miniatura só do quadro-chave mais perto (sem decodificar o resto), por fora da prévia, e a fita
// fica guardada na pasta da gravação (fita.json) para as próximas aberturas.

const ARQUIVO = 'fita.json'

/**
 * Uma miniatura (JPEG em data URL). `rapida`: só o quadro-chave mais perto, sem decodificar o resto;
 * se o vídeo não deixar (raro), tenta de novo decodificando até o ponto exato.
 */
async function miniatura(video: string, segundo: number): Promise<string | null> {
  return (await tirarMiniatura(video, segundo, true)) ?? tirarMiniatura(video, segundo, false)
}

function tirarMiniatura(video: string, segundo: number, rapida: boolean): Promise<string | null> {
  return new Promise((resolve) => {
    const p = spawn(caminhoFfmpeg(), [
      '-hide_banner', '-loglevel', 'error', ...(rapida ? ['-skip_frame', 'nokey', '-noaccurate_seek'] : []), '-ss', segundo.toFixed(2), '-i', video,
      // O JPEG precisa da faixa de cor cheia (a gravação vem na faixa de TV).
      '-frames:v', '1', '-vf', 'scale=192:108:out_range=pc,format=yuvj420p', '-q:v', '6', '-f', 'image2pipe', '-vcodec', 'mjpeg', '-'
    ], { windowsHide: true })
    const partes: Buffer[] = []
    p.stdout.on('data', (d: Buffer) => partes.push(d))
    p.on('error', () => resolve(null))
    p.on('close', (c) => resolve(c === 0 && partes.length ? 'data:image/jpeg;base64,' + Buffer.concat(partes).toString('base64') : null))
  })
}

/** `quantas` miniaturas ao longo de `duracao` s (no meio de cada pedaço), da gravação em `pasta`. */
export async function fitaDaGravacao(pasta: string, quantas: number, duracao: number): Promise<string[]> {
  const video = join(pasta, 'gravacao.mp4')
  if (!existsSync(video) || !(duracao > 0) || !(quantas > 0 && quantas <= 60)) return []
  const { size, mtimeMs } = statSync(video)
  const chave = `${size}|${Math.round(mtimeMs)}|${quantas}|${duracao.toFixed(2)}`
  try {
    const guardada = JSON.parse(readFileSync(join(pasta, ARQUIVO), 'utf8')) as { chave: string; imagens: string[] }
    if (guardada.chave === chave && guardada.imagens.length === quantas) return guardada.imagens
  } catch { /* ainda não tem (ou ficou pela metade): faz de novo */ }
  const imagens: (string | null)[] = new Array(quantas).fill(null)
  // De 4 em 4: cada uma é rápida (só o quadro-chave), e não ocupa o computador inteiro.
  for (let i = 0; i < quantas; i += 4) {
    await Promise.all(Array.from({ length: Math.min(4, quantas - i) }, async (_, k) => {
      imagens[i + k] = await miniatura(video, Math.min(duracao - 0.05, ((i + k + 0.5) / quantas) * duracao))
    }))
  }
  // Um pedaço que não saiu (raro) repete o anterior, para a fita não ter buraco.
  for (let i = 0; i < quantas; i++) imagens[i] ??= imagens[i - 1] ?? imagens.find(Boolean) ?? null
  const prontas = imagens.filter((x): x is string => !!x)
  if (prontas.length === quantas) {
    try { writeFileSync(join(pasta, ARQUIVO), JSON.stringify({ chave, imagens: prontas })) } catch { /* sem guardar: faz de novo na próxima */ }
  }
  return prontas
}
