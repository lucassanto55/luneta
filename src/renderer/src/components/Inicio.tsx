import { useEffect, useRef, useState } from 'react'
import { AppWindow, Camera, CameraOff, LayoutGrid, Mic, MicOff, Monitor, NotebookPen, PanelTopOpen, PictureInPicture2, Smartphone, Sparkles, SquareDashed, Timer, TimerOff, Volume2, VolumeX, X } from './Icones'
import type { EstadoLicenca, Oferta } from '../../../shared/tipos'
import type { AreaTela, JanelaAberta } from '../../../preload'
import EscolhaJanela from './EscolhaJanela'
import BarraTitulo from './BarraTitulo'
import Biblioteca from './Biblioteca'
import BotaoAtualizar from './BotaoAtualizar'
import Ceu from './Ceu'
import { BotaoPro } from './PainelLicenca'
import { descartarSomSistema, iniciarSomSistema } from '../lib/somSistema'
import { ModalNotas } from './Notas'
import { MedidorMicrofone } from './MedidorMicrofone'
import { lerNotas, salvarNotas, type ConfigNotas } from '../lib/notas'
import { guardarJanelaPronta, mostrarJanelaPronta } from '../lib/janelaPronta'
import { CartaoPreparo, PainelCelular } from './FonteCelular'
import { celularAtual, useCelulares } from '../lib/celulares'
import { avisoDoCelular, gravaSomDoCelular } from '../../../shared/aparelhos'

interface Props {
  aoAbrir: (pasta: string) => void
  aoErro: (msg: string) => void
  licenca: EstadoLicenca | null
  abrirPro: () => void
}

// Preferências locais (só conveniência; se o armazenamento falhar, segue sem lembrar).
function lerPreferencia(chave: string): string | null {
  try { return localStorage.getItem('luneta:' + chave) } catch { return null }
}
function salvarPreferencia(chave: string, valor: string): void {
  try { localStorage.setItem('luneta:' + chave, valor) } catch { /* sem armazenamento */ }
}

