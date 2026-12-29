// Juntar gravações (tela inicial): duas gravações viram uma nova, na ordem escolhida, com vídeo, voz,
// câmera, mouse, marcadores e a edição de cada parte no lugar certo. As originais não mudam.
import { expect, test } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { DURACAO, FFMPEG, abrirLuneta, inspecionar, type Ambiente } from './preparar'

test.describe.configure({ mode: 'serial' })

let amb: Ambiente
let base: string, pastaB: string, pastaC: string
const lerJson = <T,>(arquivo: string): T => JSON.parse(readFileSync(arquivo, 'utf8')) as T

test.beforeAll(async () => {
  amb = await abrirLuneta(undefined, { comCamera: true })
  base = dirname(amb.gravacao)
  // B: outra gravação, menor (1280×720, sem câmera), com um texto e o começo aparado na edição.
  pastaB = join(base, '2026-01-15_11-00-00')
  cpSync(amb.gravacao, pastaB, { recursive: true })
  rmSync(join(pastaB, 'camera.mp4'))
  execFileSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', `testsrc2=size=1280x720:rate=30:duration=${DURACAO}`,
    '-c:v', 'libopenh264', '-b:v', '3M', '-pix_fmt', 'yuv420p', join(pastaB, 'gravacao.mp4')])
  const p = lerJson<Record<string, unknown> & { eventos: { x: number; y: number }[] }>(join(pastaB, 'projeto.json'))
  delete p.camera
  writeFileSync(join(pastaB, 'projeto.json'), JSON.stringify({
    ...p, criadoEm: '2026-01-15T14:00:00.000Z', tela: { x: 0, y: 0, largura: 1280, altura: 720 },
    eventos: p.eventos.map((e) => ({ ...e, x: Math.round(e.x / 1.5), y: Math.round(e.y / 1.5) }))
  }))
  writeFileSync(join(pastaB, 'edicao.json'), JSON.stringify({
    corte: { inicio: 0.5, fim: DURACAO },
    ajustes: { sincroniaMs: 500 },
    textos: [{ id: 't1', texto: 'Parte B', inicio: 1, fim: 2, estilo: 'impacto', posicaoY: 0.8, tamanho: 1 }]
  }))
  // C: cópia exata da A (mesmo jeito de gravar: o vídeo é juntado por cópia).
  pastaC = join(base, '2026-01-15_12-00-00')
  cpSync(amb.gravacao, pastaC, { recursive: true })
  // A câmera da C abriu 1,5 s depois do vídeo: o editor esconde o balão nesse começo.
  const projA = lerJson<{ camera: object }>(join(amb.gravacao, 'projeto.json'))
  writeFileSync(join(pastaC, 'projeto.json'), JSON.stringify({ ...projA, criadoEm: '2026-01-15T15:00:00.000Z', camera: { ...projA.camera, inicioMs: 1500 } }))
  writeFileSync(join(base, 'organizacao.json'), JSON.stringify({
    categorias: [], categoriaDe: {}, tituloDe: { '2026-01-15_10-00-00': 'Parte A', '2026-01-15_11-00-00': 'Parte B', '2026-01-15_12-00-00': 'Parte C' }
  }))
  await amb.janela.reload()
})
test.afterAll(async () => { await amb?.fechar() })

const novas = (antes: string[]): string[] => readdirSync(base).filter((d) => !antes.includes(d) && existsSync(join(base, d, 'projeto.json')))

