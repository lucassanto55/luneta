// Licença da Luneta Pro no app.
//
// A chave é ativada no servidor, que devolve um certificado (token) assinado com Ed25519 e preso
// a este computador. Aqui conferimos a assinatura com a chave pública embutida: funciona sem
// internet até a validade do token (30 dias). Com internet, renovamos de tempos em tempos; se a
// licença foi reembolsada, venceu ou o computador foi desativado, voltamos para a versão grátis.
// A chave digitada fica guardada cifrada pelo Windows (safeStorage), para poder desativar depois.

import { app, safeStorage } from 'electron'
import { execFile } from 'child_process'
import { createHash, createPublicKey, verify } from 'crypto'
import { existsSync, readFileSync, rmSync, writeFileSync } from 'fs'
import { hostname } from 'os'
import { join } from 'path'
import type { EstadoLicenca } from '../shared/tipos'
import { SERVIDOR_LINKS } from './servidor'

// A mesma do servidor (wrangler.toml). Só no desenvolvimento dá para trocar (testes locais).
const CHAVE_PUBLICA_PADRAO = 'MCowBQYDK2VwAyEAidLlysEQ0LWaUyfFm8l8R26qyycCZtWUopuFr68QyNA='
const RENOVAR_DEPOIS_MS = 3 * 24 * 3600 * 1000 // renova quando o token tem mais de 3 dias

interface ConteudoToken {
  v: number
  lid: string
  plano: 'anual' | 'vitalicio'
  email: string
  expiraEm: number | null
  maquina: string
  emitidoEm: number
  validoAte: number
}

interface Guardado {
  token: string
  chaveCifrada: string // base64 do safeStorage
}

const arquivo = (): string => join(app.getPath('userData'), 'licenca.json')

function chavePublica(): ReturnType<typeof createPublicKey> {
  const base64 = (!app.isPackaged && process.env['LUNETA_CHAVE_PUBLICA']) || CHAVE_PUBLICA_PADRAO
  return createPublicKey({ key: Buffer.from(base64, 'base64'), format: 'der', type: 'spki' })
}

let maquinaCache: Promise<string> | null = null

/** Identificador deste computador (hash do MachineGuid do Windows; o GUID em si não sai daqui). */
export function idMaquina(): Promise<string> {
  maquinaCache ??= new Promise((resolve) => {
    execFile('reg', ['query', 'HKLM\\SOFTWARE\\Microsoft\\Cryptography', '/v', 'MachineGuid'], { windowsHide: true }, (_e, saida) => {
      const guid = /MachineGuid\s+REG_SZ\s+([0-9a-f-]+)/i.exec(saida ?? '')?.[1] ?? `${hostname()}:${app.getPath('home')}`
      resolve(createHash('sha256').update('luneta-maquina:' + guid.toLowerCase()).digest('hex'))
    })
  })
  return maquinaCache
}

/** Confere a assinatura e devolve o conteúdo; null se o token for falso, adulterado ou de outro PC. */
function lerToken(token: string, maquina: string): ConteudoToken | null {
  const [dados, assinatura] = token.split('.')
  if (!dados || !assinatura) return null
  try {
    if (!verify(null, Buffer.from(dados), chavePublica(), Buffer.from(assinatura, 'base64url'))) return null
    const t = JSON.parse(Buffer.from(dados, 'base64url').toString('utf8')) as ConteudoToken
    return t.v === 1 && t.maquina === maquina ? t : null
  } catch {
    return null
  }
}

function lerGuardado(): Guardado | null {
  try {
    return existsSync(arquivo()) ? (JSON.parse(readFileSync(arquivo(), 'utf8')) as Guardado) : null
  } catch {
    return null
  }
}

function guardar(token: string, chave: string): void {
  const chaveCifrada = safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(chave).toString('base64') : ''
  writeFileSync(arquivo(), JSON.stringify({ token, chaveCifrada } satisfies Guardado))
}

function chaveGuardada(g: Guardado): string | null {
  try {
    return g.chaveCifrada ? safeStorage.decryptString(Buffer.from(g.chaveCifrada, 'base64')) : null
  } catch {
    return null
  }
}

