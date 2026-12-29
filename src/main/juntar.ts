// "Juntar gravações" (tela inicial): várias gravações viram uma gravação nova, uma depois da outra,
// como se tivessem sido feitas de uma vez só. As originais não mudam. Tudo o que a Luneta usa no
// editor é juntado: vídeo, microfone, som do sistema (ou do celular), câmera, mouse, teclas,
// marcadores e legendas. A edição de cada parte é somada pela interface (lib/juntarEdicao.ts) com
// as informações que `juntarGravacoes` devolve, e só então `concluirJuntar` grava a edição e o
// projeto.json: a gravação nova nunca aparece na lista sem a edição (sem as áreas ocultas, por exemplo).
//
// O resultado é uma gravação comum, e
// tudo do editor (zoom automático, cortes, legendas, layouts) funciona nela sem nada especial.

import { spawn, type ChildProcess } from 'child_process'
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'fs'
import { basename, join } from 'path'
import type { EventoMouse, EventoTecla, Palavra, ParteJuntada, ProgressoJuntar, Projeto, ResultadoJuntar } from '../shared/tipos'
import { argumentosQualidade, caminhoFfmpeg, escolherEncoder, rodarFfmpeg } from './ffmpeg'
import { QUADRO_CHAVE_2S, duracaoDoArquivo, espacoLivre, pastaGravacoes, tamanhoDoVideo } from './gravador'

interface Parte {
  pasta: string
  projeto: Projeto
  edicao: Record<string, unknown> | null
  dur: number
  tam: { largura: number; altura: number }
  base: number // onde a parte começa no vídeo juntado (s)
  conteudo: ParteJuntada['conteudo']
}

type Tamanho = { largura: number; altura: number }

// Um "Juntar" por vez, do começo até concluir ou descartar (a gravação também espera por ele).
// `operacao` identifica a junção atual: a limpeza de uma que já foi descartada (pelo prazo) nunca
// mexe na seguinte (achado do Codex, 25/10).
let ocupado = false
let operacao = 0
let processo: ChildProcess | null = null
let cancelado = false
let pastaAtual: string | null = null
let pendente: { pasta: string; projeto: Projeto } | null = null

/** Há um "Juntar" em andamento (gravar e juntar de novo esperam). */
export const juntandoAgora = (): boolean => ocupado

/** Cancela o "Juntar" em andamento (encerra o ffmpeg; a pasta nova é apagada). */
export function cancelarJuntar(): void {
  cancelado = true
  processo?.kill()
}

// Se a interface sumir entre juntar e concluir (recarregou, travou), a junção é descartada sozinha
// depois deste prazo, para gravar e juntar de novo não ficarem bloqueados até reabrir a Luneta.
let prazoConcluir: NodeJS.Timeout | null = null
const PRAZO_CONCLUIR_MS = 120_000

function liberar(apagar: boolean, deQual: number): void {
  if (deQual !== operacao || !ocupado) return
  processo?.kill()
  if (prazoConcluir) { clearTimeout(prazoConcluir); prazoConcluir = null }
  if (apagar && pastaAtual) {
    try { rmSync(pastaAtual, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 }) } catch { /* sem projeto.json, não aparece na lista */ }
  }
  pastaAtual = null
  pendente = null
  processo = null
  ocupado = false
}

/**
 * A Luneta está fechando no meio de um "Juntar": encerra o ffmpeg (no Windows ele seguiria rodando
 * sozinho) e apaga a pasta pela metade na hora, porque não dá tempo de esperar o fim normal.
 */
export function encerrarJuntar(): void {
  if (!pastaAtual) return
  cancelarJuntar()
  try { rmSync(pastaAtual, { recursive: true, force: true }) } catch { /* o ffmpeg ainda segura um arquivo: fica sem projeto.json e não aparece na lista */ }
}

class Cancelado extends Error {}
const conferir = (): void => { if (cancelado) throw new Cancelado('Cancelado.') }

/**
 * Pasta só desta junção: nome com "-juntas" (as gravações nunca terminam assim) e criada sem
 * aceitar uma que já exista, para nunca dividir a pasta com outra gravação (achado do Codex, 25/10).
 */
