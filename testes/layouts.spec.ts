// Layouts da câmera: faixa "Layouts" na linha do tempo, câmera em tela
// cheia, tela dividida (lado a lado no 16:9, uma em cima da outra no vertical), troca animada,
// desfazer e o mesmo resultado no vídeo exportado. A câmera de teste é magenta puro.
import { expect, test } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { COR_CAMERA, FFMPEG, abrirLuneta, type Ambiente } from './preparar'

test.describe.configure({ mode: 'serial' })

let amb: Ambiente
test.beforeAll(async () => { amb = await abrirLuneta(undefined, { comCamera: true }) })
test.afterAll(async () => { await amb?.fechar() })

const ehCamera = ([r, g, b]: number[]): boolean =>
  Math.abs(r - COR_CAMERA[0]) < 45 && Math.abs(g - COR_CAMERA[1]) < 60 && Math.abs(b - COR_CAMERA[2]) < 45

/** Leva a agulha a `t` e espera a prévia desenhar o quadro (vídeo e câmera no lugar). */
async function irPara(t: number): Promise<void> {
  await amb.janela.evaluate(async (t) => {
    const v = document.querySelector('video')!
    v.pause()
    if (Math.abs(v.currentTime - t) > 1e-3) {
      const pronto = new Promise((r) => v.addEventListener('seeked', r, { once: true }))
      v.currentTime = t
      await pronto
    }
  }, t)
}

/** Cores da prévia em pontos dados como fração da largura e da altura. */
async function cores(pontos: [number, number][]): Promise<number[][]> {
  return amb.janela.evaluate((pontos) => {
    const c = document.querySelector<HTMLCanvasElement>('canvas.previa')!
    const ctx = c.getContext('2d')!
    return pontos.map(([fx, fy]) => [...ctx.getImageData(Math.round(fx * (c.width - 1)), Math.round(fy * (c.height - 1)), 1, 1).data].slice(0, 3))
  }, pontos)
}

/** Espera a prévia mostrar a câmera (`sim`) ou não (`nao`) em todos os pontos, ou em pelo menos um (`algum`). */
async function esperar(pontos: [number, number][], como: 'sim' | 'nao' | 'algumNao'): Promise<void> {
  await expect.poll(async () => {
    const cs = (await cores(pontos)).map(ehCamera)
    return como === 'sim' ? cs.every(Boolean) : como === 'nao' ? cs.every((c) => !c) : cs.some((c) => !c)
  }, { timeout: 5000 }).toBe(true)
}

const acoes = (): ReturnType<Ambiente['janela']['locator']> => amb.janela.locator('.acoes-trecho')

test('com câmera aparece a faixa Layouts; dois cliques criam um trecho em tela cheia, com troca animada', async () => {
  const { janela } = amb
  await janela.locator('.cartao-video').click()
  const faixa = janela.locator('.faixa-layouts')
  await expect(faixa).toBeVisible()
  await expect(janela.locator('.nomes-faixas')).toContainText('Layouts')

  // Dois cliques no vazio da faixa, aos 2 s (o vídeo tem 6 s).
  const caixa = (await faixa.boundingBox())!
  await faixa.dblclick({ position: { x: caixa.width * (2 / 6), y: caixa.height / 2 } })
  const bloco = janela.locator('.bloco-layout')
  await expect(bloco).toHaveCount(1)
  await expect(bloco).toContainText('Tela cheia')
  // O painel lateral vira o editor do trecho.
  await expect(janela.getByRole('button', { name: 'Fechar o editor de layout' })).toBeVisible()

  const inicio = await janela.evaluate(() => {
    const el = document.querySelector<HTMLElement>('.bloco-layout')!
    return (parseFloat(el.style.left) / 100) * document.querySelector('video')!.duration
  })
  expect(inicio).toBeGreaterThan(1.7)
  expect(inicio).toBeLessThan(2.3)

  // Antes do trecho: o balão no canto (o meio do quadro é a tela gravada).
  await irPara(inicio - 0.5)
  await esperar([[0.5, 0.5]], 'nao')
  // Logo no começo da troca a câmera ainda está crescendo: o meio ainda não é ela.
  await irPara(inicio + 0.04)
  await esperar([[0.5, 0.5]], 'nao')
  // Depois da troca, a câmera ocupa o vídeo inteiro.
  await irPara(inicio + 1.2)
  await esperar([[0.5, 0.5], [0.2, 0.3], [0.8, 0.7], [0.5, 0.1]], 'sim')
})