const GRATIS: EstadoLicenca = { pro: false }

/** Estado atual, só com o que está no disco (sem internet). */
export async function estadoLicenca(): Promise<EstadoLicenca> {
  const g = lerGuardado()
  if (!g) return GRATIS
  const t = lerToken(g.token, await idMaquina())
  if (!t) return GRATIS
  const agora = Date.now()
  if (t.expiraEm !== null && t.expiraEm < agora) return { ...GRATIS, aviso: 'Seu plano anual venceu. Renove para voltar ao Pro.' }
  if (t.validoAte < agora) {
    return { ...GRATIS, aviso: 'Conecte-se à internet para confirmar sua licença (ela fica 30 dias sem internet).' }
  }
  return { pro: true, plano: t.plano, email: t.email, expiraEm: t.expiraEm, validoAte: t.validoAte }
}

/** Token Pro válido agora (para os links permanentes), ou null. */
export async function tokenProAtual(): Promise<string | null> {
  const g = lerGuardado()
  return g && (await estadoLicenca()).pro ? g.token : null
}

async function pedir(rota: string, corpo: unknown): Promise<{ status: number; dados: { token?: string; erro?: string; motivo?: string; computadores?: string[] } }> {
  let r: Response
  try {
    r = await fetch(`${SERVIDOR_LINKS}/api/licencas/${rota}`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corpo), signal: AbortSignal.timeout(15000)
    })
  } catch {
    throw new Error('Não consegui falar com o servidor da Luneta. Confira a internet e tente de novo.')
  }
  return { status: r.status, dados: await r.json().catch(() => ({})) }
}

export async function ativarLicenca(chave: string): Promise<EstadoLicenca> {
  const limpa = chave.trim().toUpperCase()
  if (!/^LUN(-[A-Z2-9]{5}){4}$/.test(limpa)) throw new Error('A chave tem o formato LUN-XXXXX-XXXXX-XXXXX-XXXXX. Confira e tente de novo.')
  const maquina = await idMaquina()
  const { status, dados } = await pedir('ativar', { chave: limpa, maquina, nome: hostname().slice(0, 60) })
  if (status !== 200 || !dados.token) {
    const lista = dados.computadores?.length ? ` (${dados.computadores.join(', ')})` : ''
    throw new Error((dados.erro ?? 'Não foi possível ativar.') + lista)
  }
  if (!lerToken(dados.token, maquina)) throw new Error('O servidor devolveu um certificado inválido.')
  guardar(dados.token, limpa)
  return estadoLicenca()
}

/** Libera a vaga deste computador no servidor e volta para a versão grátis. */
export async function desativarLicenca(): Promise<EstadoLicenca> {
  const g = lerGuardado()
  const chave = g && chaveGuardada(g)
  if (chave) {
    const { status, dados } = await pedir('desativar', { chave, maquina: await idMaquina() })
    if (status !== 200 && status !== 404) throw new Error(dados.erro ?? 'Não foi possível desativar agora.')
  }
  rmSync(arquivo(), { force: true })
  return GRATIS
}

/**
 * Renova o certificado quando ele já tem alguns dias. Sem internet, não faz nada (o token
 * continua valendo até a validade). Licença revogada, vencida ou computador desativado: volta
 * para a versão grátis.
 */
export async function renovarLicenca(): Promise<EstadoLicenca> {
  const g = lerGuardado()
  if (!g) return GRATIS
  const t = lerToken(g.token, await idMaquina())
  if (!t) {
    rmSync(arquivo(), { force: true })
    return GRATIS
  }
  if (Date.now() - t.emitidoEm < RENOVAR_DEPOIS_MS) return estadoLicenca()
  try {
    const { status, dados } = await pedir('renovar', { token: g.token })
    if (status === 200 && dados.token && lerToken(dados.token, t.maquina)) guardar(dados.token, chaveGuardada(g) ?? '')
    else if (status === 401 || status === 403) {
      rmSync(arquivo(), { force: true })
      return { ...GRATIS, aviso: dados.erro }
    }
  } catch {
    // sem internet: segue com o token atual
  }
  return estadoLicenca()
}