test('escolhe na ordem, confere, troca a ordem e junta: abre a gravação nova no editor', async () => {
  const { janela } = amb
  const antes = readdirSync(base)
  const projetoA = readFileSync(join(amb.gravacao, 'projeto.json'), 'utf8')
  await janela.getByRole('button', { name: 'Juntar gravações' }).click()
  await expect(janela.locator('.dica-escolha')).toBeVisible()
  const barra = janela.getByRole('region', { name: 'Juntar gravações' })
  await expect(barra.getByRole('button', { name: 'Juntar' })).toBeDisabled()
  // Clica B e depois A: os números mostram a ordem.
  await janela.getByRole('button', { name: 'Parte B' }).click()
  await janela.getByRole('button', { name: 'Parte A' }).click()
  await expect(janela.getByRole('button', { name: 'Parte B, parte 1' })).toHaveAttribute('aria-pressed', 'true')
  await expect(janela.getByRole('button', { name: 'Parte A, parte 2' })).toBeVisible()
  await expect(barra).toContainText('2 gravações · 0:12')
  await barra.getByRole('button', { name: 'Juntar' }).click()

  const dialogo = janela.getByRole('dialog', { name: 'Juntar num vídeo só' })
  await expect(dialogo.locator('.ordem-nome')).toHaveText(['Parte B', 'Parte A'])
  await dialogo.getByRole('button', { name: 'Descer Parte B' }).click()
  await expect(dialogo.locator('.ordem-nome')).toHaveText(['Parte A', 'Parte B'])
  await expect(dialogo).toContainText('Vídeo final: 0:12')
  await dialogo.getByRole('button', { name: 'Juntar 2 gravações' }).click()
  await expect(janela.locator('canvas.previa')).toBeVisible({ timeout: 180_000 })

  const [nova] = novas(antes)
  expect(nova).toBeTruthy()
  const dir = join(base, nova)
  const projeto = lerJson<{
    duracaoSeg: number; tela: { largura: number; altura: number }; juntada: { nome: string; inicioSeg: number }[]
    eventos: { t: number; tipo: string; x: number; y: number }[]; marcadores: number[]
    camera: { trechos: { videoSeg: number; cameraSeg: number | null }[] }; audio: { inicioMs: number }
  }>(join(dir, 'projeto.json'))
  expect(projeto.duracaoSeg).toBeCloseTo(DURACAO * 2, 0)
  expect(projeto.tela).toMatchObject({ largura: 1920, altura: 1080 })
  expect(projeto.juntada.map((j) => j.nome)).toEqual(['2026-01-15_10-00-00', '2026-01-15_11-00-00'])
  // Vídeo no tamanho da 1ª parte (a B foi recodificada e ampliada), voz e câmera do tamanho do vídeo.
  const video = inspecionar(join(dir, 'gravacao.mp4'))
  expect(video).toMatchObject({ largura: 1920, altura: 1080 })
  expect(video.duracao).toBeCloseTo(DURACAO * 2, 0)
  expect(inspecionar(join(dir, 'audio.m4a')).duracao).toBeCloseTo(DURACAO * 2, 0)
  expect(inspecionar(join(dir, 'camera.mp4')).duracao).toBeCloseTo(DURACAO * 2, 0)
  // Câmera só na 1ª parte: o mapa esconde o balão na 2ª.
  expect(projeto.camera.trechos).toEqual([{ videoSeg: 0, cameraSeg: 0 }, { videoSeg: projeto.juntada[1].inicioSeg, cameraSeg: null }])
  // Cliques da B: 6 s depois (mais os 500 ms de sincronia dela) e na escala da 1ª parte (1280 → 1920).
  const cliques = projeto.eventos.filter((e) => e.tipo === 'apertar')
  expect(cliques).toHaveLength(4)
  expect(cliques[2].t).toBeCloseTo(projeto.juntada[1].inicioSeg * 1000 + 2000, -1)
  expect(cliques[2].x).toBeCloseTo(640, -1)
  // Marcadores das duas partes e uma bandeirinha na emenda.
  expect(projeto.marcadores).toEqual([3000, Math.round(projeto.juntada[1].inicioSeg * 1000), Math.round(projeto.juntada[1].inicioSeg * 1000) + 3000])
  // Edição da B no lugar dela: o texto 6 s depois e o começo aparado virou um corte no meio.
  const edicao = lerJson<{ textos: { inicio: number; fim: number }[]; cortados: { inicio: number; fim: number }[] }>(join(dir, 'edicao.json'))
  const ini = projeto.juntada[1].inicioSeg
  expect(edicao.textos.map((t) => [t.inicio, t.fim])).toEqual([[ini + 1, ini + 2]])
  expect(edicao.cortados.map((c) => [c.inicio, c.fim])).toEqual([[ini, ini + 0.5]])
  // Nome e originais.
  expect(lerJson<{ tituloDe: Record<string, string> }>(join(base, 'organizacao.json')).tituloDe[nova]).toBe('Parte A (juntas)')
  expect(readFileSync(join(amb.gravacao, 'projeto.json'), 'utf8')).toBe(projetoA)
  expect(existsSync(join(pastaB, 'gravacao.mp4'))).toBe(true)
})

