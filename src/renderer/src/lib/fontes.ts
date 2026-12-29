// Fontes das legendas, todas com licença livre (OFL/Apache) e embutidas no app.
// Ver assets/fontes/LEIA-ME.md.

import montserrat from '../assets/fontes/montserrat/Montserrat-Variavel.ttf?url'
import poppins from '../assets/fontes/poppins/Poppins-ExtraBold.ttf?url'
import inter from '../assets/fontes/inter/Inter-Variavel.ttf?url'
import bebas from '../assets/fontes/bebas-neue/BebasNeue-Regular.ttf?url'
import anton from '../assets/fontes/anton/Anton-Regular.ttf?url'
import bangers from '../assets/fontes/bangers/Bangers-Regular.ttf?url'
import archivo from '../assets/fontes/archivo-black/ArchivoBlack-Regular.ttf?url'
import oswald from '../assets/fontes/oswald/Oswald-Variavel.ttf?url'
import luckiest from '../assets/fontes/luckiest-guy/LuckiestGuy-Regular.ttf?url'
import lilita from '../assets/fontes/lilita-one/LilitaOne-Regular.ttf?url'

export interface Fonte {
  id: string
  nome: string
  familia: string // nome registrado no navegador (prefixo DS para não colidir com fontes do sistema)
  peso: number // peso usado nas legendas
  pesos: string // pesos que o arquivo oferece
  arquivo: string
  escala: number // algumas fontes são mais estreitas/altas; ajusta o tamanho para ficarem parecidas
}

export const FONTES: Fonte[] = [
  { id: 'montserrat', nome: 'Montserrat', familia: 'DS Montserrat', peso: 900, pesos: '100 900', arquivo: montserrat, escala: 1 },
  { id: 'poppins', nome: 'Poppins', familia: 'DS Poppins', peso: 800, pesos: '800', arquivo: poppins, escala: 1 },
  { id: 'inter', nome: 'Inter', familia: 'DS Inter', peso: 700, pesos: '100 900', arquivo: inter, escala: 1 },
  { id: 'bebas', nome: 'Bebas Neue', familia: 'DS Bebas Neue', peso: 400, pesos: '400', arquivo: bebas, escala: 1.3 },
  { id: 'anton', nome: 'Anton', familia: 'DS Anton', peso: 400, pesos: '400', arquivo: anton, escala: 1.1 },
  { id: 'bangers', nome: 'Bangers', familia: 'DS Bangers', peso: 400, pesos: '400', arquivo: bangers, escala: 1.2 },
  { id: 'archivo', nome: 'Archivo Black', familia: 'DS Archivo Black', peso: 400, pesos: '400', arquivo: archivo, escala: 0.95 },
  { id: 'oswald', nome: 'Oswald', familia: 'DS Oswald', peso: 700, pesos: '200 700', arquivo: oswald, escala: 1.15 },
  { id: 'luckiest', nome: 'Luckiest Guy', familia: 'DS Luckiest Guy', peso: 400, pesos: '400', arquivo: luckiest, escala: 1 },
  { id: 'lilita', nome: 'Lilita One', familia: 'DS Lilita One', peso: 400, pesos: '400', arquivo: lilita, escala: 1.05 }
]

export function fontePorId(id: string): Fonte {
  return FONTES.find((f) => f.id === id) ?? FONTES[0]
}

let carregando: Promise<void> | null = null

/** Registra todas as fontes no documento (o canvas e o OffscreenCanvas da exportação usam essas). */
export function carregarFontes(): Promise<void> {
  carregando ??= Promise.all(
    FONTES.map(async (f) => {
      const face = new FontFace(f.familia, `url(${f.arquivo})`, { weight: f.pesos })
      document.fonts.add(await face.load())
    })
  ).then(() => undefined)
  return carregando
}
