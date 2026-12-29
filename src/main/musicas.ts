import { app, dialog, shell, type BrowserWindow } from 'electron'
import { constants, copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync } from 'fs'
import { basename, dirname, extname, join, parse } from 'path'
import { MUSICAS_LUNETA } from '../shared/musicas'
import type { MusicaDisponivel } from '../shared/tipos'
import { pastaGravacoes } from './gravador'

const EXTENSOES = ['.mp3', '.m4a', '.aac', '.wav', '.ogg', '.flac']

/** Músicas que vêm com a Luneta: resources/musicas ao lado do app instalado, ou app/resources/musicas no desenvolvimento. */
function pastaEmbutidas(): string {
  const candidatos = [join(process.resourcesPath, 'musicas'), join(app.getAppPath(), 'resources', 'musicas')]
  return candidatos.find((c) => existsSync(c)) ?? candidatos[1]
}

/**
 * "Suas músicas": Documentos\Luneta\Músicas, ao lado
 * das gravações. O que a pessoa puser ali aparece na lista do editor.
 */
export function pastaMinhasMusicas(): string {
  const pasta = join(dirname(pastaGravacoes()), 'Músicas')
  mkdirSync(pasta, { recursive: true })
  return pasta
}

export function listarMusicas(): MusicaDisponivel[] {
  const embutidas = MUSICAS_LUNETA.filter((m) => existsSync(join(pastaEmbutidas(), m.arquivo)))
    .map((m) => ({ id: 'luneta:' + m.id, nome: m.nome, categoria: m.categoria }))
  let minhas: MusicaDisponivel[] = []
  try {
    minhas = readdirSync(pastaMinhasMusicas())
      .filter((n) => EXTENSOES.includes(extname(n).toLowerCase()))
      .sort((a, b) => a.localeCompare(b, 'pt-BR'))
      .map((n) => ({ id: 'minha:' + n, nome: parse(n).name, categoria: 'Suas músicas' }))
  } catch {
    // Pasta sem permissão (OneDrive, antivírus): só as da Luneta.
  }
  return [...embutidas, ...minhas]
}

/** Caminho do arquivo de uma música pelo id; null se não existe (ou se o id tenta sair da pasta). */
export function caminhoMusica(id: string): string | null {
  const [tipo, resto] = [id.slice(0, id.indexOf(':')), id.slice(id.indexOf(':') + 1)]
  let caminho: string | null = null
  if (tipo === 'luneta') {
    const m = MUSICAS_LUNETA.find((x) => x.id === resto)
    if (m) caminho = join(pastaEmbutidas(), m.arquivo)
  } else if (tipo === 'minha' && resto && basename(resto) === resto && EXTENSOES.includes(extname(resto).toLowerCase())) {
    caminho = join(pastaMinhasMusicas(), resto)
  }
  return caminho && existsSync(caminho) ? caminho : null
}

export function lerMusica(id: string): ArrayBuffer | null {
  const caminho = caminhoMusica(id)
  if (!caminho) return null
  const b = readFileSync(caminho)
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer
}

/** Escolhe um arquivo de música no computador e copia para "Suas músicas"; devolve o id (null se cancelou). */
export async function adicionarMusica(janela: BrowserWindow): Promise<string | null> {
  const { canceled, filePaths } = await dialog.showOpenDialog(janela, {
    title: 'Escolha uma música',
    defaultPath: app.getPath('music'),
    filters: [{ name: 'Música', extensions: EXTENSOES.map((e) => e.slice(1)) }],
    properties: ['openFile']
  })
  if (canceled || !filePaths[0]) return null
  const origem = filePaths[0]
  const pasta = pastaMinhasMusicas()
  if (dirname(origem) === pasta) return 'minha:' + basename(origem)
  // Outro arquivo com o mesmo nome já está lá (de outra pasta): ganha " (2)", " (3)"... em vez de
  // substituir o primeiro, que outros projetos podem estar usando (achado do Codex, 24/10).
  const { name, ext } = parse(origem)
  for (let n = 1; ; n++) {
    const nome = n === 1 ? name + ext : `${name} (${n})${ext}`
    try {
      copyFileSync(origem, join(pasta, nome), constants.COPYFILE_EXCL)
      return 'minha:' + nome
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e
    }
  }
}

export function abrirPastaMusicas(): void {
  void shell.openPath(pastaMinhasMusicas())
}
