// O caminho principal de quem usa a Luneta: abrir, ver a gravação, editar e exportar.
import { expect, test } from '@playwright/test'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { DURACAO, abrirLuneta, inspecionar, type Ambiente } from './preparar'

test.describe.configure({ mode: 'serial' })

let amb: Ambiente
test.beforeAll(async () => { amb = await abrirLuneta() })
test.afterAll(async () => { await amb?.fechar() })

test('abre na tela inicial e lista a gravação', async () => {
  const { janela } = amb
  await expect(janela.getByRole('heading', { name: /Chegue mais perto/ })).toBeVisible()
  await expect(janela.getByRole('button', { name: /Luneta Pro/ })).toBeVisible()
  const cartao = janela.locator('.cartao-video')
  await expect(cartao).toHaveCount(1)
  await expect(cartao).toContainText('0:06')
  // A miniatura é gerada na primeira listagem.
  await expect.poll(() => existsSync(join(amb.gravacao, 'miniatura.jpg'))).toBe(true)
})

test('abre o editor com os zooms automáticos dos cliques', async () => {
  const { janela } = amb
  await janela.locator('.cartao-video').click()
  await expect(janela.locator('.bloco-zoom').first()).toBeVisible()
  expect(await janela.locator('.bloco-zoom').count()).toBeGreaterThanOrEqual(1)
  await expect(janela.locator('canvas.previa')).toBeVisible()
  // O marcador posto na gravação vira uma bandeirinha na régua; clicar pula para ele (3 s).
  await janela.getByRole('button', { name: 'Pular para o marcador 1' }).click()
  await expect.poll(() => janela.evaluate(() => document.querySelector('video')!.currentTime)).toBeCloseTo(3, 0)
})

test('exporta MP4 em 1080p com o áudio e a duração certa', async () => {
  const { janela } = amb
  await janela.locator('button[aria-expanded]', { hasText: 'Exportar' }).click()
  const painel = janela.getByRole('dialog', { name: 'Exportar vídeo' })
  await expect(painel).toBeVisible()
  // Versão grátis: o painel avisa do selo antes de exportar.
  await expect(painel.locator('.aviso-gratis')).toContainText('Feito com Luneta')
  await painel.getByRole('button', { name: 'Exportar', exact: true }).click()
  await expect(painel.getByRole('button', { name: /Pronto! Mostrar na pasta/ })).toBeVisible({ timeout: 180_000 })

  const mp4 = join(amb.gravacao, 'Luneta.mp4')
  const info = inspecionar(mp4)
  expect(info.largura).toBe(1920)
  expect(info.altura).toBe(1080)
  expect(info.temAudio).toBe(true)
  expect(Math.abs(info.duracao - DURACAO)).toBeLessThan(0.4)
  // O arquivo intermediário (sem áudio) não fica para trás.
  expect(existsSync(join(amb.gravacao, 'Luneta.sem-audio.mp4'))).toBe(false)
})

test('exporta GIF leve', async () => {
  const { janela } = amb
  const painel = janela.getByRole('dialog', { name: 'Exportar vídeo' })
  await painel.getByRole('radio', { name: 'GIF animado' }).click()
  await painel.getByRole('radio', { name: 'Leve' }).click()
  await painel.getByRole('button', { name: 'Exportar', exact: true }).click()
  await expect(painel.getByRole('button', { name: /Pronto! Mostrar na pasta/ })).toBeVisible({ timeout: 180_000 })

  const gif = readFileSync(join(amb.gravacao, 'Luneta.gif'))
  expect(gif.subarray(0, 6).toString('latin1')).toBe('GIF89a')
  expect(gif.length).toBeGreaterThan(10_000)
  expect(existsSync(join(amb.gravacao, 'Luneta.gif.tmp.mp4'))).toBe(false)
})

