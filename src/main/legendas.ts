import { app } from 'electron'
import { spawn } from 'child_process'
import { existsSync, readFileSync, rmSync } from 'fs'
import { join } from 'path'
import { cpus, tmpdir } from 'os'
import type { Idioma, Palavra, ProgressoLegendas, Projeto } from '../shared/tipos'
import { rodarFfmpeg } from './ffmpeg'
import { MODELO, garantirModelo } from './modeloVoz'

/**
 * whisper-cli.exe: em resources/whisper no app instalado, ou ../ferramentas no desenvolvimento.
 * O modelo vem de lá só no desenvolvimento; no app instalado ele é baixado na primeira vez (modeloVoz.ts).
 */
function caminhosWhisper(): { exe: string; modelo: string | null } {
  const bases = [
    process.env['LUNETA_WHISPER'],
    join(process.resourcesPath, 'whisper'),
    join(app.getAppPath(), '..', 'ferramentas', 'whisper')
  ].filter((b): b is string => !!b)
  for (const base of bases) {
    const exe = [join(base, 'whisper-cli.exe'), join(base, 'bin', 'Release', 'whisper-cli.exe')].find(existsSync)
    if (!exe) continue
    const modelo = join(base, MODELO.nome)
    return { exe, modelo: existsSync(modelo) ? modelo : null }
  }
  throw new Error('O reconhecimento de voz não foi instalado junto com a Luneta. Instale de novo pelo site.')
}

interface SaidaWhisper {
  transcription: { offsets: { from: number; to: number }; text: string }[]
}

/**
 * Transcreve o áudio do microfone em português, palavra por palavra, tudo no computador.
 * Os tempos voltam no relógio do vídeo (o áudio começa `inicioMs` depois do vídeo).
 */
export async function gerarLegendas(pasta: string, idioma: Idioma, aoProgredir: (p: ProgressoLegendas) => void): Promise<Palavra[]> {
  const projeto = JSON.parse(readFileSync(join(pasta, 'projeto.json'), 'utf8')) as Projeto
  // A fala vem do microfone; sem microfone, tenta o som do sistema (ex.: narração de um vídeo).
  const fonte = projeto.audio ?? projeto.sistema
  if (!fonte) throw new Error('Esta gravação não tem áudio. Grave com microfone ou som do sistema para gerar legendas.')
  const whisper = caminhosWhisper()
  const modelo = whisper.modelo ?? (await garantirModelo((fracao) => aoProgredir({ etapa: 'modelo', fracao })))

  // O Whisper lê WAV 16 kHz mono.
  const base = join(tmpdir(), `luneta-legendas-${Date.now()}`)
  const wav = base + '.wav'
  const conv = await rodarFfmpeg(['-hide_banner', '-loglevel', 'error', '-y', '-i', join(pasta, fonte.arquivo),
    '-ar', '16000', '-ac', '1', '-c:a', 'pcm_s16le', wav])
  if (conv.codigo !== 0) throw new Error('Não consegui preparar o áudio: ' + conv.saida.slice(-300))

  try {
    await new Promise<void>((resolve, reject) => {
      // -ml 1 -sow: um segmento por palavra, com o tempo de cada uma.
      // -tr: o Whisper traduz a fala (em português) para o inglês; ele só traduz para inglês.
      const p = spawn(whisper.exe, ['-m', modelo, '-f', wav, '-l', 'pt', ...(idioma === 'en' ? ['-tr'] : []),
        '-ml', '1', '-sow', '-oj', '-of', base, '-pp', '-np',
        '-t', String(Math.max(2, Math.min(8, cpus().length - 1)))], { windowsHide: true })
      let log = ''
      const ler = (d: Buffer): void => {
        log = (log + d).slice(-3000)
        const m = [...String(d).matchAll(/progress\s*=\s*(\d+)%/g)].at(-1)
        if (m) aoProgredir({ etapa: 'audio', fracao: Number(m[1]) / 100 })
      }
      p.stdout.on('data', ler)
      p.stderr.on('data', ler)
      p.on('error', reject)
      p.on('close', (c) => (c === 0 ? resolve() : reject(new Error('O Whisper falhou: ' + log.slice(-400)))))
    })
    const saida = JSON.parse(readFileSync(base + '.json', 'utf8')) as SaidaWhisper
    const desloc = fonte.inicioMs / 1000
    return saida.transcription
      .map((s) => ({ inicio: s.offsets.from / 1000 + desloc, fim: s.offsets.to / 1000 + desloc, texto: s.text.trim() }))
      .filter((p) => p.texto && !/^\[.*\]$/.test(p.texto)) // tira vazios e marcas como [Música]
  } finally {
    rmSync(wav, { force: true })
    rmSync(base + '.json', { force: true })
  }
}
