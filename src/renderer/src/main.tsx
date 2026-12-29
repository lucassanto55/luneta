import './assets/main.css'

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { BarraGravacao, Contagem } from './components/BarraGravacao'
import { JanelaNotas } from './components/Notas'
import { SeletorArea } from './components/SeletorArea'

// A mesma interface serve as janelinhas da gravação (barrinha, notas, contagem e escolha da área), escolhidas pelo # do endereço.
const rota = location.hash.slice(1)
const contagem = /^contagem=(\d+)$/.exec(rota)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {rota === 'barra' ? <BarraGravacao /> : rota === 'notas' ? <JanelaNotas /> : rota === 'area' ? <SeletorArea /> : contagem ? <Contagem segundos={Number(contagem[1])} /> : <App />}
  </StrictMode>
)