test('voz: modo aula prepara a voz tratada no computador e a prévia passa a usá-la', async () => {
  const { janela, gravacao } = amb
  // O editor já está aberto (testes anteriores).
  await janela.locator('canvas.previa').waitFor()
  const seletor = janela.getByRole('combobox', { name: 'Voz do microfone' })
  const antes = await janela.locator('audio').getAttribute('src')
  await seletor.selectOption('aula')
  await expect.poll(() => existsSync(join(gravacao, 'audio-aula.m4a')), { timeout: 30000 }).toBe(true)
  await expect.poll(() => janela.locator('audio').getAttribute('src'), { timeout: 15000 }).not.toBe(antes)
  expect(inspecionar(join(gravacao, 'audio-aula.m4a')).duracao).toBeGreaterThan(5)
  await seletor.selectOption('original')
})


test('ativar licença sem internet mostra um erro claro', async () => {
  const { janela } = amb
  await janela.getByRole('radio', { name: 'Vídeo MP4' }).click()
  await janela.getByRole('button', { name: '2K, 4K e sem selo na Luneta Pro' }).click()
  // Quem está no grátis vê como comprar (abre no navegador, com a origem "app" para a medição).
  await expect(janela.getByRole('link', { name: 'Comprar a Luneta Pro' })).toHaveAttribute('href', 'https://lunetaapp.com/comprar?utm_source=app&utm_campaign=painel-pro')
  await janela.getByPlaceholder('LUN-XXXXX-XXXXX-XXXXX-XXXXX').fill('LUN-AAAAA-BBBBB-CCCCC-DDDDD')
  await janela.locator('form button[type="submit"]').click()
  await expect(janela.getByText(/Não consegui falar com o servidor da Luneta/)).toBeVisible()
  await janela.locator('.fechar-modal').click()
  await expect(janela.locator('.fundo-modal')).toHaveCount(0)
})

test('grátis exporta até 1080p; 2K e 4K abrem a Luneta Pro', async () => {
  const { janela, app } = amb
  const radio = (nome: string): ReturnType<typeof janela.getByRole> => janela.getByRole('radio', { name: nome, exact: true })
  await radio('4K').click()
  await expect(janela.getByRole('link', { name: 'Comprar a Luneta Pro' })).toBeVisible()
  await janela.locator('.fechar-modal').click()
  await expect(radio('1080p')).toHaveAttribute('aria-checked', 'true')
  // Com a Pro, 4K fica liberado; voltando ao grátis, volta a 1080p.
  const avisar = (pro: boolean): Promise<void> => app.evaluate(({ BrowserWindow }, p) => {
    BrowserWindow.getAllWindows()[0].webContents.send('licenca:mudou', p ? { pro: true, plano: 'anual' } : { pro: false })
  }, pro)
  await avisar(true)
  await radio('4K').click()
  await expect(radio('4K')).toHaveAttribute('aria-checked', 'true')
  await avisar(false)
  await expect(radio('1080p')).toHaveAttribute('aria-checked', 'true')
})

/** Leva a agulha para uma fração da linha do tempo (clicando na régua). */
async function agulhaEm(fracao: number): Promise<void> {
  const regua = amb.janela.locator('.linha-tempo .regua')
  const caixa = (await regua.boundingBox())!
  await amb.janela.mouse.click(caixa.x + caixa.width * fracao, caixa.y + 6)
  const lido = async (): Promise<number> => {
    const m = /(\d+):(\d+(?:\.\d+)?)/.exec((await amb.janela.locator('.transporte .tempo').textContent()) ?? '')
    return m ? Number(m[1]) * 60 + Number(m[2]) : NaN
  }
  await expect.poll(async () => Math.abs((await lido()) - DURACAO * fracao)).toBeLessThan(0.2)
}

const edicaoSalva = (): Record<string, unknown> => JSON.parse(readFileSync(join(amb.gravacao, 'edicao.json'), 'utf8'))

