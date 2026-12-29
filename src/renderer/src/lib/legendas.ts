// Legendas automáticas: agrupa as palavras do Whisper em frases curtas e desenha a legenda
// do instante atual, com o estilo escolhido (fonte, cores, contorno, fundo, animação...).

import type { Corte, Palavra } from '../../../shared/tipos'
import { fontePorId } from './fontes'

export interface Frase {
  inicio: number
  fim: number
  palavras: Palavra[]
}

/** frase: a frase inteira aparece · palavra: uma palavra por vez · revelar: as palavras vão surgindo (karaokê). */
export type ModoLegenda = 'frase' | 'palavra' | 'revelar'
/** caixa: retângulo atrás da frase · pilula: destaque em forma de pílula atrás da palavra falada. */
export type FundoLegenda = 'nenhum' | 'caixa' | 'pilula'
export type Animacao = 'nenhuma' | 'pop' | 'subir'

export interface EstiloLegenda {
  ativo: boolean
  modo: ModoLegenda
  palavrasPorFrase: number
  fonte: string
  tamanho: number // 1 = normal
  posicaoY: number // 0 = topo, 1 = base do quadro
  maiusculas: boolean
  corTexto: string
  destaque: boolean // pinta a palavra que está sendo falada
  corDestaque: string
  contorno: boolean
  corContorno: string
  espessura: number // 1 = normal
  fundo: FundoLegenda
  corFundo: string
  opacidadeFundo: number
  sombra: boolean
  brilho: boolean // brilho neon com a cor de destaque
  animacao: Animacao
  emojis: boolean // emoji automático acima da frase ("dinheiro" → 💰)
  palavrasChave: boolean // pinta números, nomes e palavras de impacto
  corChave: string
}

export const ESTILO_LEGENDA_PADRAO: EstiloLegenda = {
  ativo: true, modo: 'frase', palavrasPorFrase: 4, fonte: 'montserrat', tamanho: 1, posicaoY: 0.82, maiusculas: false,
  corTexto: '#ffffff', destaque: true, corDestaque: '#ffd23f', contorno: true, corContorno: '#000000', espessura: 1,
  fundo: 'nenhum', corFundo: '#000000', opacidadeFundo: 0.6, sombra: true, brilho: false, animacao: 'pop',
  emojis: true, palavrasChave: false, corChave: '#22d3ee'
}

/** Palavra sem acentos, minúscula e só com letras/números, para comparar. */
export function normalizar(texto: string): string {
  return texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9-]/g, '')
}