function pastaExclusiva(): string {
  const d = new Date()
  const dois = (n: number): string => String(n).padStart(2, '0')
  const base = `${d.getFullYear()}-${dois(d.getMonth() + 1)}-${dois(d.getDate())}_${dois(d.getHours())}-${dois(d.getMinutes())}-${dois(d.getSeconds())}-juntas`
  mkdirSync(pastaGravacoes(), { recursive: true })
  for (let i = 1; i < 100; i++) {
    const pasta = join(pastaGravacoes(), i === 1 ? base : `${base}-${i}`)
    try { mkdirSync(pasta); return pasta } catch (e) { if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e }
  }
  throw new Error('Não consegui criar a pasta da gravação nova.')
}

/**
 * ffmpeg com o andamento: `-progress` escreve `out_time_us=` na saída padrão, e a fração é esse
 * tempo sobre `totalSeg`. O grafo de filtros vai num arquivo (`-/filter_complex`): com muitas partes
 * ou pausas, na linha de comando ele passaria do limite do Windows (32 mil letras, achado do Codex).
 */
function rodarGrafo(
  pasta: string, entradas: string[], grafo: string, saida: string[], totalSeg: number, aoProgredir: (f: number) => void
): Promise<{ codigo: number; saida: string }> {
  const arquivoGrafo = join(pasta, `grafo-${Math.random().toString(36).slice(2, 8)}.txt`)
  writeFileSync(arquivoGrafo, grafo)
  const args = ['-progress', 'pipe:1', '-nostats', '-hide_banner', '-loglevel', 'error', '-y', ...entradas, '-/filter_complex', arquivoGrafo, ...saida]
  return new Promise((resolve) => {
    const p = spawn(caminhoFfmpeg(), args, { windowsHide: true })
    processo = p
    let texto = '', resto = ''
    p.stderr.on('data', (d) => { texto += d; if (texto.length > 20000) texto = texto.slice(-10000) })
    p.stdout.on('data', (d) => {
      const linhas = (resto + d).split('\n')
      resto = linhas.pop() ?? ''
      for (const l of linhas) {
        const m = /^out_time_us=(\d+)/.exec(l.trim())
        if (m && totalSeg > 0) aoProgredir(Math.min(1, +m[1] / 1e6 / totalSeg))
      }
    })
    const fim = (codigo: number, s: string): void => { processo = null; rmSync(arquivoGrafo, { force: true }); resolve({ codigo, saida: s }) }
    p.on('close', (codigo) => fim(codigo ?? -1, texto))
    p.on('error', (e) => fim(-1, String(e)))
  })
}

/** O que precisa ser igual para juntar vídeos por cópia: codificação, cor, tamanho e base de tempo. */
async function assinaturaDoVideo(arquivo: string): Promise<{ assinatura: string; fps: number } | null> {
  const { saida } = await rodarFfmpeg(['-hide_banner', '-i', arquivo])
  const m = /Stream #\d+:\d+.*?Video: (.*)/.exec(saida)
  if (!m) return null
  const fps = Number(/([\d.]+) fps/.exec(m[1])?.[1] ?? 60)
  const assinatura = m[1].replace(/\d+ kb\/s,?/, '').replace(/[\d.]+ fps,?/, '').replace(/\(default\)/, '').replace(/\s+/g, ' ').trim()
  return { assinatura, fps }
}

/** Onde uma imagem `tam` fica, inteira e centrada, dentro do vídeo `alvo` (em fração dele). */
function caber(tam: Tamanho, alvo: Tamanho): ParteJuntada['conteudo'] {
  const s = Math.min(alvo.largura / tam.largura, alvo.altura / tam.altura)
  const w = Math.min(1, (tam.largura * s) / alvo.largura), h = Math.min(1, (tam.altura * s) / alvo.altura)
  return { x: (1 - w) / 2, y: (1 - h) / 2, w, h }
}

const s3 = (n: number): string => n.toFixed(3)
const total = (partes: Parte[]): number => partes.reduce((s, p) => s + p.dur, 0)