test('corta um trecho do meio: some do vídeo final e dá para desfazer', async () => {
  const { janela } = amb
  await agulhaEm(0.25)
  await janela.getByRole('button', { name: 'Cortar trecho' }).click()
  const bloco = janela.locator('.bloco-corte')
  await expect(bloco).toHaveCount(1)
  await expect(bloco).toContainText('−2.0 s')
  await expect.poll(() => (edicaoSalva().cortados as unknown[] | undefined)?.length ?? 0).toBe(1)

  const alternarPainel = janela.locator('button[aria-expanded]', { hasText: 'Exportar' })
  const painel = janela.getByRole('dialog', { name: 'Exportar vídeo' })
  if (!(await painel.isVisible())) await alternarPainel.click()
  const mp4 = join(amb.gravacao, 'Luneta.mp4')
  const antes = statSync(mp4).mtimeMs
  await painel.getByRole('button', { name: 'Exportar', exact: true }).click()
  await expect.poll(() => statSync(mp4).mtimeMs, { timeout: 180_000 }).toBeGreaterThan(antes)
  await expect(painel.getByRole('button', { name: /Pronto! Mostrar na pasta/ })).toBeVisible({ timeout: 180_000 })
  expect(Math.abs(inspecionar(mp4).duracao - (DURACAO - 2))).toBeLessThan(0.4)
  await alternarPainel.click()
  await expect(painel).toHaveCount(0)

  await bloco.click()
  await janela.getByRole('button', { name: 'Desfazer corte' }).click()
  await expect(bloco).toHaveCount(0)
})

test('área oculta aparece na linha do tempo, divide na agulha e apaga com Delete', async () => {
  const { janela } = amb
  await janela.getByRole('button', { name: 'Ocultar área' }).click()
  const previa = (await janela.locator('canvas.previa').boundingBox())!
  await janela.mouse.move(previa.x + previa.width * 0.3, previa.y + previa.height * 0.3)
  await janela.mouse.down()
  await janela.mouse.move(previa.x + previa.width * 0.5, previa.y + previa.height * 0.45, { steps: 8 })
  await janela.mouse.up()
  const blocos = janela.locator('.bloco-oculta')
  await expect(blocos).toHaveCount(1)

  const fechar = janela.getByRole('button', { name: 'Fechar', exact: true })
  if (await fechar.isVisible()) await fechar.click() // sai da área que o teste anterior deixou escolhida
  await agulhaEm(0.5)
  await blocos.first().click()
  await janela.getByRole('button', { name: 'Dividir aqui' }).click()
  await expect(blocos).toHaveCount(2)
  // A primeira metade termina e a segunda começa na agulha (~3 s).
  await expect.poll(() => (edicaoSalva().areas as { inicio: number; fim: number }[]).map((a) => Math.round(a.fim * 10) / 10)[0]).toBeCloseTo(DURACAO / 2, 0)

  await janela.keyboard.press('Delete')
  await expect(blocos).toHaveCount(1)

  // Outra área ao mesmo tempo vai para uma camada própria, como num editor de vídeo.
  await janela.mouse.move(previa.x + previa.width * 0.6, previa.y + previa.height * 0.55)
  await janela.mouse.down()
  await janela.mouse.move(previa.x + previa.width * 0.8, previa.y + previa.height * 0.7, { steps: 8 })
  await janela.mouse.up()
  await expect(blocos).toHaveCount(2)
  await expect(janela.locator('.faixa-ocultar')).toHaveCount(2)
  await expect(janela.locator('.nome-faixa', { hasText: 'Ocultar' })).toBeVisible()

  // "Fim aqui" leva o fim da área nova para a agulha: as duas deixam de se cruzar e voltam a uma camada.
  await blocos.filter({ hasText: 'Área 2' }).click()
  await agulhaEm(0.25)
  await janela.getByRole('button', { name: 'Fim aqui' }).click()
  await expect(janela.locator('.faixa-ocultar')).toHaveCount(1)

  // Zoom da linha do tempo: a faixa fica mais larga que a janela e rola.
  await janela.getByRole('button', { name: 'Aproximar a linha do tempo' }).click()
  await janela.getByRole('button', { name: 'Aproximar a linha do tempo' }).click()
  const larguras = await janela.locator('.rolagem-tempo').evaluate((r) => [r.scrollWidth, r.clientWidth])
  expect(larguras[0]).toBeGreaterThan(larguras[1] * 2)
  await janela.getByRole('button', { name: 'Afastar a linha do tempo' }).click()
  await janela.getByRole('button', { name: 'Afastar a linha do tempo' }).click()
})

