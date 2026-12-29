// Link para compartilhar: envia o Luneta.mp4 exportado ao servidor de links (ver /servidor)
// e guarda o resultado em link.json, na pasta do projeto (inclusive o token que permite apagar).

import { existsSync, readFileSync, rmSync, statSync, writeFileSync } from 'fs'
import { open } from 'fs/promises'
import { join } from 'path'
import type { EstadoLink, LinkCompartilhado } from '../shared/tipos'
import { rodarFfmpeg } from './ffmpeg'
import { tokenProAtual } from './licenca'
import { SERVIDOR_LINKS } from './servidor'

export { SERVIDOR_LINKS }

const arquivoLink = (dir: string): string => join(dir, 'link.json')

export function lerLink(dir: string): EstadoLink {
  const temVideo = existsSync(join(dir, 'Luneta.mp4'))
  if (!existsSync(arquivoLink(dir))) return { link: null, desatualizado: false, temVideo }
  const link = JSON.parse(readFileSync(arquivoLink(dir), 'utf8')) as LinkCompartilhado
  // Link grátis que já expirou no servidor: esquece aqui também (dá para criar outro).
  if (link.expiraEm && link.expiraEm < Date.now()) {
    rmSync(arquivoLink(dir), { force: true })
    return { link: null, desatualizado: false, temVideo }
  }
  const video = join(dir, 'Luneta.mp4')
  const s = existsSync(video) ? statSync(video) : null
  return { link, desatualizado: !s || s.size !== link.tamanho || Math.round(s.mtimeMs) !== link.modificadoMs, temVideo }
}

async function pedir(caminho: string, init: RequestInit, sinal: AbortSignal): Promise<Response> {
  let r: Response
  try {
    r = await fetch(SERVIDOR_LINKS + caminho, { ...init, signal: sinal })
  } catch (e) {
    if (sinal.aborted) throw e
    throw new Error('Não consegui falar com o servidor de links. Confira a internet (ou o servidor ainda não está no ar).')
  }
  if (!r.ok) {
    const corpo = (await r.json().catch(() => null)) as { erro?: string } | null
    throw new Error(corpo?.erro ?? `O servidor de links respondeu ${r.status}.`)
  }
  return r
}

export async function criarLink(
  dir: string,
  meta: { titulo: string; duracao: number; largura: number; altura: number },
  aoProgredir: (p: number) => void,
  sinal: AbortSignal
): Promise<EstadoLink> {
  const video = join(dir, 'Luneta.mp4')
  if (!existsSync(video)) throw new Error('Exporte o vídeo antes de criar o link.')
  const { size: tamanho, mtimeMs } = statSync(video)

  // Vídeo novo depois de um link antigo: apaga o antigo (melhor esforço) e cria outro.
  const anterior = lerLink(dir)
  if (anterior.link && !anterior.desatualizado) return anterior
  if (anterior.link) await apagarLink(dir).catch(() => {})

  // Com licença Pro o link é permanente; sem, o servidor faz um link de 7 dias.
  const token = await tokenProAtual()
  const criado = (await (await pedir('/api/videos', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(token ? { 'x-luneta-licenca': token } : {}) },
    body: JSON.stringify({ ...meta, tamanho })
  }, sinal)).json()) as { id: string; dono: string; url: string; tamanhoParte: number; expiraEm: number | null }
  const dono = { 'x-luneta-dono': criado.dono }

  try {
    // Partes lidas do disco uma por vez: o vídeo nunca fica inteiro na memória.
    const arquivo = await open(video, 'r')
    const partes: { partNumber: number; etag: string }[] = []
    try {
      for (let n = 1, inicio = 0; inicio < tamanho; n++, inicio += criado.tamanhoParte) {
        const buf = Buffer.alloc(Math.min(criado.tamanhoParte, tamanho - inicio))
        await arquivo.read(buf, 0, buf.length, inicio)
        const r = await pedir(`/api/videos/${criado.id}/partes/${n}`, { method: 'PUT', headers: dono, body: buf }, sinal)
        partes.push((await r.json()) as { partNumber: number; etag: string })
        aoProgredir(Math.min(0.98, (inicio + buf.length) / tamanho))
      }
    } finally {
      await arquivo.close()
    }

    // Capa nítida (o 1º segundo do vídeo final) para a página e a prévia no WhatsApp.
    const capa = join(dir, 'link-capa.jpg')
    await rodarFfmpeg(['-hide_banner', '-loglevel', 'error', '-y', '-ss', '1', '-i', video, '-frames:v', '1', '-vf', 'scale=1280:-2', '-q:v', '3', capa])
    if (existsSync(capa)) {
      await pedir(`/api/videos/${criado.id}/capa`, { method: 'PUT', headers: { ...dono, 'content-type': 'image/jpeg' }, body: readFileSync(capa) }, sinal)
        .catch(() => { /* sem capa o link funciona igual */ })
      rmSync(capa, { force: true })
    }

    await pedir(`/api/videos/${criado.id}/concluir`, {
      method: 'POST', headers: { ...dono, 'content-type': 'application/json' }, body: JSON.stringify({ partes })
    }, sinal)
  } catch (e) {
    // Envio pela metade não fica ocupando espaço no servidor.
    void fetch(`${SERVIDOR_LINKS}/api/videos/${criado.id}`, { method: 'DELETE', headers: dono }).catch(() => {})
    throw e
  }

  const link: LinkCompartilhado = {
    id: criado.id, url: criado.url, dono: criado.dono, criadoEm: new Date().toISOString(), expiraEm: criado.expiraEm ?? null,
    tamanho, modificadoMs: Math.round(mtimeMs)
  }
  writeFileSync(arquivoLink(dir), JSON.stringify(link))
  aoProgredir(1)
  return { link, desatualizado: false, temVideo: true }
}

export async function apagarLink(dir: string): Promise<void> {
  const { link } = lerLink(dir)
  if (!link) return
  const r = await fetch(`${SERVIDOR_LINKS}/api/videos/${link.id}`, { method: 'DELETE', headers: { 'x-luneta-dono': link.dono } })
    .catch(() => { throw new Error('Não consegui falar com o servidor de links para apagar.') })
  // 404 = já não existia no servidor: dá para esquecer o link aqui também.
  if (!r.ok && r.status !== 404) throw new Error(`O servidor de links respondeu ${r.status} ao apagar.`)
  rmSync(arquivoLink(dir), { force: true })
}