/**
 * Vídeo: por cópia (rápido e sem perder nada) quando todas as partes saíram do mesmo jeito (mesmo
 * codificador, tamanho e formato), o caso comum de quem grava a mesma tela. Senão, recodifica tudo
 * no tamanho da 1ª parte, cada uma inteira e centrada (faixa preta onde sobrar).
 */
async function juntarVideo(pasta: string, partes: Parte[], alvo: Tamanho, encoder: string, aoProgredir: (f: number) => void): Promise<void> {
  const destino = join(pasta, 'gravacao.mp4'), temporario = join(pasta, 'gravacao.juntando.mp4')
  const assinaturas = await Promise.all(partes.map((p) => assinaturaDoVideo(join(p.pasta, 'gravacao.mp4'))))
  const iguais = assinaturas.every((a) => a && a.assinatura === assinaturas[0]!.assinatura) && partes.every((p) => p.projeto.encoder === partes[0].projeto.encoder)
  if (iguais) {
    const lista = join(pasta, 'partes.txt')
    writeFileSync(lista, partes.map((p) => `file '${join(p.pasta, 'gravacao.mp4').replace(/'/g, "'\\''")}'`).join('\n'))
    const p = spawn(caminhoFfmpeg(), ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', lista, '-c', 'copy', '-movflags', '+faststart', temporario], { windowsHide: true })
    processo = p
    const codigo = await new Promise<number>((resolve) => { p.on('close', (c) => resolve(c ?? -1)); p.on('error', () => resolve(-1)) })
    processo = null
    rmSync(lista, { force: true })
    conferir()
    const saiu = codigo === 0 && existsSync(temporario) ? await duracaoDoArquivo(temporario) : null
    if (saiu !== null && Math.abs(saiu - total(partes)) <= 0.5) { renameSync(temporario, destino); aoProgredir(1); return }
    rmSync(temporario, { force: true })
  }
  // Recodifica: no ritmo da parte mais fluida (até 60 quadros por segundo).
  const fps = Math.min(60, Math.max(30, ...assinaturas.map((a) => Math.round(a?.fps ?? 30))))
  const { largura: w, altura: h } = alvo
  const entradas = partes.flatMap((p) => ['-i', join(p.pasta, 'gravacao.mp4')])
  const filtros = partes.map((_, i) => `[${i}:v]scale=${w}:${h}:force_original_aspect_ratio=decrease,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=${fps},format=nv12[v${i}]`)
  const { codigo, saida } = await rodarGrafo(pasta, entradas,
    `${filtros.join(';\n')};\n${partes.map((_, i) => `[v${i}]`).join('')}concat=n=${partes.length}:v=1:a=0[v]`,
    ['-map', '[v]', '-c:v', encoder, ...argumentosQualidade(encoder), ...QUADRO_CHAVE_2S, '-movflags', '+faststart', temporario], total(partes), aoProgredir)
  conferir()
  if (codigo !== 0 || !existsSync(temporario)) { rmSync(temporario, { force: true }); throw new Error('Não consegui juntar os vídeos. ' + saida.trim().slice(-200)) }
  renameSync(temporario, destino)
}

/**
 * Uma trilha de som (microfone ou sistema): cada parte alinhada ao seu vídeo (o arquivo de som
 * começa um pouco antes ou depois dele) e cortada na duração dela, silêncio onde a parte não tem
 * som, e todas num arquivo só que começa junto com o vídeo juntado. Se o ffmpeg falhar, para tudo
 * (antes, a trilha sumia sem aviso: achado do Codex).
 */
async function juntarSom(
  pasta: string, destino: string, partes: Parte[], som: (p: Parte) => { arquivo: string; inicioMs: number } | null, aoProgredir: (f: number) => void
): Promise<void> {
  const entradas: string[] = [], filtros: string[] = []
  partes.forEach((p, i) => {
    const s = som(p)
    const arquivo = s && join(p.pasta, s.arquivo)
    // A parte diz que tem esse som, mas o arquivo sumiu: melhor avisar do que juntar mudo.
    if (arquivo && !existsSync(arquivo)) throw new Error(`Falta o arquivo de som (${s!.arquivo}) da gravação ${basename(p.pasta)}.`)
    if (s && arquivo) {
      entradas.push('-i', arquivo)
      const atraso = s.inicioMs / 1000
      const alinhar = atraso >= 0 ? `adelay=${Math.round(atraso * 1000)}:all=1` : `atrim=start=${s3(-atraso)},asetpts=PTS-STARTPTS`
      filtros.push(`[${entradas.length / 2 - 1}:a]aresample=48000,${alinhar},aformat=sample_fmts=fltp:channel_layouts=stereo,apad,atrim=end=${s3(p.dur)},asetpts=PTS-STARTPTS[a${i}]`)
    } else {
      filtros.push(`anullsrc=r=48000:cl=stereo,atrim=end=${s3(p.dur)},aformat=sample_fmts=fltp:channel_layouts=stereo[a${i}]`)
    }
  })
  const temporario = destino.replace(/(\.\w+)$/, '.juntando$1')
  const { codigo, saida } = await rodarGrafo(pasta, entradas,
    `${filtros.join(';\n')};\n${partes.map((_, i) => `[a${i}]`).join('')}concat=n=${partes.length}:v=0:a=1[a]`,
    ['-map', '[a]', '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', temporario], total(partes), aoProgredir)
  conferir()
  if (codigo !== 0 || !existsSync(temporario)) { rmSync(temporario, { force: true }); throw new Error('Não consegui juntar o som. ' + saida.trim().slice(-200)) }
  renameSync(temporario, destino)
}

type Pedaco = { de: number; ate: number; cameraSeg: number | null }

/**
 * Pedaços do vídeo de uma parte e onde cada um está no arquivo da câmera dela (null: sem câmera ali),
 * pelo mesmo mapa que o editor usa (`tempoNaCamera`): `trechos` nas gravações com pausa, `inicioMs`
 * nas outras. Onde o mapa aponta para antes do começo do arquivo (câmera que abriu atrasada), o
 * editor esconde o balão; aqui esse pedaço também fica sem câmera (achado do Codex). Pedaços
 * seguidos e contínuos no arquivo viram um só.
 */
function pedacosDaCamera(p: Parte): Pedaco[] {
  const cam = p.projeto.camera
  if (!cam) return [{ de: 0, ate: p.dur, cameraSeg: null }]
  if (!existsSync(join(p.pasta, cam.arquivo))) throw new Error(`Falta o arquivo da câmera da gravação ${basename(p.pasta)}.`)
  const mapa = cam.trechos?.length ? cam.trechos : [{ videoSeg: 0, cameraSeg: -cam.inicioMs / 1000 }]
  const brutos: Pedaco[] = []
  if (mapa[0].videoSeg > 0) brutos.push({ de: 0, ate: Math.min(p.dur, mapa[0].videoSeg), cameraSeg: null })
  mapa.forEach((tr, i) => {
    let de = Math.max(0, tr.videoSeg)
    const ate = Math.min(p.dur, i + 1 < mapa.length ? mapa[i + 1].videoSeg : p.dur)
    let c = tr.cameraSeg
    if (c !== null && c < 0) {
      const sem = Math.min(ate, de - c)
      if (sem - de > 0.01) brutos.push({ de, ate: sem, cameraSeg: null })
      c = 0
      de = sem
    }
    if (ate - de > 0.01) brutos.push({ de, ate, cameraSeg: c })
  })
  const lista: Pedaco[] = []
  for (const pd of brutos) {
    const u = lista.at(-1)
    const continua = u && (u.cameraSeg === null
      ? pd.cameraSeg === null
      : pd.cameraSeg !== null && Math.abs(u.cameraSeg + (u.ate - u.de) - pd.cameraSeg) < 0.002)
    if (u && continua && Math.abs(u.ate - pd.de) < 0.002) u.ate = pd.ate
    else lista.push({ ...pd })
  }
  return lista
}

/**
 * Câmera: um arquivo só que anda junto com o vídeo juntado (como a das gravações com pausa, que
 * toca sem pular nas emendas). De cada pedaço entra a imagem certa da câmera dele; onde não houve
 * câmera, preto, e o mapa de trechos esconde o balão ali. Câmeras de tamanhos diferentes ficam no
 * tamanho da primeira. Cada arquivo de câmera entra uma vez só (dividido com `split`). Devolve o
 * mapa de trechos, ou null se nenhuma parte tem câmera; se o ffmpeg falhar, para tudo.
 */
async function juntarCamera(
  pasta: string, partes: Parte[], encoder: string, aoProgredir: (f: number) => void
): Promise<{ trechos: { videoSeg: number; cameraSeg: number | null }[]; dispositivo: string } | null> {
  const comCamera = partes.filter((p) => p.projeto.camera)
  if (!comCamera.length) return null
  const primeira = comCamera[0]
  const tam = await tamanhoDoVideo(join(primeira.pasta, primeira.projeto.camera!.arquivo))
  if (!tam) throw new Error('Não consegui ler a câmera de uma das gravações.')
  const { largura: w, altura: h } = tam
  // Cada pedaço tem um número exato de quadros (a 30 por segundo), contado pelos limites dele na
  // linha do tempo inteira: arredondar a duração de cada pedaço sozinho somava atraso (40 pedaços:
  // 0,65 s a mais, achado do Codex). Cada pedaço com câmera lê só a sua janela do arquivo (-ss/-t),
  // sem dividir um mesmo arquivo entre vários (que guardaria quadros na memória).
  const tudo = total(partes)
  const quadro = (seg: number): number => Math.round(seg * 30)
  const entradas: string[] = [], filtros: string[] = []
  const trechos: { videoSeg: number; cameraSeg: number | null }[] = []
  let n = 0
  for (const p of partes) {
    for (const pd of pedacosDaCamera(p)) {
      const q = quadro(p.base + pd.ate) - quadro(p.base + pd.de)
      if (q <= 0) continue
      const videoSeg = Math.round((p.base + pd.de) * 1000) / 1000
      if (pd.cameraSeg === null) {
        filtros.push(`color=c=black:s=${w}x${h}:r=30,trim=end_frame=${q},format=nv12[c${n++}]`)
        trechos.push({ videoSeg, cameraSeg: null })
        continue
      }
      entradas.push('-ss', s3(pd.cameraSeg), '-t', s3(q / 30 + 0.5), '-i', join(p.pasta, p.projeto.camera!.arquivo))
      const k = entradas.length / 6 - 1
      // Se a câmera acabar antes do fim do pedaço, o último quadro fica (como no editor) até o fim dele.
      filtros.push(`[${k}:v]fps=30,scale=${w}:${h}:force_original_aspect_ratio=decrease,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2,setsar=1,format=nv12,` +
        `setpts=PTS-STARTPTS,tpad=stop_mode=clone:stop_duration=${s3(q / 30)},trim=end_frame=${q},setpts=PTS-STARTPTS[c${n++}]`)
      trechos.push({ videoSeg, cameraSeg: videoSeg })
    }
  }
  if (entradas.join(' ').length > 28000) throw new Error('A câmera dessas gravações tem pedaços demais para juntar de uma vez. Junte menos gravações por vez.')
  const temporario = join(pasta, 'camera.juntando.mp4')
  const { codigo, saida } = await rodarGrafo(pasta, entradas,
    `${filtros.join(';\n')};\n${Array.from({ length: n }, (_, i) => `[c${i}]`).join('')}concat=n=${n}:v=1:a=0[v]`,
    ['-map', '[v]', '-c:v', encoder, ...argumentosQualidade(encoder), ...QUADRO_CHAVE_2S, '-movflags', '+faststart', temporario], tudo, aoProgredir)
  conferir()
  // Confere: a câmera juntada tem de durar o mesmo que o vídeo.
  const saiu = codigo === 0 && existsSync(temporario) ? await duracaoDoArquivo(temporario) : null
  if (saiu === null || Math.abs(saiu - total(partes)) > 0.5) {
    rmSync(temporario, { force: true })
    throw new Error('Não consegui juntar a câmera. ' + saida.trim().slice(-200))
  }
  renameSync(temporario, join(pasta, 'camera.mp4'))
  // Pedaços vizinhos do mesmo tipo viram um trecho só (o mapa fica curto).
  const enxuto = trechos.filter((t, i) => i === 0 || (t.cameraSeg === null) !== (trechos[i - 1].cameraSeg === null))
  return { trechos: enxuto, dispositivo: primeira.projeto.camera!.dispositivo }
}

const lerJson = <T,>(arquivo: string): T | null => {
  try { return existsSync(arquivo) ? (JSON.parse(readFileSync(arquivo, 'utf8')) as T) : null } catch { return null }
}

const ARQUIVO_LEGENDAS = { pt: 'legendas.json', en: 'legendas-en.json' } as const

/** Correção de atraso entre mouse e vídeo que a pessoa deu à parte no editor (ms). */
const sincroniaDe = (p: Parte): number => Number((p.edicao?.ajustes as { sincroniaMs?: number } | undefined)?.sincroniaMs ?? 0) || 0

/**
 * Junta as gravações das `pastas`, nesta ordem, numa pasta nova. Devolve a pasta e, de cada parte,
 * o que a interface precisa para somar a edição; a gravação só passa a existir em `concluirJuntar`.
 * Se algo falhar (ou for cancelado), a pasta nova é apagada e nada muda nas originais.
 */
export async function juntarGravacoes(pastas: string[], aoProgredir: (p: ProgressoJuntar) => void): Promise<ResultadoJuntar> {
  if (pastas.length < 2) throw new Error('Escolha pelo menos duas gravações para juntar.')
  if (ocupado) throw new Error('A Luneta já está juntando outras gravações.')
  ocupado = true
  cancelado = false
  const esta = ++operacao
  try {
    aoProgredir({ etapa: 'Conferindo as gravações…', fracao: null })
    const partes: Parte[] = []
    let base = 0
    for (const pasta of pastas) {
      const projeto = lerJson<Projeto>(join(pasta, 'projeto.json'))
      const video = join(pasta, 'gravacao.mp4')
      if (!projeto || !existsSync(video)) throw new Error('Uma das gravações escolhidas não abriu (falta o vídeo dela).')
      const dur = await duracaoDoArquivo(video)
      const tam = await tamanhoDoVideo(video)
      if (!dur || !tam) throw new Error('Uma das gravações escolhidas não abriu (o vídeo dela está com defeito).')
      partes.push({ pasta, projeto, edicao: lerJson<Record<string, unknown>>(join(pasta, 'edicao.json')), dur, tam, base, conteudo: { x: 0, y: 0, w: 1, h: 1 } })
      base += dur
    }
    conferir()
    const celular = partes.filter((p) => p.projeto.celular).length
    if (celular && celular < partes.length) throw new Error('Gravações do celular só se juntam com outras do celular.')
    // Espaço: o vídeo e a câmera juntados ocupam mais ou menos o que as partes ocupam.
    const ocupa = partes.reduce((s, p) => s + statSync(join(p.pasta, 'gravacao.mp4')).size +
      (p.projeto.camera && existsSync(join(p.pasta, p.projeto.camera.arquivo)) ? statSync(join(p.pasta, p.projeto.camera.arquivo)).size : 0), 0)
    const livre = espacoLivre()
    if (livre !== null && livre < ocupa * 1.3 + 500 * 1024 * 1024) {
      throw new Error(`Falta espaço no disco para juntar (precisa de uns ${Math.ceil((ocupa * 1.3) / 1024 ** 3 + 0.5)} GB livres).`)
    }

    const alvo = partes[0].tam
    for (const p of partes) p.conteudo = p.tam.largura === alvo.largura && p.tam.altura === alvo.altura ? { x: 0, y: 0, w: 1, h: 1 } : caber(p.tam, alvo)
    const encoder = await escolherEncoder()
    const pasta = pastaExclusiva()
    pastaAtual = pasta
    const etapa = (nome: string) => (f: number): void => aoProgredir({ etapa: nome, fracao: f })

    // 1. Vídeo.
    aoProgredir({ etapa: 'Juntando o vídeo…', fracao: 0 })
    await juntarVideo(pasta, partes, alvo, encoder, etapa('Juntando o vídeo…'))

    // 2. Mouse, teclas e marcadores no tempo do vídeo juntado; posições na imagem de cada parte.
    // A correção de atraso do mouse de cada parte entra nos eventos dela (o editor aplica uma só, a
    // da 1ª parte, ao vídeo inteiro: achado do Codex).
    const eventos: EventoMouse[] = [], teclas: EventoTecla[] = [], digitacao: number[] = [], marcadores: number[] = []
    const sincronia0 = sincroniaDe(partes[0])
    for (const [i, p] of partes.entries()) {
      const ms = p.base * 1000, { tela } = p.projeto, c = p.conteudo
      const deslocMouse = sincroniaDe(p) - sincronia0
      // Fora da imagem gravada continua fora (numa parte menor, senão cairia na faixa preta e viraria clique).
      const px = (x: number): number => {
        const f = x / tela.largura
        if (f < 0) return -10
        if (f >= 1) return alvo.largura + 10
        return Math.round((c.x + f * c.w) * alvo.largura * 10) / 10
      }
      const py = (y: number): number => {
        const f = y / tela.altura
        if (f < 0) return -10
        if (f >= 1) return alvo.altura + 10
        return Math.round((c.y + f * c.h) * alvo.altura * 10) / 10
      }
      for (const e of p.projeto.eventos) {
        if (e.t > p.dur * 1000) continue
        eventos.push({ ...e, t: Math.round((e.t + ms + deslocMouse) * 10) / 10, x: px(e.x), y: py(e.y) })
      }
      for (const k of p.projeto.teclas ?? []) if (k.t <= p.dur * 1000) teclas.push({ ...k, t: Math.round(k.t + ms + deslocMouse) })
      for (const t of p.projeto.digitacao ?? []) if (t <= p.dur * 1000) digitacao.push(Math.round(t + ms))
      for (const t of p.projeto.marcadores ?? []) if (t <= p.dur * 1000) marcadores.push(Math.round(t + ms))
      // Uma bandeirinha onde cada parte começa (menos a 1ª), para achar as emendas na régua.
      if (i > 0) marcadores.push(Math.round(ms))
    }
    eventos.sort((a, b) => a.t - b.t)
    const primeira = partes[0].projeto
    const projeto: Projeto = {
      versao: 1, criadoEm: new Date().toISOString(),
      tela: { x: 0, y: 0, largura: alvo.largura, altura: alvo.altura },
      encoder, duracaoSeg: Math.round(total(partes) * 10) / 10, eventos, teclas, digitacao,
      ...(primeira.celular ? { celular: primeira.celular } : {}),
      juntada: partes.map((p) => ({ nome: basename(p.pasta), inicioSeg: Math.round(p.base * 1000) / 1000, duracaoSeg: Math.round(p.dur * 1000) / 1000 }))
    }
    if (marcadores.length) projeto.marcadores = [...new Set(marcadores)].sort((a, b) => a - b)

    // 3. Microfone e som do sistema (ou do celular).
    const comMic = partes.filter((p) => p.projeto.audio)
    if (comMic.length) {
      aoProgredir({ etapa: 'Juntando a voz…', fracao: 0 })
      await juntarSom(pasta, join(pasta, 'audio.m4a'), partes, (p) => p.projeto.audio ?? null, etapa('Juntando a voz…'))
      projeto.audio = { arquivo: 'audio.m4a', microfone: comMic[0].projeto.audio!.microfone, inicioMs: 0 }
    }
    if (partes.some((p) => p.projeto.sistema)) {
      const nome = primeira.celular ? 'Juntando o som do celular…' : 'Juntando o som do computador…'
      aoProgredir({ etapa: nome, fracao: 0 })
      await juntarSom(pasta, join(pasta, 'sistema.m4a'), partes, (p) => p.projeto.sistema ?? null, etapa(nome))
      projeto.sistema = { arquivo: 'sistema.m4a', inicioMs: 0 }
    }

    // 4. Câmera.
    if (partes.some((p) => p.projeto.camera)) {
      aoProgredir({ etapa: 'Juntando a câmera…', fracao: 0 })
      const cam = await juntarCamera(pasta, partes, encoder, etapa('Juntando a câmera…'))
      if (cam) projeto.camera = { arquivo: 'camera.mp4', dispositivo: cam.dispositivo, inicioMs: 0, trechos: cam.trechos }
    }

    // 5. Legendas: só se todas as partes com som (microfone ou, sem ele, o do sistema, como em
    // gerarLegendas) já têm; senão a pessoa gera de novo, na juntada.
    const comFala = partes.filter((p) => p.projeto.audio ?? p.projeto.sistema)
    for (const arquivo of Object.values(ARQUIVO_LEGENDAS)) {
      const listas = comFala.map((p) => ({ p, palavras: lerJson<Palavra[]>(join(p.pasta, arquivo)) }))
      if (!listas.length || listas.some((l) => !Array.isArray(l.palavras))) continue
      const palavras = listas.flatMap(({ p, palavras }) => palavras!
        .filter((w) => w.inicio < p.dur)
        .map((w) => ({ ...w, inicio: Math.round((w.inicio + p.base) * 1000) / 1000, fim: Math.round((Math.min(w.fim, p.dur) + p.base) * 1000) / 1000 })))
      writeFileSync(join(pasta, arquivo), JSON.stringify(palavras))
    }
    conferir()

    pendente = { pasta, projeto }
    prazoConcluir = setTimeout(() => liberar(true, esta), PRAZO_CONCLUIR_MS)
    return {
      pasta,
      partes: partes.map((p) => {
        const { tela } = p.projeto
        const cliques = p.projeto.eventos
          .filter((e) => e.tipo === 'apertar' && e.botao === 'esquerdo' && e.x >= 0 && e.y >= 0 && e.x < tela.largura && e.y < tela.altura && e.t <= p.dur * 1000)
          .map((e) => e.t / 1000)
        return {
          pasta: p.pasta, inicioSeg: p.base, duracaoSeg: p.dur, edicao: p.edicao, cliques, conteudo: p.conteudo,
          // Como o editor: as legendas em português e, sem elas, as em inglês.
          palavras: lerJson<Palavra[]>(join(p.pasta, ARQUIVO_LEGENDAS.pt)) ?? lerJson<Palavra[]>(join(p.pasta, ARQUIVO_LEGENDAS.en))
        }
      })
    }
  } catch (e) {
    liberar(true, esta)
    throw e instanceof Cancelado ? new Error('Cancelado.') : e
  }
}

/**
 * Último passo: a edição somada pela interface e o projeto.json (é ele que faz a gravação aparecer
 * na lista), depois da miniatura. Cancelar até aqui ainda apaga tudo.
 */
export async function concluirJuntar(pasta: string, edicao: Record<string, unknown> | null): Promise<string> {
  if (!pendente || pendente.pasta !== pasta) throw new Error('Esta junção não está mais em andamento.')
  const { projeto } = pendente
  const esta = operacao
  // Daqui em diante a interface respondeu: o prazo não vale mais (a miniatura pode demorar).
  if (prazoConcluir) { clearTimeout(prazoConcluir); prazoConcluir = null }
  try {
    conferir()
    await rodarGrafo(pasta, ['-ss', '1', '-i', join(pasta, 'gravacao.mp4')], '[0:v]scale=480:-2[v]',
      ['-map', '[v]', '-frames:v', '1', '-q:v', '4', join(pasta, 'miniatura.jpg')], 0, () => {})
    conferir()
    if (edicao) writeFileSync(join(pasta, 'edicao.json'), JSON.stringify(edicao))
    writeFileSync(join(pasta, 'projeto.json'), JSON.stringify(projeto))
    liberar(false, esta)
    return pasta
  } catch (e) {
    liberar(true, esta)
    throw e instanceof Cancelado ? new Error('Cancelado.') : e
  }
}

/** A interface não conseguiu somar a edição: apaga a pasta nova. */
export function descartarJuntar(pasta: string): void {
  if (pendente?.pasta === pasta) liberar(true, operacao)
}