test('sua marca: no grátis convida para o Pro; no Pro guarda o texto e o canto', async () => {
  const { janela, app } = amb
  await janela.getByRole('tab', { name: 'Fundo' }).click()
  await expect(janela.getByRole('button', { name: 'Disponível na Luneta Pro' })).toBeVisible()

  // Simula a licença Pro só nesta janela de teste (o processo principal avisa a interface).
  const avisar = (pro: boolean): Promise<void> => app.evaluate(({ BrowserWindow }, p) => {
    BrowserWindow.getAllWindows()[0].webContents.send('licenca:mudou', p ? { pro: true, plano: 'anual' } : { pro: false })
  }, pro)
  await avisar(true)
  await janela.getByRole('textbox', { name: 'Texto (opcional)' }).fill('Prof.ª Helena · Matemática')
  await janela.getByRole('radio', { name: 'Em cima, à esquerda' }).click()
  await expect(janela.getByRole('switch', { name: 'Mostrar no vídeo' })).toBeChecked()
  const salva = await janela.evaluate(() => JSON.parse(localStorage.getItem('luneta:marcaPropria') ?? '{}'))
  expect(salva).toMatchObject({ ativo: true, texto: 'Prof.ª Helena · Matemática', canto: 'sup-esq' })
  await avisar(false)
  await expect(janela.getByRole('button', { name: 'Disponível na Luneta Pro' })).toBeVisible()
})

test('fundos animados: no grátis abrem a Pro; na Pro funcionam', async () => {
  const { janela, app } = amb
  const erros: string[] = []
  janela.on('pageerror', (e) => erros.push(String(e)))
  await janela.getByRole('tab', { name: 'Fundo' }).click()
  const grade = janela.getByRole('radiogroup', { name: 'Fundos animados' })
  await expect(grade.getByRole('radio')).toHaveCount(25)
  await grade.getByRole('radio', { name: 'Buraco negro' }).click()
  await expect(janela.getByRole('link', { name: 'Comprar a Luneta Pro' })).toBeVisible()
  await janela.locator('.fechar-modal').click()
  await expect(grade.getByRole('radio', { name: 'Buraco negro' })).toHaveAttribute('aria-checked', 'false')

  const avisar = (pro: boolean): Promise<void> => app.evaluate(({ BrowserWindow }, p) => {
    BrowserWindow.getAllWindows()[0].webContents.send('licenca:mudou', p ? { pro: true, plano: 'anual' } : { pro: false })
  }, pro)
  await avisar(true)
  for (const nome of ['Buraco negro', 'Fórmulas', 'Cores da sua marca']) {
    await grade.getByRole('radio', { name: nome }).click()
    await expect(grade.getByRole('radio', { name: nome })).toHaveAttribute('aria-checked', 'true')
    await janela.waitForTimeout(400) // alguns quadros desenhados com o fundo animado
  }
  await expect(janela.locator('.linha-cores-marca input[type="color"]')).toHaveCount(2)
  await grade.getByRole('radio', { name: 'Aurora boreal' }).click()
  await avisar(false)
  // Volta ao papel de parede grátis para os testes seguintes.
  await janela.getByRole('radio', { name: 'Aurora', exact: true }).click()
  expect(erros).toEqual([])
})

