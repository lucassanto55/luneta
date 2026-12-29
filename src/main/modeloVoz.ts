import { app } from 'electron'
import { createHash } from 'crypto'
import { createReadStream, createWriteStream, existsSync, mkdirSync, renameSync, rmSync, statSync } from 'fs'
import { join } from 'path'
import { SERVIDOR_LINKS } from './servidor'

// O modelo de reconhecimento de voz (Whisper small, 181 MB) não vem no instalador: é baixado
// do servidor da Luneta na primeira vez que alguém gera legendas. O SHA-256 fica fixo aqui, então
// um arquivo corrompido ou trocado no caminho nunca é usado.
export const MODELO = {
  nome: 'ggml-small-q5_1.bin',
  tamanho: 190085487,
  sha256: 'ae85e4a935d7a567bd102fe55afc16bb595bdb618e11b2fc7591bc08120411bb'
}

const pasta = (): string => join(app.getPath('userData'), 'modelos')
export const caminhoModelo = (): string => join(pasta(), MODELO.nome)

let baixando: Promise<string> | null = null
const ouvintes = new Set<(fracao: number) => void>()

/** Devolve o caminho do modelo, baixando antes se ainda não estiver no computador. */
export function garantirModelo(aoProgredir: (fracao: number) => void): Promise<string> {
  if (existsSync(caminhoModelo())) return Promise.resolve(caminhoModelo())
  // Duas legendas pedidas ao mesmo tempo esperam o mesmo download.
  ouvintes.add(aoProgredir)
  baixando ??= baixar().finally(() => {
    baixando = null
    ouvintes.clear()
  })
  return baixando.finally(() => ouvintes.delete(aoProgredir))
}

async function baixar(): Promise<string> {
  mkdirSync(pasta(), { recursive: true })
  const parcial = caminhoModelo() + '.parcial'
  for (let tentativa = 1; ; tentativa++) {
    try {
      await continuarDownload(parcial)
      break
    } catch (e) {
      // A conexão caiu: continua de onde parou (o servidor aceita Range).
      if (tentativa >= 5 || (e as Error).name === 'ErroModelo') throw paraUsuario(e)
      await new Promise((r) => setTimeout(r, 1500 * tentativa))
    }
  }
  if ((await sha256(parcial)) !== MODELO.sha256) {
    rmSync(parcial, { force: true })
    throw erro('O download do reconhecimento de voz veio corrompido. Tente de novo.')
  }
  renameSync(parcial, caminhoModelo())
  return caminhoModelo()
}

async function continuarDownload(parcial: string): Promise<void> {
  let feito = existsSync(parcial) ? statSync(parcial).size : 0
  if (feito > MODELO.tamanho) {
    rmSync(parcial)
    feito = 0
  }
  if (feito === MODELO.tamanho) return
  const r = await fetch(`${SERVIDOR_LINKS}/modelos/${MODELO.nome}`, {
    headers: feito ? { range: `bytes=${feito}-` } : {},
    signal: AbortSignal.timeout(30 * 60 * 1000)
  })
  if (!r.ok || !r.body) throw new Error(`HTTP ${r.status}`)
  // Sem 206, o servidor mandou o arquivo do começo.
  if (feito && r.status !== 206) feito = 0
  const destino = createWriteStream(parcial, { flags: feito ? 'a' : 'w' })
  try {
    const leitor = r.body.getReader()
    for (;;) {
      const { done, value } = await leitor.read()
      if (done) break
      if (!destino.write(value)) await new Promise<void>((ok) => destino.once('drain', () => ok()))
      feito += value.byteLength
      for (const f of ouvintes) f(Math.min(1, feito / MODELO.tamanho))
    }
  } finally {
    await new Promise<void>((ok) => destino.end(() => ok()))
  }
  if (feito !== MODELO.tamanho) throw new Error('download incompleto')
}

function sha256(arquivo: string): Promise<string> {
  return new Promise((ok, falha) => {
    const h = createHash('sha256')
    createReadStream(arquivo).on('data', (d) => h.update(d)).on('error', falha).on('end', () => ok(h.digest('hex')))
  })
}

function erro(msg: string): Error {
  const e = new Error(msg)
  e.name = 'ErroModelo'
  return e
}

function paraUsuario(e: unknown): Error {
  if ((e as Error).name === 'ErroModelo') return e as Error
  return erro('Não consegui baixar o reconhecimento de voz. Confira a internet e tente de novo; o download continua de onde parou.')
}
