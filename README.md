# Luneta

**Gravador de tela para Windows que transforma cada clique em um zoom suave.**

A pessoa grava a tela, a Luneta aproxima sozinha nos cliques e o vídeo sai pronto para uma aula, uma demonstração ou uma rede social. Tudo em português.

![Demonstração: o vídeo se aproxima a cada clique](imagens/demo.gif)

## O que ela faz

- **Zoom automático nos cliques**, com a câmera seguindo o cursor.
- **Grava** a tela inteira, uma janela, uma área ou um celular Android pelo cabo.
- **Webcam, microfone e som do sistema**, com layouts de câmera que mudam no meio do vídeo.
- **Legendas em português geradas no próprio computador**: o áudio não é enviado para a internet.
- **Editor com linha do tempo**: cortes, trechos acelerados, textos, música de fundo e fundos animados.
- **Oculta dados sensíveis** com desfoque, pixels ou tarja. A área acompanha o zoom.
- **Exporta** em MP4 (até 4K) ou GIF, nos formatos 16:9, 1:1 e 9:16.

| Tela inicial | Editor |
|---|---|
| ![Tela inicial](imagens/inicio.png) | ![Editor com linha do tempo e zoom](imagens/editor-zoom.png) |
| **Câmera** | **Exportação** |
| ![Opções de câmera](imagens/editor-camera.png) | ![Janela de exportação](imagens/exportar.png) |

*As capturas usam a imagem de teste gerada pelos testes automáticos.*

## Tecnologias

Electron, React 19, TypeScript, Vite, WebGL, FFmpeg, whisper.cpp, scrcpy e Playwright.

## Decisões técnicas

**A prévia é igual ao vídeo final.** A mesma função desenha a prévia do editor e cada quadro da exportação. Veja [`compositor.ts`](src/renderer/src/lib/compositor.ts).

**Exportação pela placa de vídeo.** Cada quadro é convertido para NV12 na GPU e enviado ao FFmpeg por um `MessagePort`. Ler um quadro em 1080p caiu de 22 ms para 6 ms. Veja [`nv12.ts`](src/renderer/src/lib/nv12.ts) e [`codificador.ts`](src/main/codificador.ts).

**Privacidade no teclado.** O app guarda só atalhos e teclas especiais. O que a pessoa digita não é salvo, então uma senha digitada não vai parar no projeto. Veja [`gravador.ts`](src/main/gravador.ts).

**Licença que funciona sem internet.** O servidor assina um certificado com Ed25519, e o app confere a assinatura localmente. Veja [`licenca.ts`](src/main/licenca.ts).

### Desempenho medido

Resultados da primeira rodada de otimização, com uma gravação real em 1080p em um notebook com RTX 4050:

| Situação | Antes | Depois |
|---|---|---|
| Tela inicial | 120 fps | 163 fps |
| Editor tocando o vídeo | 26 fps | 116 fps |
| Editor parado, com processador 4× mais lento | 11 fps | 121 fps |

## Organização do código

```
src/main       gravação, FFmpeg, legendas, celular, licença e atualização
src/preload    ponte segura entre o sistema e a interface
src/renderer   interface e motor visual
src/shared     tipos usados pelos dois lados
testes         testes automáticos com Playwright
```

## Como rodar

Precisa de Windows 10 ou 11 (64 bits) e Node.js.

```bash
npm install
npm run dev
```

Para gravar, exportar e rodar os testes, o app também usa ferramentas que não estão neste repositório. Elas ficam em uma pasta `ferramentas`, ao lado da pasta do projeto:

```
ferramentas/ffmpeg-master-latest-win64-lgpl   FFmpeg
ferramentas/whisper                           whisper.cpp e o modelo de voz
ferramentas/scrcpy-win64-v5.0.1               scrcpy, só para gravar o celular
```

Com o FFmpeg no lugar, os testes rodam com `npm run teste`.

## Sobre o projeto

Criei a Luneta em outubro de 2026, com o apoio de ferramentas de IA (Claude Code) no desenvolvimento. O produto completo também tem site, servidor de licenças e pagamentos, que não fazem parte deste repositório.

## Direitos

O código está aqui como portfólio, para leitura. Todos os direitos reservados. Fontes, ícones e músicas seguem as próprias licenças, incluídas nas pastas de cada um.