test('velocidade do zoom: começa no padrão e para a direita fica mais rápida', async () => {
  const { janela } = amb
  await janela.getByRole('tab', { name: 'Zoom' }).click()
  const controle = janela.locator('label.deslizante', { hasText: 'Velocidade do zoom' })
  await expect(controle).toContainText('Padrão')
  await controle.locator('input[type=range]').fill('10')
  await expect(controle).toContainText('Bem rápida')
  await controle.locator('input[type=range]').fill('2')
  await expect(controle).toContainText('Bem lenta')
  await controle.locator('input[type=range]').fill('7')
  await expect(controle).toContainText('Padrão')
})

test('desfazer e refazer: Ctrl+Z volta o corte e o controle; Ctrl+Y e o botão refazem', async () => {
  const { janela } = amb
  const desfazer = janela.getByRole('button', { name: 'Desfazer', exact: true })
  const refazer = janela.getByRole('button', { name: 'Refazer', exact: true })
  const cortes = (): number => (edicaoSalva().cortados as unknown[] | undefined)?.length ?? 0
  const bloco = janela.locator('.bloco-corte')

  const fechar = janela.getByRole('button', { name: 'Fechar', exact: true })
  if (await fechar.isVisible()) await fechar.click() // sai da área que o teste anterior deixou escolhida
  await agulhaEm(0.5)
  await janela.getByRole('button', { name: 'Cortar trecho' }).click()
  await expect(bloco).toHaveCount(1)
  await expect.poll(cortes).toBe(1)
  await expect(desfazer).toBeEnabled()

  await janela.keyboard.press('Control+z')
  await expect(bloco).toHaveCount(0)
  await expect.poll(cortes).toBe(0)
  await expect(refazer).toBeEnabled()
  await janela.keyboard.press('Control+y')
  await expect(bloco).toHaveCount(1)
  await expect.poll(cortes).toBe(1)

  // Arrastar o controle vira uma etapa só: um desfazer volta ao valor de antes.
  await janela.getByRole('tab', { name: 'Zoom' }).click()
  const controle = janela.locator('label.deslizante', { hasText: 'Velocidade do zoom' })
  await expect(controle).toContainText('Padrão')
  for (const v of ['8', '9', '10']) await controle.locator('input[type=range]').fill(v)
  await expect(controle).toContainText('Bem rápida')
  // Com o controle ainda em foco, o Ctrl+Z vale (controle deslizante não tem desfazer próprio).
  await controle.locator('input[type=range]').press('Control+z')
  await expect(controle).toContainText('Padrão')
  await expect(bloco).toHaveCount(1)
  await refazer.click()
  await expect(controle).toContainText('Bem rápida')

  // Deixa como estava para os testes seguintes.
  await desfazer.click()
  await desfazer.click()
  await expect(bloco).toHaveCount(0)
  await expect(controle).toContainText('Padrão')
  await expect.poll(cortes).toBe(0)
})