// Emojis automáticos: a primeira palavra da frase que bate com uma destas expressões.
const EMOJIS: [RegExp, string][] = [
  [/^(dinheiro|grana|lucro|lucros|reais|faturamento|faturar|salario)$/, '💰'],
  [/^(preco|precos|barato|caro|custo|custa|desconto|promocao)$/, '🏷️'],
  [/^(gratis|gratuito|gratuita|presente|bonus)$/, '🎁'],
  [/^(facil|simples|tranquilo)$/, '✅'],
  [/^(certo|correto|perfeito|pronto|feito|conseguiu)$/, '✅'],
  [/^(dificil|complicado|complicada|confuso)$/, '😵'],
  [/^(atencao|cuidado|importante|alerta|aviso)$/, '⚠️'],
  [/^(erro|errado|errada|errou|problema|problemas|bug)$/, '❌'],
  [/^(rapido|rapida|rapidinho|veloz|instantaneo)$/, '⚡'],
  [/^(tempo|minuto|minutos|segundos|hora|horas)$/, '⏱️'],
  [/^(ideia|ideias|dica|dicas|truque|truques|segredo|segredos)$/, '💡'],
  [/^(amor|amo|adoro|apaixonado|favorito|favorita)$/, '❤️'],
  [/^(incrivel|surreal|absurdo|chocante)$/, '🤯'],
  [/^(legal|top|show|demais|maravilhoso|lindo|linda)$/, '🤩'],
  [/^(fogo|bombando|viral|explodiu)$/, '🔥'],
  [/^(crescer|cresceu|aumentar|aumentou|resultado|resultados|sucesso|vendas)$/, '📈'],
  [/^(meta|metas|objetivo|objetivos|foco|alvo)$/, '🎯'],
  [/^(cair|caiu|perder|perdeu|perda|prejuizo)$/, '📉'],
  [/^(clique|clica|clicar|clicando|aperte|aperta|botao|toque)$/, '👆'],
  [/^(link|bio)$/, '🔗'],
  [/^(video|videos|gravar|gravacao|filmar)$/, '🎬'],
  [/^(foto|fotos|imagem|imagens)$/, '🖼️'],
  [/^(pasta|pastas|arquivo|arquivos|documento|documentos)$/, '📁'],
  [/^(email|mensagem|mensagens|whatsapp|chat)$/, '💬'],
  [/^(celular|telefone|app|aplicativo)$/, '📱'],
  [/^(computador|notebook|pc|tela|site)$/, '💻'],
  [/^(olha|olhe|veja|repara|observe)$/, '👀'],
  [/^(pensa|pense|imagina|imagine|pensando)$/, '🤔'],
  [/^(obrigado|obrigada|valeu|gratidao)$/, '🙏'],
  [/^(ola|oi|eai|tchau|bem-vindo|bem-vinda)$/, '👋'],
  [/^(curso|aula|aulas|aprender|estudar|ensinar|ensino)$/, '📚'],
  [/^(inscreva|inscrevase|segue|siga|seguir|ative|sininho)$/, '🔔'],
  [/^(novo|nova|novidade|lancamento|lancou)$/, '✨'],
  [/^(trabalho|empresa|negocio|negocios|empreender)$/, '💼'],
  [/^(cliente|clientes|parceria|parceiro)$/, '🤝'],
  [/^(casa|lar)$/, '🏠'],
  [/^(musica|musicas|som|audio)$/, '🎵'],
  [/^(brasil|brasileiro|brasileira)$/, '🇧🇷'],
  [/^(mundo|global|internacional)$/, '🌎'],
  [/^(seguranca|seguro|protecao|senha)$/, '🔒'],
  [/^(festa|comemorar|parabens)$/, '🎉']
]

export function emojiDe(texto: string): string | null {
  const n = normalizar(texto)
  return EMOJIS.find(([re]) => re.test(n))?.[1] ?? null
}

// Palavras de impacto que ganham a cor de "palavra-chave" (além de números e nomes próprios).
const IMPACTO = /^(gratis|gratuito|segredo|importante|nunca|sempre|melhor|pior|novo|nova|facil|rapido|dinheiro|resultado|resultados|agora|hoje|cuidado|atencao|erro|perfeito|incrivel|unico|exclusivo|garantido|dobro|metade|todos|ninguem|maior|menor|primeiro|ultimo)$/

function ehChave(p: Palavra, i: number, frase: Palavra[], frasesAnteriores: string): boolean {
  if (/\d/.test(p.texto)) return true
  if (IMPACTO.test(normalizar(p.texto))) return true
  // Nome próprio: maiúscula no meio da frase (não depois de ponto).
  const inicioDeSentenca = i === 0 ? /[.!?…]$/.test(frasesAnteriores) || frasesAnteriores === '' : /[.!?…]$/.test(frase[i - 1].texto)
  return !inicioDeSentenca && /^[A-ZÁÉÍÓÚÂÊÔÃÕÇ]/.test(p.texto)
}