export default function Inicio({ aoAbrir, aoErro, licenca, abrirPro }: Props): React.JSX.Element {
  const [iniciando, setIniciando] = useState(false)
  const [microfones, setMicrofones] = useState<string[]>([])
  const [microfone, setMicrofone] = useState<string>(() => lerPreferencia('microfone') ?? '')
  const [cameras, setCameras] = useState<string[]>([])
  const [camera, setCamera] = useState<string>(() => lerPreferencia('camera') ?? '')
  const [somSistema, setSomSistema] = useState<boolean>(() => lerPreferencia('somSistema') === 'sim')
  // Contagem de 3 s antes de começar (ligada até a pessoa desligar).
  const [contagem, setContagem] = useState<boolean>(() => lerPreferencia('contagem') !== 'nao')
  const [notas, setNotas] = useState<ConfigNotas>(lerNotas)
  // Janela "Gravação pronta" ao parar (copiar o link, copiar ou salvar o vídeo, editar).
  const [janelaPronta, setJanelaPronta] = useState<boolean>(mostrarJanelaPronta)
  // Só uma área da tela (escolhida arrastando) ou a tela inteira (null).
  const [area, setArea] = useState<AreaTela | null>(() => { try { return JSON.parse(lerPreferencia('area') ?? 'null') as AreaTela | null } catch { return null } })
  // Ou só uma janela, escolhida pelo nome. A área e a janela não valem juntas.
  const [janelaAlvo, setJanelaAlvo] = useState<{ hwnd: string; nome: string } | null>(() => {
    try { return JSON.parse(lerPreferencia('janela') ?? 'null') as { hwnd: string; nome: string } | null } catch { return null }
  })
  const [escolhendoJanela, setEscolhendoJanela] = useState(false)
  // Esconder os ícones da área de trabalho enquanto grava (desligado até a pessoa ligar).
  const [semIcones, setSemIcones] = useState<boolean>(() => lerPreferencia('semIcones') === 'sim')
  // O que gravar: a tela do computador ou o celular Android ligado pelo cabo.
  const [noCelular, setNoCelular] = useState<boolean>(() => lerPreferencia('fonte') === 'celular')
  const [serialCelular, setSerialCelular] = useState<string>(() => lerPreferencia('celular') ?? '')
  const { celulares, procurando } = useCelulares(noCelular)
  const celular = noCelular ? celularAtual(celulares, serialCelular) : null
  const [escrevendoNotas, setEscrevendoNotas] = useState(false)
  const [preparando, setPreparando] = useState(false)
  const comNotas = notas.ativo && !!notas.texto.trim()
  const previaRef = useRef<HTMLVideoElement>(null)
  const fluxoRef = useRef<MediaStream | null>(null)

  // Lista de microfones e câmeras; atualiza sozinha quando um aparelho é ligado ou desligado
  // (um headset Bluetooth ligado com a Luneta já aberta não aparecia até reabrir).
  useEffect(() => {
    const atualizar = (): void => {
      window.api.listarMicrofones().then(setMicrofones)
      window.api.listarCameras().then(setCameras)
    }
    atualizar()
    navigator.mediaDevices.addEventListener('devicechange', atualizar)
    return () => navigator.mediaDevices.removeEventListener('devicechange', atualizar)
  }, [])

  const micValido = microfones.includes(microfone) ? microfone : ''
  const camValida = cameras.includes(camera) ? camera : ''

  // Prévia ao vivo da câmera escolhida (o nome do Windows é o mesmo que o navegador vê).
  useEffect(() => {
    let cancelado = false
    async function abrir(): Promise<void> {
      if (!camValida) return
      const dispositivos = await navigator.mediaDevices.enumerateDevices()
      const alvo = dispositivos.find((d) => d.kind === 'videoinput' && d.label.startsWith(camValida))
      const fluxo = await navigator.mediaDevices.getUserMedia({
        video: alvo ? { deviceId: { exact: alvo.deviceId }, width: 640, height: 360 } : { width: 640, height: 360 }
      })
      if (cancelado) { fluxo.getTracks().forEach((t) => t.stop()); return }
      fluxoRef.current = fluxo
      if (previaRef.current) previaRef.current.srcObject = fluxo
    }
    abrir().catch(() => { /* sem prévia: a gravação ainda tenta abrir a câmera */ })
    return () => {
      cancelado = true
      fluxoRef.current?.getTracks().forEach((t) => t.stop())
      fluxoRef.current = null
    }
  }, [camValida])

  function escolherMicrofone(nome: string): void {
    setMicrofone(nome)
    salvarPreferencia('microfone', nome)
  }

  function escolherAreaGravacao(a: AreaTela | null): void {
    setArea(a)
    salvarPreferencia('area', JSON.stringify(a))
    if (a) escolherJanela(null)
  }

  function escolherJanela(j: { hwnd: string; nome: string } | null): void {
    const so = j ? { hwnd: j.hwnd, nome: j.nome } : null
    setJanelaAlvo(so)
    salvarPreferencia('janela', JSON.stringify(so))
    if (so) { setArea(null); salvarPreferencia('area', 'null') }
  }

  async function pedirArea(): Promise<void> {
    const a = await window.api.escolherArea()
    if (a) escolherAreaGravacao(a)
  }

  function usarCelular(sim: boolean): void {
    setNoCelular(sim)
    salvarPreferencia('fonte', sim ? 'celular' : 'tela')
  }

  function escolherCelular(serial: string): void {
    setSerialCelular(serial)
    salvarPreferencia('celular', serial)
  }

  function escolherCamera(nome: string): void {
    setCamera(nome)
    salvarPreferencia('camera', nome)
  }

  async function gravar(): Promise<void> {
    // Celular que ainda não está pronto: diz o que falta em vez de tentar.
    if (noCelular && celular?.situacao !== 'pronto') {
      const a = avisoDoCelular(celular)
      aoErro(procurando ? 'Ainda procurando o celular. Espere um instante e tente de novo.' : `${a.titulo}. ${a.detalhe}`)
      return
    }
    // Celular pronto: antes, o cartão de preparo (desbloquear, não bloquear).
    if (noCelular) { setPreparando(true); return }
    await comecar()
  }

  async function comecar(): Promise<void> {
    setPreparando(false)
    setIniciando(true)
    try {
      // A câmera só pode ser usada por um programa por vez: solta a prévia antes de gravar.
      fluxoRef.current?.getTracks().forEach((t) => t.stop())
      fluxoRef.current = null
      if (camValida) await new Promise((r) => setTimeout(r, 300))
      // O som do sistema começa antes da tela (a diferença é registrada e compensada).
      // No celular, o som é o dele (vem junto com a tela do celular).
      if (somSistema && !noCelular) await iniciarSomSistema()
      // Microfone/câmera salvos que não existem mais (desconectados) = grava sem eles.
      await window.api.iniciarGravacao(
        micValido || null, camValida || null, somSistema && !noCelular, contagem ? 3 : 0, comNotas, noCelular ? null : area, noCelular ? celular!.serial : null,
        noCelular ? null : janelaAlvo, semIcones && !noCelular
      )
    } catch (e) {
      await descartarSomSistema()
      aoErro((e as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, ''))
    } finally {
      setIniciando(false)
    }
  }

  // Ctrl+Shift+X de qualquer programa: começa a gravar com o que está escolhido aqui.
  const iniciandoRef = useRef(false)
  const gravarRef = useRef(gravar)
  useEffect(() => { gravarRef.current = gravar; iniciandoRef.current = iniciando })
  useEffect(() => window.api.aoAtalhoGravar(() => { if (!iniciandoRef.current) void gravarRef.current() }), [])

  return (
    <div className="tela">
      <Ceu variante="inicio" />
      <BarraTitulo direita={<><BotaoAtualizar /><BotaoPro licenca={licenca} abrir={abrirPro} /></>} />

      <main className="inicio">
        {licenca && !licenca.pro && <FaixaOferta />}
        <section className="topo-inicio">
          <div className="chamada">
            <h1>Chegue mais perto<br />do que <b>importa.</b></h1>
            <p>Grave a tela. Cada clique vira uma aproximação suave, como uma luneta apontada para o seu cursor.</p>

            <button className="orbe-gravar" onClick={gravar} disabled={iniciando}>
              <span className="orbe" aria-hidden>
                <span className="orbe-anel"><span className="orbe-satelite" /></span>
              </span>
              <span className="orbe-texto">
                <strong>{iniciando ? 'Preparando…' : noCelular ? 'Gravar o celular' : 'Começar a gravar'}</strong>
                <span>Começar e parar: <kbd>Ctrl</kbd> <kbd>Shift</kbd> <kbd>X</kbd></span>
              </span>
            </button>
          </div>

          <section className="painel-fontes vidro" aria-label="O que gravar">
            <h2 className="rotulo-secao">Fontes</h2>
            {/* Tela do computador ou celular: escolha à vista (o usuário gravou a tela do PC sem querer
                quando o celular era só um botão na linha da tela, 24/10). */}
            <div className="segmentado escolha-fonte" role="radiogroup" aria-label="Gravar">
              <button role="radio" aria-checked={!noCelular} className={noCelular ? '' : 'ativo'} onClick={() => usarCelular(false)} disabled={iniciando}>
                <Monitor size={15} aria-hidden /> Tela do computador
              </button>
              <button role="radio" aria-checked={noCelular} className={noCelular ? 'ativo' : ''} onClick={() => usarCelular(true)} disabled={iniciando}>
                <Smartphone size={15} aria-hidden /> Celular
              </button>
            </div>

            {noCelular ? (
              <div className={'fonte fonte-com-painel' + (celular?.situacao === 'pronto' ? ' ativa' : '')}>
                <span className="fonte-icone"><Smartphone size={17} /></span>
                <div>
                  <strong>Celular</strong>
                  <span>{celular ? celular.nome : 'Android ligado pelo cabo USB'}</span>
                </div>
                <PainelCelular celulares={celulares} atual={celular} procurando={procurando} escolher={escolherCelular} />
              </div>
            ) : (
              <div className="fonte ativa">
                <span className="fonte-icone">{janelaAlvo ? <AppWindow size={17} /> : area ? <SquareDashed size={17} /> : <Monitor size={17} />}</span>
                <div>
                  <strong>{janelaAlvo ? 'Janela' : 'Tela'}</strong>
                  <span className={janelaAlvo ? 'fonte-detalhe' : undefined} title={janelaAlvo?.nome}>
                    {janelaAlvo ? janelaAlvo.nome : area ? `Só uma área (${Math.round(area.largura * devicePixelRatio)} × ${Math.round(area.altura * devicePixelRatio)})` : 'Inteira, onde o cursor estiver'}
                  </span>
                </div>
                <span className="fonte-acoes">
                  {(area || janelaAlvo) && <button className="botao-fantasma pequeno" onClick={() => { escolherAreaGravacao(null); escolherJanela(null) }}>Tela inteira</button>}
                  <button className="botao-fantasma pequeno" onClick={() => setEscolhendoJanela(true)} disabled={iniciando}>{janelaAlvo ? 'Trocar' : 'Uma janela'}</button>
                  {!janelaAlvo && <button className="botao-fantasma pequeno" onClick={() => void pedirArea()} disabled={iniciando}>{area ? 'Mudar' : 'Só uma área'}</button>}
                </span>
              </div>
            )}

            <label className={'fonte' + (micValido ? ' ativa' : '')}>
              <span className="fonte-icone">{micValido ? <Mic size={17} /> : <MicOff size={17} />}</span>
              <div>
                <strong>Microfone</strong>
                <select value={micValido} onChange={(e) => escolherMicrofone(e.target.value)} aria-label="Microfone">
                  <option value="">Sem áudio</option>
                  {microfones.map((m) => <option key={m} value={m}>{m}</option>)}
                </select>
                {micValido && !iniciando && <MedidorMicrofone nome={micValido} />}
              </div>
            </label>

            <label className={'fonte' + (camValida ? ' ativa' : '')}>
              <span className="fonte-icone">{camValida ? <Camera size={17} /> : <CameraOff size={17} />}</span>
              <div>
                <strong>Câmera</strong>
                <select value={camValida} onChange={(e) => escolherCamera(e.target.value)} aria-label="Câmera">
                  <option value="">Sem câmera</option>
                  {cameras.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              {camValida && <video ref={previaRef} className="previa-camera" autoPlay muted playsInline aria-label="Prévia da câmera" />}
            </label>

            {noCelular ? (
              <div className={'fonte' + (gravaSomDoCelular(celular?.android) ? ' ativa' : '')}>
                <span className="fonte-icone">{gravaSomDoCelular(celular?.android) ? <Volume2 size={17} /> : <VolumeX size={17} />}</span>
                <div>
                  <strong>Som do celular</strong>
                  <span>
                    {celular?.situacao !== 'pronto' ? 'Gravado junto, do Android 11 em diante'
                      : gravaSomDoCelular(celular.android) ? 'Gravado junto com a tela do celular' : 'Este Android não deixa gravar o som'}
                  </span>
                </div>
              </div>
            ) : (
              <label className={'fonte' + (somSistema ? ' ativa' : '')}>
                <span className="fonte-icone">{somSistema ? <Volume2 size={17} /> : <VolumeX size={17} />}</span>
                <div>
                  <strong>Som do sistema</strong>
                  <span>{somSistema ? 'Grava o áudio do computador' : 'Desligado'}</span>
                </div>
                <span className="chave chave-fonte">
                  <input type="checkbox" role="switch" checked={somSistema} aria-label="Gravar som do sistema"
                    onChange={(e) => { setSomSistema(e.target.checked); salvarPreferencia('somSistema', e.target.checked ? 'sim' : 'nao') }} />
                  <span className="trilho" aria-hidden><span className="bolinha" /></span>
                </span>
              </label>
            )}

            {!noCelular && (
              <label className={'fonte' + (semIcones ? ' ativa' : '')}>
                <span className="fonte-icone"><LayoutGrid size={17} /></span>
                <div>
                  <strong>Ícones da área de trabalho</strong>
                  <span>{semIcones ? 'Escondidos enquanto grava' : 'Aparecem no vídeo'}</span>
                </div>
                <span className="chave chave-fonte">
                  <input type="checkbox" role="switch" checked={semIcones} aria-label="Esconder os ícones da área de trabalho enquanto grava"
                    onChange={(e) => { setSemIcones(e.target.checked); salvarPreferencia('semIcones', e.target.checked ? 'sim' : 'nao') }} />
                  <span className="trilho" aria-hidden><span className="bolinha" /></span>
                </span>
              </label>
            )}

            <label className={'fonte' + (contagem ? ' ativa' : '')}>
              <span className="fonte-icone">{contagem ? <Timer size={17} /> : <TimerOff size={17} />}</span>
              <div>
                <strong>Contagem regressiva</strong>
                <span>{contagem ? '3, 2, 1 antes de começar' : 'Começa na hora'}</span>
              </div>
              <span className="chave chave-fonte">
                <input type="checkbox" role="switch" checked={contagem} aria-label="Contagem regressiva antes de gravar"
                  onChange={(e) => { setContagem(e.target.checked); salvarPreferencia('contagem', e.target.checked ? 'sim' : 'nao') }} />
                <span className="trilho" aria-hidden><span className="bolinha" /></span>
              </span>
            </label>
            <label className={'fonte' + (janelaPronta ? ' ativa' : '')}>
              <span className="fonte-icone">{janelaPronta ? <PictureInPicture2 size={17} /> : <PanelTopOpen size={17} />}</span>
              <div>
                <strong>Ao parar de gravar</strong>
                <span>{janelaPronta ? 'Copiar o link, copiar ou salvar o vídeo' : 'Abre direto no editor'}</span>
              </div>
              <span className="chave chave-fonte">
                <input type="checkbox" role="switch" checked={janelaPronta} aria-label="Mostrar a janela Gravação pronta ao parar de gravar"
                  onChange={(e) => { setJanelaPronta(e.target.checked); guardarJanelaPronta(e.target.checked) }} />
                <span className="trilho" aria-hidden><span className="bolinha" /></span>
              </span>
            </label>
            <div className={'fonte' + (comNotas ? ' ativa' : '')}>
              <span className="fonte-icone"><NotebookPen size={17} /></span>
              <div>
                <strong>Notas da aula</strong>
                <span>{comNotas ? 'Aparecem rolando, fora do vídeo' : notas.texto.trim() ? 'Escritas, mas escondidas' : 'Roteiro na tela enquanto grava'}</span>
              </div>
              <span className="fonte-acoes">
              <button className="botao-fantasma pequeno" onClick={() => setEscrevendoNotas(true)}>{notas.texto.trim() ? 'Editar' : 'Escrever'}</button>
              {notas.texto.trim() && (
                <span className="chave chave-fonte">
                  <input type="checkbox" role="switch" checked={notas.ativo} aria-label="Mostrar as notas durante a gravação"
                    onChange={(e) => { const n = { ...notas, ativo: e.target.checked }; setNotas(n); salvarNotas(n) }} />
                  <span className="trilho" aria-hidden><span className="bolinha" /></span>
                </span>
              )}
              </span>
            </div>
            <p className="dica-atalhos">Durante a gravação: <kbd>Ctrl</kbd> <kbd>Shift</kbd> <kbd>Espaço</kbd> pausa e retoma, <kbd>Ctrl</kbd> <kbd>Shift</kbd> <kbd>M</kbd> marca um momento.</p>
          </section>
        </section>

        <Biblioteca aoAbrir={aoAbrir} aoErro={aoErro} />
      </main>
      {preparando && celular && <CartaoPreparo celular={celular} comecar={() => void comecar()} cancelar={() => setPreparando(false)} />}
      {escolhendoJanela && (
        <EscolhaJanela atual={janelaAlvo?.hwnd ?? null} fechar={() => setEscolhendoJanela(false)}
          escolher={(j: JanelaAberta) => { escolherJanela(j); setEscolhendoJanela(false) }} />
      )}
      {escrevendoNotas && <ModalNotas aoFechar={(n) => { setNotas(n); setEscrevendoNotas(false) }} />}
    </div>
  )
}

const OFERTA_FECHADA = 'luneta:ofertaFechada'

/** Aviso discreto de uma promoção de verdade (o servidor decide quando existe), com fechar. */
function FaixaOferta(): React.JSX.Element | null {
  const [oferta, setOferta] = useState<Oferta | null>(null)
  const [fechada, setFechada] = useState<string | null>(() => localStorage.getItem(OFERTA_FECHADA))
  useEffect(() => {
    let vivo = true
    window.api.oferta().then((o) => { if (vivo) setOferta(o) }).catch(() => {})
    return () => { vivo = false }
  }, [])
  if (!oferta || fechada === oferta.id) return null
  const fechar = (): void => { localStorage.setItem(OFERTA_FECHADA, oferta.id); setFechada(oferta.id) }
  return (
    <aside className="faixa-oferta" aria-label="Oferta">
      <Sparkles size={15} />
      <p><strong>{oferta.titulo}</strong> <span>{oferta.detalhe}</span></p>
      <a className="botao-brilho" href={oferta.url} target="_blank" rel="noreferrer">Ver oferta</a>
      <button className="botao-icone" onClick={fechar} aria-label="Fechar o aviso da oferta"><X size={14} /></button>
    </aside>
  )
}