test('tela dividida: câmera à direita no 16:9 e embaixo no vertical; desfazer volta o layout', async () => {
  const { janela } = amb
  const inicio = 2
  await acoes().getByRole('radio', { name: 'Dividida' }).click()
  await expect(janela.locator('.bloco-layout')).toContainText('Dividida')
  await irPara(inicio + 1.2)
  // A câmera fica com os 30% da direita; a tela gravada, com o resto.
  await esperar([[0.85, 0.5], [0.95, 0.2], [0.78, 0.8]], 'sim')
  await esperar([[0.1, 0.3], [0.35, 0.5], [0.6, 0.7]], 'algumNao')

  // Desfazer volta para a tela cheia; refazer, para a dividida.
  await janela.waitForTimeout(600)
  await janela.keyboard.press('Control+z')
  await expect(janela.locator('.bloco-layout')).toContainText('Tela cheia')
  await janela.keyboard.press('Control+y')
  await expect(janela.locator('.bloco-layout')).toContainText('Dividida')

  // No vertical, uma em cima da outra: a tela em cima, a câmera embaixo.
  await janela.getByRole('radio', { name: '9:16' }).click()
  await irPara(inicio + 1.2)
  await esperar([[0.5, 0.88], [0.2, 0.95], [0.8, 0.8]], 'sim')
  await esperar([[0.3, 0.15], [0.5, 0.35], [0.7, 0.55]], 'algumNao')
  await janela.getByRole('radio', { name: '16:9' }).click()
})

test('o vídeo exportado sai com a câmera em tela cheia no trecho e o balão fora dele', async () => {
  const { janela } = amb
  // O desfazer do teste anterior tirou a seleção: escolhe o trecho de novo na linha do tempo.
  await janela.locator('.bloco-layout').click()
  await acoes().getByRole('radio', { name: 'Tela cheia' }).click()
  await expect(janela.locator('.bloco-layout')).toContainText('Tela cheia')
  await janela.locator('button[aria-expanded]', { hasText: 'Exportar' }).click()
  const painel = janela.getByRole('dialog', { name: 'Exportar vídeo' })
  await painel.getByRole('button', { name: 'Exportar', exact: true }).click()
  await expect(painel.getByRole('button', { name: /Pronto! Mostrar na pasta/ })).toBeVisible({ timeout: 180_000 })

  // Um pixel da margem do fundo (à esquerda, no meio da altura), lido do MP4 pelo próprio ffmpeg:
  // só fica com a cor da câmera quando ela ocupa o vídeo inteiro. (No meio do quadro não dá: o
  // zoom do clique de 4,2 s aproxima uma faixa magenta da imagem de teste.)
  const margem = (t: number): number[] => [...execFileSync(FFMPEG, [
    '-hide_banner', '-loglevel', 'error', '-ss', String(t), '-i', join(amb.gravacao, 'Luneta.mp4'),
    '-frames:v', '1', '-vf', 'crop=2:2:30:539,scale=1:1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'
  ])]
  expect(ehCamera(margem(3.2))).toBe(true)
  expect(ehCamera(margem(0.8))).toBe(false)
  expect(ehCamera(margem(5.9))).toBe(false)
})

test('nenhum erro no console', async () => {
  const erros = amb.errosConsole.filter((e) => !/127\.0\.0\.1:9|ERR_CONNECTION_REFUSED|Failed to fetch/.test(e))
  expect(erros).toEqual([])
})