/** Estilos prontos, inspirados nos formatos que mais aparecem em Reels, TikTok e YouTube. */
export const ESTILOS_PRONTOS: { id: string; nome: string; estilo: Partial<EstiloLegenda> }[] = [
  { id: 'reels', nome: 'Reels', estilo: {} },
  { id: 'impacto', nome: 'Impacto', estilo: {
    fonte: 'montserrat', maiusculas: true, corDestaque: '#39ff6a', espessura: 1.4, tamanho: 1.1, palavrasPorFrase: 3, animacao: 'pop',
    palavrasChave: true, corChave: '#ffd23f' } },
  { id: 'pilula', nome: 'Pílula', estilo: {
    fonte: 'poppins', contorno: false, fundo: 'pilula', corDestaque: '#ffffff', corFundo: '#7c3aed', opacidadeFundo: 1, sombra: true, animacao: 'pop' } },
  { id: 'classico', nome: 'Clássico', estilo: {
    fonte: 'inter', contorno: false, destaque: false, fundo: 'caixa', opacidadeFundo: 0.7, sombra: false, tamanho: 0.8,
    palavrasPorFrase: 7, animacao: 'nenhuma', posicaoY: 0.86, emojis: false } },
  { id: 'palavra', nome: 'Uma palavra', estilo: {
    modo: 'palavra', fonte: 'anton', maiusculas: true, tamanho: 1.6, corDestaque: '#ffffff', espessura: 1.3, posicaoY: 0.72, animacao: 'pop' } },
  { id: 'karaoke', nome: 'Karaokê', estilo: {
    modo: 'revelar', fonte: 'lilita', corDestaque: '#ff4d8d', espessura: 1.2, tamanho: 1.1, animacao: 'pop' } },
  { id: 'quadrinhos', nome: 'Quadrinhos', estilo: {
    fonte: 'bangers', maiusculas: true, corTexto: '#ffe14d', corDestaque: '#ff4d4d', espessura: 1.5, tamanho: 1.2, animacao: 'pop' } },
  { id: 'neon', nome: 'Neon', estilo: {
    fonte: 'archivo', contorno: false, brilho: true, corDestaque: '#22d3ee', sombra: false, maiusculas: true, animacao: 'subir' } },
  { id: 'minimal', nome: 'Minimal', estilo: {
    fonte: 'inter', contorno: false, destaque: false, sombra: true, tamanho: 0.75, palavrasPorFrase: 6, animacao: 'subir', posicaoY: 0.88,
    emojis: false } },
  { id: 'cinema', nome: 'Cinema', estilo: {
    fonte: 'bebas', maiusculas: true, contorno: false, destaque: false, sombra: true, tamanho: 1.15, palavrasPorFrase: 5, animacao: 'subir',
    emojis: false } }
]

export function aplicarEstiloPronto(id: string, atual: EstiloLegenda): EstiloLegenda {
  const pronto = ESTILOS_PRONTOS.find((e) => e.id === id)
  return { ...ESTILO_LEGENDA_PADRAO, ...pronto?.estilo, ativo: atual.ativo }
}

const PAUSA = 0.6 // silêncio (s) que força começar outra frase

/** Junta palavras em frases (quebra em pontuação, pausas e no limite de palavras). */
export function agruparFrases(palavras: Palavra[], maxPalavras = 4): Frase[] {
  const maxLetras = maxPalavras * 7
  const frases: Frase[] = []
  let atual: Palavra[] = []
  const fechar = (): void => {
    if (atual.length) frases.push({ inicio: atual[0].inicio, fim: atual.at(-1)!.fim, palavras: atual })
    atual = []
  }
  for (const p of palavras) {
    const anterior = atual.at(-1)
    const letras = atual.reduce((n, a) => n + a.texto.length + 1, 0) + p.texto.length
    if (anterior && (p.inicio - anterior.fim > PAUSA || atual.length >= maxPalavras || (maxPalavras > 1 && letras > maxLetras))) fechar()
    atual.push(p)
    if (/[.!?…]$/.test(p.texto) || (/[,;:]$/.test(p.texto) && atual.length >= 2)) fechar()
  }
  fechar()
  return frases
}

/** Frases conforme o modo: no modo "palavra", cada palavra é uma frase. */
export function frasesDoEstilo(palavras: Palavra[], estilo: EstiloLegenda): Frase[] {
  return agruparFrases(palavras, estilo.modo === 'palavra' ? 1 : estilo.palavrasPorFrase)
}

/** Troca o texto de uma frase, redistribuindo o tempo entre as novas palavras. */
export function editarFrase(palavras: Palavra[], frase: Frase, novoTexto: string): Palavra[] {
  const novas = novoTexto.trim().split(/\s+/).filter(Boolean)
  const dur = (frase.fim - frase.inicio) / Math.max(1, novas.length)
  const substitutas = novas.map((texto, i) => ({ inicio: frase.inicio + i * dur, fim: frase.inicio + (i + 1) * dur, texto }))
  const primeira = palavras.indexOf(frase.palavras[0])
  const resto = palavras.filter((p) => !frase.palavras.includes(p))
  resto.splice(primeira, 0, ...substitutas)
  return resto
}

