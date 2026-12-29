import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, ChevronDown, ChevronUp, FolderOpen, Merge, MoreHorizontal, Pencil, Play, Plus, Tag, Trash2, X } from './Icones'
import type { Organizacao, ProgressoJuntar, ResumoGravacao } from '../../../shared/tipos'
import { juntarEdicoes } from '../lib/juntarEdicao'
import { Logo } from './BarraTitulo'
import { SEM, TODAS, lembrarFiltro, lerFiltro } from '../lib/organizacao'

// As gravações na tela inicial, organizadas em categorias que a própria pessoa cria.
// "Todas" e "Sem categoria" são filtros fixos; o filtro escolhido é lembrado.

const VAZIA: Organizacao = { categorias: [], categoriaDe: {}, tituloDe: {} }
const novoId = (): string => Math.random().toString(36).slice(2, 10)

function formatarData(iso: string): string {
  const d = new Date(iso)
  const hoje = new Date()
  const ontem = new Date(hoje.getTime() - 86_400_000)
  const hora = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
  if (d.toDateString() === hoje.toDateString()) return `Hoje, ${hora}`
  if (d.toDateString() === ontem.toDateString()) return `Ontem, ${hora}`
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' }) + `, ${hora}`
}

function formatarDuracao(seg: number | null): string {
  if (seg === null) return '—'
  const s = Math.round(seg)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/** Janela de confirmação/edição no estilo das outras do app. Esc ou clique fora fecham. */
function Dialogo({ titulo, children, aoFechar, classe = '', preso = false, voltarFoco }: {
  titulo: string; children: React.ReactNode; aoFechar: () => void; classe?: string
  /** Não fecha por Esc, clique fora nem X (algo em andamento que só o botão Cancelar interrompe). */
  preso?: boolean
  /** Para onde o foco vai ao fechar, se quem abriu a janela não existe mais (ex.: a barra de baixo). */
  voltarFoco?: () => HTMLElement | null
}): React.JSX.Element {
  const caixa = useRef<HTMLDivElement>(null)
  // Guardado na 1ª renderização, antes do autoFocus de dentro da janela tirar o foco de quem a abriu.
  const [focoAntes] = useState(() => document.activeElement as HTMLElement | null)
  const voltar = useRef(voltarFoco)
  voltar.current = voltarFoco
  useEffect(() => {
    if (preso) return
    const esc = (e: KeyboardEvent): void => { if (e.key === 'Escape') aoFechar() }
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [aoFechar, preso])
  // O teclado fica na janela: o resto do app vira inerte, o Tab dá a volta dentro dela, o foco entra
  // nela se o botão focado sumir (ex.: Juntar → andamento) e, ao fechar, volta para onde estava.
  useEffect(() => {
    const raiz = document.getElementById('root')
    raiz?.setAttribute('inert', '')
    const tab = (e: KeyboardEvent): void => {
      if (e.key !== 'Tab' || !caixa.current) return
      const focaveis = [...caixa.current.querySelectorAll<HTMLElement>('button:not(:disabled), input, [tabindex]:not([tabindex="-1"])')]
      if (!focaveis.length) return
      const i = focaveis.indexOf(document.activeElement as HTMLElement)
      if (e.shiftKey && i <= 0) { e.preventDefault(); focaveis.at(-1)!.focus() }
      else if (!e.shiftKey && (i === -1 || i === focaveis.length - 1)) { e.preventDefault(); focaveis[0].focus() }
    }
    window.addEventListener('keydown', tab)
    if (!caixa.current?.contains(document.activeElement)) caixa.current?.focus()
    return () => {
      window.removeEventListener('keydown', tab)
      raiz?.removeAttribute('inert')
      if (focoAntes?.isConnected) { focoAntes.focus(); return }
      // Quem abriu sumiu junto (a barra de baixo some com a janela aberta): espera ela voltar.
      requestAnimationFrame(() => voltar.current?.()?.focus())
    }
  }, [focoAntes])
  // No body (portal): a tela inicial tem um transform da animação de entrada, que prendia o fundo escuro nela.
  return createPortal(
    <div className="fundo-modal" onMouseDown={(e) => { if (!preso && e.target === e.currentTarget) aoFechar() }}>
      <div ref={caixa} tabIndex={-1} className={'modal-licenca modal-pequeno ' + classe} role="dialog" aria-modal="true" aria-label={titulo}>
        {!preso && <button className="botao-icone fechar-modal" onClick={aoFechar} aria-label="Fechar"><X size={16} /></button>}
        <h2>{titulo}</h2>
        {children}
      </div>
    </div>,
    document.body
  )
}

type Acao =
  | { tipo: 'apagar'; g: ResumoGravacao }
  | { tipo: 'renomear'; g: ResumoGravacao }
  | { tipo: 'nova-categoria'; mover?: ResumoGravacao }
  | { tipo: 'renomear-categoria'; id: string }
  | { tipo: 'apagar-categoria'; id: string }

interface Props {
  aoAbrir: (pasta: string) => void
  aoErro: (msg: string) => void
}

export default function Biblioteca({ aoAbrir, aoErro }: Props): React.JSX.Element {
  const [gravacoes, setGravacoes] = useState<ResumoGravacao[] | null>(null)
  const [org, setOrg] = useState<Organizacao>(VAZIA)
  const [filtroBruto, setFiltroBruto] = useState(lerFiltro)
  const [menu, setMenu] = useState<string | null>(null)
  const [acao, setAcao] = useState<Acao | null>(null)
  const [texto, setTexto] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [soltarEm, setSoltarEm] = useState<string | null>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const [menuAcima, setMenuAcima] = useState(false)
  // Juntar gravações: no modo de escolha, clicar num cartão marca (ou desmarca) e o número dele é a
  // ordem em que entra no vídeo. Depois uma janela confere a ordem e mostra o andamento.
  const [escolhendo, setEscolhendo] = useState(false)
  const [escolhidas, setEscolhidas] = useState<string[]>([])
  const [juntar, setJuntar] = useState<{ ordem: string[]; progresso: ProgressoJuntar | null; erro: string | null } | null>(null)

  // Perto do pé da janela, o menu abre para cima do botão em vez de passar da borda.
  useLayoutEffect(() => {
    if (!menu || !menuRef.current) { setMenuAcima(false); return }
    const r = menuRef.current.getBoundingClientRect()
    if (r.bottom > window.innerHeight - 12) setMenuAcima(true)
  }, [menu])

  useEffect(() => {
    window.api.listarGravacoes().then(setGravacoes)
    window.api.organizacao.ler().then(setOrg).catch(() => {})
    // Gravação interrompida recuperada ao abrir: entra na lista quando fica pronta.
    window.api.gravacoesRecuperadas().then((l) => { if (l.length) void window.api.listarGravacoes().then(setGravacoes) }).catch(() => {})
  }, [])

  // Menu do cartão: fecha ao clicar fora ou apertar Esc.
  useEffect(() => {
    if (!menu) return
    const fora = (e: PointerEvent): void => { if (!menuRef.current?.contains(e.target as Node)) setMenu(null) }
    const esc = (e: KeyboardEvent): void => { if (e.key === 'Escape') setMenu(null) }
    window.addEventListener('pointerdown', fora)
    window.addEventListener('keydown', esc)
    return () => { window.removeEventListener('pointerdown', fora); window.removeEventListener('keydown', esc) }
  }, [menu])

  const filtro = filtroBruto === TODAS || filtroBruto === SEM || org.categorias.some((c) => c.id === filtroBruto) ? filtroBruto : TODAS
  const filtrar = (f: string): void => { setFiltroBruto(f); lembrarFiltro(f) }
  const categoriaDe = (g: ResumoGravacao): string | null => org.categoriaDe[g.nome] ?? null
  const titulo = (g: ResumoGravacao): string | null => org.tituloDe[g.nome] ?? null

  /** Atualiza a tela na hora e grava; se falhar, volta ao que está salvo. */
  function salvar(nova: Organizacao): void {
    setOrg(nova)
    window.api.organizacao.salvar(nova).then(setOrg).catch(() => {
      aoErro('Não consegui salvar a organização das gravações.')
      window.api.organizacao.ler().then(setOrg).catch(() => {})
    })
  }

  function mover(g: ResumoGravacao, id: string | null): void {
    const categoriaDe = { ...org.categoriaDe }
    if (id) categoriaDe[g.nome] = id
    else delete categoriaDe[g.nome]
    salvar({ ...org, categoriaDe })
    setMenu(null)
  }

  function abrirAcao(a: Acao, valor = ''): void {
    setMenu(null)
    setTexto(valor)
    setAcao(a)
  }

  async function confirmar(): Promise<void> {
    if (!acao) return
    const nome = texto.replace(/\s+/g, ' ').trim()
    if (acao.tipo === 'apagar') {
      setOcupado(true)
      try {
        await window.api.apagarGravacao(acao.g.pasta)
        setGravacoes((l) => l?.filter((x) => x.pasta !== acao.g.pasta) ?? null)
        setOrg(await window.api.organizacao.ler())
        setAcao(null)
      } catch (e) {
        aoErro((e as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, ''))
      } finally {
        setOcupado(false)
      }
      return
    }
    if (acao.tipo === 'renomear') {
      const tituloDe = { ...org.tituloDe }
      if (nome) tituloDe[acao.g.nome] = nome
      else delete tituloDe[acao.g.nome]
      salvar({ ...org, tituloDe })
    } else if (acao.tipo === 'nova-categoria') {
      if (!nome) return
      const id = novoId()
      const categoriaDe = acao.mover ? { ...org.categoriaDe, [acao.mover.nome]: id } : org.categoriaDe
      salvar({ ...org, categorias: [...org.categorias, { id, nome }], categoriaDe })
      if (!acao.mover) filtrar(id)
    } else if (acao.tipo === 'renomear-categoria') {
      if (!nome) return
      salvar({ ...org, categorias: org.categorias.map((c) => (c.id === acao.id ? { ...c, nome } : c)) })
    } else if (acao.tipo === 'apagar-categoria') {
      const categoriaDe = Object.fromEntries(Object.entries(org.categoriaDe).filter(([, id]) => id !== acao.id))
      salvar({ ...org, categorias: org.categorias.filter((c) => c.id !== acao.id), categoriaDe })
      filtrar(TODAS)
    }
    setAcao(null)
  }

  function comecarAEscolher(primeira?: ResumoGravacao): void {
    setMenu(null)
    setEscolhendo(true)
    setEscolhidas(primeira ? [primeira.pasta] : [])
  }
  function pararDeEscolher(): void {
    setEscolhendo(false)
    setEscolhidas([])
  }
  const alternarEscolha = (g: ResumoGravacao): void =>
    setEscolhidas((l) => (l.includes(g.pasta) ? l.filter((p) => p !== g.pasta) : [...l, g.pasta]))

  // Esc sai do modo de escolha (se não houver menu nem janela aberta por cima).
  useEffect(() => {
    if (!escolhendo || juntar || acao || menu) return
    const esc = (e: KeyboardEvent): void => { if (e.key === 'Escape') pararDeEscolher() }
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [escolhendo, juntar, acao, menu])

  function moverNaOrdem(i: number, passo: -1 | 1): void {
    setJuntar((j) => {
      if (!j) return j
      const ordem = [...j.ordem]
      const k = i + passo
      if (k < 0 || k >= ordem.length) return j
      ;[ordem[i], ordem[k]] = [ordem[k], ordem[i]]
      return { ...j, ordem }
    })
  }

  async function juntarAgora(): Promise<void> {
    if (!juntar || juntar.progresso) return
    const ordem = juntar.ordem
    setJuntar({ ordem, progresso: { etapa: 'Começando…', fracao: null }, erro: null })
    let pendente: string | null = null
    try {
      const r = await window.api.juntarGravacoes(ordem, (p) => setJuntar((j) => (j ? { ...j, progresso: p } : j)))
      pendente = r.pasta
      // A edição de cada parte (cortes, textos, zooms...) entra na gravação nova, cada uma no seu lugar.
      // Ela é gravada junto com o projeto: a gravação nunca aparece sem as áreas ocultas e os cortes.
      setJuntar((j) => (j ? { ...j, progresso: { etapa: 'Terminando…', fracao: null } } : j))
      await window.api.concluirJuntar(r.pasta, juntarEdicoes(r.partes))
      pendente = null
      // A nova entra na categoria da 1ª parte, com um nome que diz de onde veio.
      const nova = r.pasta.split(/[\\/]/).pop()!
      const primeira = lista.find((g) => g.pasta === ordem[0])
      const t1 = primeira && titulo(primeira)
      const atualOrg = await window.api.organizacao.ler().catch(() => org)
      const cat = primeira ? atualOrg.categoriaDe[primeira.nome] : undefined
      salvar({
        ...atualOrg,
        tituloDe: { ...atualOrg.tituloDe, [nova]: (t1 ? `${t1} (juntas)` : `${ordem.length} gravações juntas`).slice(0, 80) },
        categoriaDe: cat ? { ...atualOrg.categoriaDe, [nova]: cat } : atualOrg.categoriaDe
      })
      setJuntar(null)
      pararDeEscolher()
      void window.api.listarGravacoes().then(setGravacoes)
      aoAbrir(r.pasta)
    } catch (e) {
      if (pendente) void window.api.descartarJuntar(pendente).catch(() => {})
      const msg = (e as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
      if (/^Cancelado\.?$/.test(msg)) setJuntar((j) => (j ? { ...j, progresso: null } : j))
      else setJuntar((j) => (j ? { ...j, progresso: null, erro: msg } : j))
    }
  }

  const lista = gravacoes ?? []
  const somaDuracao = (pastas: string[]): number => pastas.reduce((s, p) => s + (lista.find((g) => g.pasta === p)?.duracaoSeg ?? 0), 0)
  const visiveis = lista.filter((g) => filtro === TODAS || (filtro === SEM ? !categoriaDe(g) : categoriaDe(g) === filtro))
  const contar = (f: string): number => lista.filter((g) => (f === SEM ? !categoriaDe(g) : categoriaDe(g) === f)).length
  const atual = org.categorias.find((c) => c.id === filtro)
  const nomeCategoria = (id: string): string => org.categorias.find((c) => c.id === id)?.nome ?? ''

  // Arrastar um cartão para uma categoria = mover para ela.
  const alvoSoltar = (id: string | null): React.HTMLAttributes<HTMLButtonElement> => ({
    onDragOver: (e) => { if (e.dataTransfer.types.includes('luneta/gravacao')) { e.preventDefault(); setSoltarEm(id ?? SEM) } },
    onDragLeave: () => setSoltarEm(null),
    onDrop: (e) => {
      e.preventDefault()
      setSoltarEm(null)
      const g = lista.find((x) => x.pasta === e.dataTransfer.getData('luneta/gravacao'))
      if (g) mover(g, id)
    }
  })

  const chip = (id: string, nome: string, n: number, soltar?: string | null): React.JSX.Element => (
    <button key={id} role="tab" aria-selected={filtro === id} className={'chip-categoria' + (soltarEm === id ? ' soltar' : '')}
      onClick={() => filtrar(id)} {...(soltar !== undefined ? alvoSoltar(soltar) : {})}>
      {nome}<span className="contagem">{n}</span>
    </button>
  )

  return (
    <section className={'recentes' + (escolhendo ? ' escolhendo' : '')} aria-labelledby="titulo-recentes">
      <div className="cabeca-recentes">
        <h2 id="titulo-recentes" className="rotulo-secao">Gravações</h2>
        <div className="acoes-recentes">
          {atual && !escolhendo && (
            <div className="acoes-categoria">
              <button className="botao-icone" title="Renomear categoria" aria-label={`Renomear a categoria ${atual.nome}`}
                onClick={() => abrirAcao({ tipo: 'renomear-categoria', id: atual.id }, atual.nome)}><Pencil size={14} /></button>
              <button className="botao-icone" title="Excluir categoria" aria-label={`Excluir a categoria ${atual.nome}`}
                onClick={() => abrirAcao({ tipo: 'apagar-categoria', id: atual.id })}><Trash2 size={14} /></button>
            </div>
          )}
          {lista.length >= 2 && !escolhendo && (
            <button className="botao-fantasma pequeno" onClick={() => comecarAEscolher()}
              title="Escolha duas ou mais gravações para virarem um vídeo só">
              <Merge size={14} /> Juntar gravações
            </button>
          )}
        </div>
      </div>
      {escolhendo && (
        <p className="dica-escolha" aria-live="polite">
          Clique nas gravações <strong>na ordem</strong> em que devem entrar no vídeo. Clique de novo para tirar.
        </p>
      )}

      {gravacoes !== null && gravacoes.length > 0 && (
        <div className="categorias" role="tablist" aria-label="Categorias">
          {chip(TODAS, 'Todas', lista.length)}
          {org.categorias.map((c) => chip(c.id, c.nome, contar(c.id), c.id))}
          {org.categorias.length > 0 && chip(SEM, 'Sem categoria', contar(SEM), null)}
          <button className="chip-categoria chip-nova" onClick={() => abrirAcao({ tipo: 'nova-categoria' })}>
            <Plus size={13} /> Nova categoria
          </button>
        </div>
      )}

      {gravacoes === null ? null : gravacoes.length === 0 ? (
        <div className="vazio">
          <Logo tamanho={32} />
          <p>Suas gravações vão aparecer aqui.</p>
        </div>
      ) : visiveis.length === 0 ? (
        <div className="vazio vazio-categoria">
          <Tag size={22} />
          <p>{filtro === SEM ? 'Todas as gravações já têm categoria.' : `Nenhuma gravação em ${atual?.nome ?? 'esta categoria'}.`}</p>
          <span>Arraste um vídeo até a categoria, ou use o botão ⋯ do vídeo.</span>
        </div>
      ) : (
        <ul className="grade">
          {visiveis.map((g) => {
            const t = titulo(g)
            const cat = categoriaDe(g)
            const ordem = escolhidas.indexOf(g.pasta) + 1
            return (
              <li key={g.pasta} className={'item-gravacao' + (escolhendo ? ' escolhendo' : '') + (ordem ? ' escolhida' : '')} draggable={!escolhendo}
                onDragStart={(e) => { e.dataTransfer.setData('luneta/gravacao', g.pasta); e.dataTransfer.effectAllowed = 'move' }}>
                <button className="cartao-video vidro" onClick={() => (escolhendo ? alternarEscolha(g) : aoAbrir(g.pasta))}
                  aria-pressed={escolhendo ? ordem > 0 : undefined}
                  aria-label={escolhendo ? `${t ?? formatarData(g.criadoEm)}${ordem ? `, parte ${ordem}` : ''}` : undefined}>
                  <span className="capa">
                    {g.miniatura ? <img src={g.miniatura} alt="" draggable={false} /> : <span className="capa-vazia" />}
                    {escolhendo
                      ? <span className="marca-ordem" aria-hidden>{ordem || ''}</span>
                      : <span className="capa-play" aria-hidden><Play size={18} fill="currentColor" /></span>}
                    <span className="duracao">{formatarDuracao(g.duracaoSeg)}</span>
                  </span>
                  <span className="cartao-rodape">
                    <span className="cartao-titulo">{t ?? formatarData(g.criadoEm)}</span>
                    {g.exportado && <span className="selo">Exportado</span>}
                  </span>
                  {(t || (filtro === TODAS && cat)) && (
                    <span className="cartao-sub">
                      {t && formatarData(g.criadoEm)}
                      {t && filtro === TODAS && cat && ' · '}
                      {filtro === TODAS && cat && nomeCategoria(cat)}
                    </span>
                  )}
                </button>
                {!escolhendo && <button className="botao-icone mais-cartao" aria-label={`Opções do vídeo ${t ?? formatarData(g.criadoEm)}`}
                  aria-haspopup="menu" aria-expanded={menu === g.pasta} onClick={() => { setMenuAcima(false); setMenu(menu === g.pasta ? null : g.pasta) }}>
                  <MoreHorizontal size={16} />
                </button>}
                {menu === g.pasta && !escolhendo && (
                  <div className={'menu-cartao vidro' + (menuAcima ? ' acima' : '')} role="menu" ref={menuRef}>
                    <button role="menuitem" onClick={() => abrirAcao({ tipo: 'renomear', g }, t ?? '')}><Pencil size={14} /> Renomear</button>
                    <span className="menu-rotulo">Mover para</span>
                    {org.categorias.map((c) => (
                      <button key={c.id} role="menuitemradio" aria-checked={cat === c.id} onClick={() => mover(g, c.id)}>
                        <span className="menu-marca">{cat === c.id && <Check size={13} />}</span>{c.nome}
                      </button>
                    ))}
                    {org.categorias.length > 0 && (
                      <button role="menuitemradio" aria-checked={!cat} onClick={() => mover(g, null)}>
                        <span className="menu-marca">{!cat && <Check size={13} />}</span>Sem categoria
                      </button>
                    )}
                    <button role="menuitem" onClick={() => abrirAcao({ tipo: 'nova-categoria', mover: g })}><Plus size={14} /> Nova categoria…</button>
                    <hr />
                    {lista.length >= 2 && <button role="menuitem" onClick={() => comecarAEscolher(g)}><Merge size={14} /> Juntar com outras…</button>}
                    <button role="menuitem" onClick={() => { setMenu(null); void window.api.mostrarArquivo(g.pasta) }}><FolderOpen size={14} /> Mostrar na pasta</button>
                    <button role="menuitem" className="perigo" onClick={() => abrirAcao({ tipo: 'apagar', g })}><Trash2 size={14} /> Excluir…</button>
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}

      {escolhendo && !juntar && createPortal(
        <div className="barra-juntar" role="region" aria-label="Juntar gravações">
          <span className="barra-juntar-texto">
            {escolhidas.length === 0 ? 'Escolha pelo menos duas gravações'
              : <>{escolhidas.length} {escolhidas.length === 1 ? 'gravação' : 'gravações'}<span className="barra-juntar-tempo"> · {formatarDuracao(somaDuracao(escolhidas))}</span></>}
          </span>
          <button className="botao-fantasma" onClick={pararDeEscolher}>Cancelar</button>
          <button className="botao-brilho" disabled={escolhidas.length < 2}
            onClick={() => setJuntar({ ordem: escolhidas.filter((p) => lista.some((g) => g.pasta === p)), progresso: null, erro: null })}>
            <Merge size={15} /> Juntar
          </button>
        </div>,
        document.body
      )}

      {juntar && (
        <Dialogo titulo="Juntar num vídeo só" classe="modal-juntar" preso={!!juntar.progresso} aoFechar={() => setJuntar(null)}
          voltarFoco={() => document.querySelector<HTMLElement>('.barra-juntar .botao-brilho')}>
          {juntar.progresso ? (
            <div className="andamento-juntar" aria-live="polite">
              <p className="texto-dialogo">{juntar.progresso.etapa}</p>
              <div className={'barra-progresso' + (juntar.progresso.fracao === null ? ' indefinida' : '')} role="progressbar"
                aria-valuemin={0} aria-valuemax={100} aria-valuenow={juntar.progresso.fracao === null ? undefined : Math.round(juntar.progresso.fracao * 100)}>
                <span style={juntar.progresso.fracao === null ? undefined : { width: `${Math.round(juntar.progresso.fracao * 100)}%` }} />
              </div>
              <span className="dica-dialogo">As gravações originais não mudam. Gravações longas levam alguns minutos.</span>
              <div className="botoes-dialogo">
                <button className="botao-fantasma" autoFocus onClick={() => void window.api.cancelarJuntar()}>Cancelar</button>
              </div>
            </div>
          ) : (
            <>
              <p className="texto-dialogo">
                Vira uma gravação nova, com as partes nesta ordem. As originais continuam como estão, e o que você já editou em cada uma vem junto.
              </p>
              <ol className="ordem-juntar">
                {juntar.ordem.map((pasta, i) => {
                  const g = lista.find((x) => x.pasta === pasta)
                  if (!g) return null
                  const nome = titulo(g) ?? formatarData(g.criadoEm)
                  return (
                    <li key={pasta}>
                      <span className="ordem-numero">{i + 1}</span>
                      <span className="ordem-capa">{g.miniatura && <img src={g.miniatura} alt="" />}</span>
                      <span className="ordem-nome">{nome}</span>
                      <span className="ordem-tempo">{formatarDuracao(g.duracaoSeg)}</span>
                      <span className="ordem-setas">
                        <button className="botao-icone" disabled={i === 0} onClick={() => moverNaOrdem(i, -1)} aria-label={`Subir ${nome}`}><ChevronUp size={15} /></button>
                        <button className="botao-icone" disabled={i === juntar.ordem.length - 1} onClick={() => moverNaOrdem(i, 1)} aria-label={`Descer ${nome}`}><ChevronDown size={15} /></button>
                      </span>
                    </li>
                  )
                })}
              </ol>
              <span className="dica-dialogo ordem-total">Vídeo final: <strong>{formatarDuracao(somaDuracao(juntar.ordem))}</strong></span>
              {juntar.erro && <p className="erro-dialogo" role="alert">{juntar.erro}</p>}
              <div className="botoes-dialogo">
                <button className="botao-fantasma" onClick={() => setJuntar(null)}>Voltar</button>
                <button className="botao-brilho" autoFocus onClick={() => void juntarAgora()}><Merge size={15} /> Juntar {juntar.ordem.length} gravações</button>
              </div>
            </>
          )}
        </Dialogo>
      )}

      {acao && (acao.tipo === 'apagar' ? (
        <Dialogo titulo="Excluir esta gravação?" aoFechar={() => !ocupado && setAcao(null)}>
          <p className="texto-dialogo">
            <strong>{titulo(acao.g) ?? formatarData(acao.g.criadoEm)}</strong> vai para a Lixeira do Windows, com a edição e os vídeos exportados.
            Se mudar de ideia, dá para restaurar de lá.
            {acao.g.temLink && <> O <strong>link de compartilhamento</strong> deste vídeo será apagado e deixa de funcionar.</>}
          </p>
          <div className="botoes-dialogo">
            <button className="botao-fantasma" onClick={() => setAcao(null)} disabled={ocupado}>Cancelar</button>
            <button className="botao-perigo" onClick={confirmar} disabled={ocupado}><Trash2 size={14} /> {ocupado ? 'Excluindo…' : 'Mover para a Lixeira'}</button>
          </div>
        </Dialogo>
      ) : acao.tipo === 'apagar-categoria' ? (
        <Dialogo titulo={`Excluir a categoria ${nomeCategoria(acao.id)}?`} aoFechar={() => setAcao(null)}>
          <p className="texto-dialogo">As gravações não são apagadas: elas voltam para “Sem categoria”.</p>
          <div className="botoes-dialogo">
            <button className="botao-fantasma" onClick={() => setAcao(null)}>Cancelar</button>
            <button className="botao-perigo" onClick={confirmar}>Excluir categoria</button>
          </div>
        </Dialogo>
      ) : (
        <Dialogo titulo={acao.tipo === 'renomear' ? 'Renomear gravação' : acao.tipo === 'renomear-categoria' ? 'Renomear categoria' : 'Nova categoria'}
          aoFechar={() => setAcao(null)}>
          <form className="form-dialogo" onSubmit={(e) => { e.preventDefault(); void confirmar() }}>
            <div className="linha-chave">
              <input autoFocus value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={acao.tipo === 'renomear' ? 80 : 40}
                aria-label="Nome"
                placeholder={acao.tipo === 'renomear' ? 'Ex.: Aula 3 · fórmulas no Excel' : 'Ex.: Videoaulas, Testes, Clientes'} />
            </div>
            {acao.tipo === 'renomear' && <span className="dica-dialogo">Deixe vazio para voltar a mostrar a data.</span>}
            <div className="botoes-dialogo">
              <button type="button" className="botao-fantasma" onClick={() => setAcao(null)}>Cancelar</button>
              <button type="submit" className="botao-brilho" disabled={acao.tipo !== 'renomear' && !texto.trim()}>
                {acao.tipo === 'nova-categoria' ? (acao.mover ? 'Criar e mover' : 'Criar') : 'Salvar'}
              </button>
            </div>
          </form>
        </Dialogo>
      ))}
    </section>
  )
}
