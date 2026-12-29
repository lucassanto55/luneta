// Celulares Android ligados pelo cabo: leitura da lista do adb ("adb devices -l") e o que dizer
// à pessoa em cada situação. Fica aqui (sem Electron) para os testes rodarem direto.

/**
 * Situação de cada aparelho na lista do adb:
 * - pronto: dá para gravar;
 * - sem-autorizacao: o celular ainda não aceitou este computador ("Permitir depuração USB?");
 * - desconectado: o adb vê o aparelho mas não fala com ele (cabo ruim, celular travado);
 * - sem-permissao: o Windows não deixou o adb abrir o aparelho (driver).
 */
export type SituacaoCelular = 'pronto' | 'sem-autorizacao' | 'desconectado' | 'sem-permissao'

export interface Celular {
  /** Número de série (o adb usa para escolher o aparelho). */
  serial: string
  /** Nome para mostrar: o modelo quando o adb informa ("Moto g54 5G"), senão o número de série. */
  nome: string
  situacao: SituacaoCelular
  /** Versão do Android ("13"), quando já lida; o som do celular só grava do Android 11 em diante. */
  android?: string | null
}

const SITUACOES: Record<string, SituacaoCelular> = {
  device: 'pronto',
  unauthorized: 'sem-autorizacao',
  offline: 'desconectado',
  'no permissions': 'sem-permissao'
}

/**
 * Lê a saída de "adb devices -l". Cada linha é "serial  estado  chave:valor...". Aparelhos pela
 * rede (ip:porta) e emuladores ficam de fora: a Luneta grava o celular ligado pelo cabo.
 */
export function lerListaAdb(saida: string): Celular[] {
  const lista: Celular[] = []
  for (const bruta of saida.split(/\r?\n/)) {
    const linha = bruta.trim()
    if (!linha || linha.startsWith('*') || /^List of devices/i.test(linha)) continue
    const m = /^(\S+)\s+(device|unauthorized|offline|no permissions|recovery|sideload|bootloader|authorizing|connecting)\b(.*)$/.exec(linha)
    if (!m) continue
    const [, serial, estado, resto] = m
    if (/:\d+$/.test(serial) || serial.startsWith('emulator-') || serial.includes('._adb-tls-connect.')) continue
    const situacao = SITUACOES[estado]
    if (!situacao) continue
    const modelo = /\bmodel:(\S+)/.exec(resto)?.[1]
    lista.push({ serial, nome: modelo ? modelo.replace(/_/g, ' ') : serial, situacao })
  }
  return lista
}

/** O som do celular é gravado do Android 11 em diante (antes disso o Android não deixa). */
export function gravaSomDoCelular(android: string | null | undefined): boolean {
  const n = parseInt(android ?? '', 10)
  return Number.isFinite(n) && n >= 11
}

/** O que mostrar na tela inicial para cada situação (título curto e o que fazer). */
export function avisoDoCelular(c: Celular | null): { titulo: string; detalhe: string } {
  if (!c) {
    return {
      titulo: 'Nenhum celular encontrado',
      detalhe: 'Ligue o celular Android no computador pelo cabo USB e ative a depuração USB.'
    }
  }
  switch (c.situacao) {
    case 'sem-autorizacao':
      return { titulo: 'Toque em "Permitir" no celular', detalhe: 'Desbloqueie o celular e aceite "Permitir depuração USB?". Marque "Sempre permitir neste computador".' }
    case 'desconectado':
      return { titulo: 'O celular não respondeu', detalhe: 'Tire e ponha o cabo de novo. Se continuar, troque de cabo ou de porta USB.' }
    case 'sem-permissao':
      return { titulo: 'O Windows não liberou o celular', detalhe: 'Tire e ponha o cabo de novo. No celular, escolha "Transferência de arquivos" no aviso do USB.' }
    default:
      return gravaSomDoCelular(c.android)
        ? { titulo: 'Pronto para gravar', detalhe: 'Desbloqueie o celular antes de começar e não bloqueie a tela durante a gravação. O som do celular também é gravado.' }
        : { titulo: 'Pronto para gravar', detalhe: 'Desbloqueie o celular antes de começar. Este Android é anterior ao 11, então o som do celular não é gravado (o microfone, sim).' }
  }
}

/** Passos para ativar a depuração USB (iguais em quase todo Android). */
export const PASSOS_DEPURACAO = [
  'No celular, abra Configurações > Sobre o telefone e toque 7 vezes em "Número da versão". No Samsung: Sobre o telefone > Informações do software > "Número de compilação". No Xiaomi: "Versão do HyperOS" (ou "do MIUI").',
  'Volte ao começo das Configurações: "Opções do desenvolvedor" aparece no fim da lista (em alguns, dentro de Sistema). Abra e ligue "Depuração USB" (fica na parte "Depuração"; ou procure "depuração USB" na lupa das Configurações). No Samsung, se estiver cinza, desligue antes o "Bloqueador automático" em Segurança e privacidade.',
  'Ligue o cabo no computador e toque em "Permitir" quando o celular perguntar.'
]