function tempoSrt(s: number): string {
  const ms = Math.max(0, Math.round(s * 1000))
  const h = Math.floor(ms / 3_600_000), m = Math.floor((ms % 3_600_000) / 60_000)
  const seg = Math.floor((ms % 60_000) / 1000), r = ms % 1000
  const d = (n: number, t = 2): string => String(n).padStart(t, '0')
  return `${d(h)}:${d(m)}:${d(seg)},${d(r, 3)}`
}

/**
 * Arquivo .srt das frases que aparecem no vídeo exportado. `paraSaida` converte o tempo da
 * gravação no tempo do vídeo final (descontando o corte e os silêncios removidos).
 */
export function gerarSrt(frases: Frase[], corte: Corte, paraSaida: (t: number) => number, removida: (t: number) => boolean): string {
  return frases
    .filter((f) => f.fim > corte.inicio && f.inicio < corte.fim)
    .map((f) => ({ ...f, palavras: f.palavras.filter((p) => !removida((p.inicio + p.fim) / 2)) }))
    .filter((f) => f.palavras.length)
    .map((f, i) => {
      const texto = f.palavras.map((p) => p.texto).join(' ')
      const ini = paraSaida(Math.max(f.palavras[0].inicio, corte.inicio))
      const fim = paraSaida(Math.min(f.palavras.at(-1)!.fim, corte.fim))
      return `${i + 1}\n${tempoSrt(ini)} --> ${tempoSrt(Math.max(fim, ini + 0.3))}\n${texto}\n`
    })
    .join('\n')
}

export function fraseNoTempo(frases: Frase[], t: number): Frase | null {
  // Segura a frase 0,2 s depois da última palavra, para dar tempo de ler.
  return frases.find((f) => t >= f.inicio && t <= f.fim + 0.2) ?? null
}