test('gravações feitas do mesmo jeito: o vídeo é juntado por cópia, sem recodificar', async () => {
  const { janela } = amb
  const antes = readdirSync(base)
  const r = await janela.evaluate(([a, c]) => window.api.juntarGravacoes([a, c], () => {}), [amb.gravacao, pastaC])
  // Antes de concluir, a gravação nova ainda não existe (sem projeto.json, fora da lista).
  expect(novas(antes)).toHaveLength(0)
  await janela.evaluate((p) => window.api.concluirJuntar(p, null), r.pasta)
  expect(novas(antes)).toHaveLength(1)
  const projeto = lerJson<{ encoder: string; duracaoSeg: number; camera: { trechos: unknown[] } }>(join(r.pasta, 'projeto.json'))
  expect(projeto.duracaoSeg).toBeCloseTo(DURACAO * 2, 0)
  // Câmera: a da A inteira; a da C só depois de 1,5 s (antes, sem balão, como no editor da C).
  const ini = r.partes[1].inicioSeg
  expect(projeto.camera.trechos).toEqual([{ videoSeg: 0, cameraSeg: 0 }, { videoSeg: expect.closeTo(ini, 2), cameraSeg: null }, { videoSeg: expect.closeTo(ini + 1.5, 2), cameraSeg: expect.closeTo(ini + 1.5, 2) }])
  expect(inspecionar(join(r.pasta, 'camera.mp4')).duracao).toBeCloseTo(DURACAO * 2, 0)
  // O vídeo copiado tem a mesma codificação das partes (recodificado, sairia com o codificador desta máquina).
  const codificacao = (arquivo: string): string => {
    let saida = ''
    try { execFileSync(FFMPEG, ['-hide_banner', '-i', arquivo], { stdio: 'pipe' }) } catch (e) { saida = String((e as { stderr?: Buffer }).stderr ?? '') }
    return (/Video: (.*)/.exec(saida)?.[1] ?? '').replace(/\d+ kb\/s,?/, '').trim()
  }
  expect(codificacao(join(r.pasta, 'gravacao.mp4'))).toBe(codificacao(join(amb.gravacao, 'gravacao.mp4')))
  expect(r.partes.map((p) => p.inicioSeg)).toEqual([0, expect.closeTo(DURACAO, 1)])
})

test('celular só junta com celular; a pasta nova some quando dá erro', async () => {
  const { janela } = amb
  const pastaD = join(base, '2026-01-15_13-00-00')
  cpSync(amb.gravacao, pastaD, { recursive: true })
  writeFileSync(join(pastaD, 'projeto.json'), JSON.stringify({ ...lerJson<object>(join(amb.gravacao, 'projeto.json')), celular: { nome: 'Teste', android: '14' } }))
  const antes = readdirSync(base)
  const erro = await janela.evaluate(([a, d]) => window.api.juntarGravacoes([a, d], () => {}).then(() => '', (e: Error) => e.message), [amb.gravacao, pastaD])
  expect(erro).toContain('Gravações do celular só se juntam com outras do celular')
  expect(readdirSync(base).filter((d) => !antes.includes(d))).toEqual([])
})

test('cancelar no meio não deixa pasta nova', async () => {
  const { janela } = amb
  const antes = readdirSync(base)
  const erro = await janela.evaluate(([a, b]) => {
    const p = window.api.juntarGravacoes([a, b], () => {}).then(() => '', (e: Error) => e.message)
    void window.api.cancelarJuntar()
    return p
  }, [amb.gravacao, pastaB])
  expect(erro).toContain('Cancelado')
  expect(readdirSync(base).filter((d) => !antes.includes(d))).toEqual([])
})