test('tela inicial: renomear, categorias e excluir gravação', async () => {
  const { janela } = amb
  await janela.getByRole('button', { name: 'Gravações' }).click()
  const cartao = janela.locator('.item-gravacao')
  await expect(cartao).toHaveCount(1)

  // Renomear
  await cartao.hover()
  await cartao.getByRole('button', { name: /Opções do vídeo/ }).click()
  await janela.getByRole('menuitem', { name: 'Renomear' }).click()
  await janela.getByRole('textbox', { name: 'Nome' }).fill('Aula de teste')
  await janela.getByRole('button', { name: 'Salvar' }).click()
  await expect(cartao).toContainText('Aula de teste')

  // Categoria nova abre vazia; mover o vídeo para ela
  await janela.getByRole('button', { name: 'Nova categoria' }).click()
  await janela.getByRole('textbox', { name: 'Nome' }).fill('Videoaulas')
  await janela.getByRole('button', { name: 'Criar', exact: true }).click()
  await expect(janela.getByRole('tab', { name: /Videoaulas/ })).toHaveAttribute('aria-selected', 'true')
  await expect(janela.getByText('Nenhuma gravação em Videoaulas.')).toBeVisible()
  await janela.getByRole('tab', { name: /Sem categoria/ }).click()
  await cartao.hover()
  await cartao.getByRole('button', { name: /Opções do vídeo/ }).click()
  await janela.getByRole('menuitemradio', { name: 'Videoaulas' }).click()
  await expect(cartao).toHaveCount(0)
  await janela.getByRole('tab', { name: /Videoaulas/ }).click()
  await expect(cartao).toHaveCount(1)
  const org = JSON.parse(readFileSync(join(amb.gravacao, '..', 'organizacao.json'), 'utf8'))
  expect(org.tituloDe['2026-01-15_10-00-00']).toBe('Aula de teste')
  expect(org.categoriaDe['2026-01-15_10-00-00']).toBe(org.categorias[0].id)

  // Excluir
  await cartao.hover()
  await cartao.getByRole('button', { name: /Opções do vídeo/ }).click()
  await janela.getByRole('menuitem', { name: 'Excluir…' }).click()
  await janela.getByRole('button', { name: 'Mover para a Lixeira' }).click()
  await expect(cartao).toHaveCount(0)
  expect(existsSync(amb.gravacao)).toBe(false)
  const depois = JSON.parse(readFileSync(join(amb.gravacao, '..', 'organizacao.json'), 'utf8'))
  expect(depois.categoriaDe).toEqual({})
  expect(depois.categorias).toHaveLength(1)
})

test('oferta do servidor aparece no grátis, com link para lunetaapp.com, e some ao fechar', async () => {
  const { janela, app } = amb
  // Simula o servidor respondendo uma oferta (nos testes não há servidor de verdade).
  await app.evaluate(({ ipcMain }) => {
    ipcMain.removeHandler('oferta:ler')
    ipcMain.handle('oferta:ler', () => ({ id: 'teste', titulo: 'Oferta de teste: Luneta Pro por R$ 10', detalhe: 'Só até 30/11.', url: 'https://lunetaapp.com/comprar?utm_source=app&utm_campaign=black-friday' }))
  })
  await janela.reload()
  const faixa = janela.getByRole('complementary', { name: 'Oferta' })
  await expect(faixa).toContainText('R$ 10')
  await expect(faixa.getByRole('link', { name: 'Ver oferta' })).toHaveAttribute('href', /^https:\/\/lunetaapp\.com\/comprar\?/)
  await faixa.getByRole('button', { name: 'Fechar o aviso da oferta' }).click()
  await expect(faixa).toHaveCount(0)
  await janela.reload()
  await expect(janela.getByRole('heading', { name: /Chegue mais perto/ })).toBeVisible()
  await expect(janela.getByRole('complementary', { name: 'Oferta' })).toHaveCount(0)
})

test('nenhum erro no console durante o uso', async () => {
  // Falhas de rede esperadas (servidor de teste inexistente) não contam.
  const erros = amb.errosConsole.filter((e) => !/127\.0\.0\.1:9|ERR_CONNECTION_REFUSED|Failed to fetch/.test(e))
  expect(erros).toEqual([])
})

test('notas da aula: escreve o roteiro e a opção fica ligada para a gravação', async () => {
  const { janela } = amb
  await janela.locator('button', { hasText: 'Gravações' }).first().click({ timeout: 2000 }).catch(() => {})
  await janela.getByRole('heading', { name: /Chegue mais perto/ }).waitFor()
  await janela.getByRole('button', { name: /Escrever|Editar/ }).click()
  await janela.locator('.campo-notas').fill('1. Abrir a planilha\n2. Mostrar a fórmula')
  await janela.getByRole('button', { name: 'Pronto' }).click()
  await expect(janela.getByText('Aparecem rolando, fora do vídeo')).toBeVisible()
  await expect(janela.getByRole('switch', { name: 'Mostrar as notas durante a gravação' })).toBeChecked()
})