const comAlfa = (hex: string, a: number): string => {
  const n = parseInt(hex.slice(1), 16)
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`
}
const suave = (x: number): number => 1 - (1 - Math.min(Math.max(x, 0), 1)) ** 3

/** Desenha a legenda do instante `t` no quadro final (outW × outH). */
export function desenharLegenda(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  frases: Frase[],
  e: EstiloLegenda,
  t: number,
  outW: number,
  outH: number
): void {
  if (!e.ativo) return
  const frase = fraseNoTempo(frases, t)
  if (!frase) return
  const anterior = frases[frases.indexOf(frase) - 1]
  const textoAnterior = anterior ? anterior.palavras.at(-1)!.texto : ''

  const fonte = fontePorId(e.fonte)
  const vertical = outH > outW
  const u = Math.min(outW, outH) / 1080
  let tamanho = (vertical ? 76 : 58) * u * e.tamanho * fonte.escala
  const palavras = e.modo === 'revelar' ? frase.palavras.filter((p) => p.inicio <= t + 0.02) : frase.palavras
  if (!palavras.length) return
  const textos = palavras.map((p) => (e.maiusculas ? p.texto.toLocaleUpperCase('pt-BR') : p.texto))
  const css = (px: number): string => `${fonte.peso} ${px}px "${fonte.familia}", "Segoe UI", sans-serif`

  // Monta as linhas (até 2); se ainda não couber, diminui a fonte.
  const larguraMax = outW * 0.86
  let larguras: number[] = []
  let linhas: number[][] = []
  let espaco = 0
  for (let tentativa = 0; tentativa < 6; tentativa++) {
    ctx.font = css(tamanho)
    espaco = tamanho * 0.26
    larguras = textos.map((s) => ctx.measureText(s).width)
    linhas = [[]]
    let usada = 0
    larguras.forEach((w, i) => {
      if (linhas.at(-1)!.length && usada + espaco + w > larguraMax) { linhas.push([]); usada = 0 }
      usada += (linhas.at(-1)!.length ? espaco : 0) + w
      linhas.at(-1)!.push(i)
    })
    if (linhas.length <= 2 && Math.max(...larguras) <= larguraMax) break
    tamanho *= 0.88
  }

  const alturaLinha = tamanho * 1.18
  const larguraLinha = (l: number[]): number => l.reduce((s, i) => s + larguras[i], 0) + espaco * (l.length - 1)
  const yCentro = outH * e.posicaoY
  const yTopo = yCentro - (alturaLinha * linhas.length) / 2

  // Animação de entrada da frase.
  const entrada = suave((t - frase.inicio) / 0.18)
  ctx.save()
  if (e.animacao === 'subir') {
    ctx.globalAlpha = entrada
    ctx.translate(0, (1 - entrada) * tamanho * 0.5)
  }
  ctx.textBaseline = 'middle'
  ctx.lineJoin = 'round'
  const padX = tamanho * 0.32, padY = tamanho * 0.14

  // Fundo em caixa atrás de cada linha.
  if (e.fundo === 'caixa') {
    ctx.fillStyle = comAlfa(e.corFundo, e.opacidadeFundo)
    linhas.forEach((l, n) => {
      const w = larguraLinha(l)
      ctx.beginPath()
      ctx.roundRect((outW - w) / 2 - padX, yTopo + n * alturaLinha + padY * 0.2, w + padX * 2, alturaLinha - padY * 0.4, tamanho * 0.18)
      ctx.fill()
    })
  }

  linhas.forEach((l, n) => {
    let x = (outW - larguraLinha(l)) / 2
    const y = yTopo + n * alturaLinha + alturaLinha / 2
    for (const i of l) {
      const p = palavras[i]
      const falando = t >= p.inicio && t < p.fim + 0.05
      const realce = e.destaque && falando
      let escala = 1
      if (e.animacao === 'pop') {
        if (falando) escala = 1 + 0.14 * (1 - suave((t - p.inicio) / 0.2)) + 0.04
        else if (e.modo !== 'frase' && t - p.inicio < 0.2) escala = 0.7 + 0.3 * suave((t - p.inicio) / 0.2)
      }
      ctx.save()
      ctx.translate(x + larguras[i] / 2, y)
      ctx.scale(escala, escala)
      const xi = -larguras[i] / 2

      if (e.fundo === 'pilula' && falando) {
        ctx.fillStyle = comAlfa(e.corFundo, e.opacidadeFundo)
        ctx.beginPath()
        ctx.roundRect(xi - padX * 0.6, -alturaLinha / 2 + padY * 0.4, larguras[i] + padX * 1.2, alturaLinha - padY * 0.8, tamanho * 0.22)
        ctx.fill()
      }
      if (e.contorno) {
        ctx.lineWidth = tamanho * 0.16 * e.espessura
        ctx.strokeStyle = e.corContorno
        if (e.sombra) { ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = tamanho * 0.25; ctx.shadowOffsetY = tamanho * 0.06 }
        ctx.strokeText(textos[i], xi, 0)
        ctx.shadowColor = 'transparent'
      }
      const chave = e.palavrasChave && ehChave(p, frase.palavras.indexOf(p), frase.palavras, textoAnterior)
      const cor = realce ? e.corDestaque : chave ? e.corChave : e.corTexto
      if (e.brilho) { ctx.shadowColor = e.corDestaque; ctx.shadowBlur = tamanho * (realce ? 0.9 : 0.45) }
      else if (e.sombra && !e.contorno) { ctx.shadowColor = 'rgba(0,0,0,0.65)'; ctx.shadowBlur = tamanho * 0.2; ctx.shadowOffsetY = tamanho * 0.05 }
      ctx.fillStyle = cor
      ctx.fillText(textos[i], xi, 0)
      ctx.restore()
      x += larguras[i] + espaco
    }
  })

  // Emoji automático acima da frase, surgindo com "pop" quando a palavra é falada.
  if (e.emojis) {
    const comEmoji = palavras.find((p) => p.inicio <= t + 0.02 && emojiDe(p.texto))
    if (comEmoji) {
      const tam = tamanho * 1.25
      const s = 0.4 + 0.6 * suave((t - comEmoji.inicio) / 0.22) + 0.12 * Math.sin(Math.min(1, (t - comEmoji.inicio) / 0.3) * Math.PI)
      ctx.save()
      ctx.translate(outW / 2, yTopo - tam * 0.62)
      ctx.scale(s, s)
      ctx.font = `${tam}px "Segoe UI Emoji", "Noto Color Emoji", sans-serif`
      ctx.textAlign = 'center'
      ctx.shadowColor = 'rgba(0,0,0,0.35)'
      ctx.shadowBlur = tam * 0.2
      ctx.fillText(emojiDe(comEmoji.texto)!, 0, 0)
      ctx.restore()
    }
  }
  ctx.restore()
}
