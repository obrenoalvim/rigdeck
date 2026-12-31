<div align="center">

<img src="public/icon.svg" alt="Logo do RigDeck" width="120" height="120">

# // RigDeck

**Um Stream Deck sem hardware.**<br>
O celular abre uma página web e controla o seu PC Windows pela rede local: liga programas, jogos e sites, posiciona janelas em monitores específicos e encerra o que abriu com um toque. Nenhum app nativo no celular.

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![GitHub stars](https://img.shields.io/github/stars/obrenoalvim/rigdeck?style=flat&logo=github&color=ff9a3d)](https://github.com/obrenoalvim/rigdeck/stargazers)
[![Windows](https://img.shields.io/badge/Windows-10%20%7C%2011-0078D6?logo=windows&logoColor=white)](#pré-requisitos)
[![Fastify](https://img.shields.io/badge/Fastify-000000?logo=fastify&logoColor=white)](#stack)
[![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)](#stack)
[![PWA](https://img.shields.io/badge/PWA-instal%C3%A1vel-5A0FC8?logo=pwa&logoColor=white)](#funcionalidades)

[English](README.md) · **Português**

[Funcionalidades](#funcionalidades) · [Início rápido](#início-rápido) · [Como funciona](#como-funciona) · [Stack](#stack) · [Uso](#uso) · [Perguntas frequentes](#perguntas-frequentes) · [Landing page](https://rigdeck.vercel.app)

<img src=".github/demo.gif" alt="RigDeck demo: a tap on the phone opens apps on the PC monitors" width="860">

</div>

---

![RigDeck rodando em modo landscape](.github/screenshot.jpg)

## Início rápido

```bash
git clone https://github.com/obrenoalvim/rigdeck.git
cd rigdeck
npm install
npm run build
npm start
```

Abra `http://localhost:4321` no PC, ou `http://<ip-do-seu-pc>:4321` no celular, na mesma rede. Os detalhes estão em [Começando](#começando).

## Sobre

RigDeck nasceu de um problema específico: jogar com amigos exigia abrir o
Discord num monitor e o jogo em outro, toda vez, na mão. Virou um painel de
automação completo: uma grade de botões configuráveis em pastas, igual ao
Stream Deck de verdade, servida como PWA. Um backend pequeno comanda o
Windows por baixo dos panos.

É uma ferramenta pessoal de automação de desktop, pensada pra rodar numa rede
local controlando uma única máquina. Este repositório serve como referência
de arquitetura e como base pra quem quiser adaptar pra própria configuração.

## Como funciona

```mermaid
flowchart TD
    A["📱 Celular ou qualquer navegador<br/>PWA estática, JS puro, sem build"]
    B["⚙️ API Fastify<br/>Node + TypeScript"]
    C["🖥️ Scripts PowerShell"]
    D["🪟 Janelas reais do Windows"]
    A -- "HTTP + JSON pela rede local" --> B
    B -. "sincronização ao vivo (SSE)" .-> A
    B -- "inicia processos" --> C
    C -- "Win32 API: SetWindowPos, ShowWindow,<br/>SendKeys, EnumWindows, taskkill" --> D
```

1. **Frontend.** PWA em JavaScript puro, sem framework e sem build step,
   servida como arquivo estático. A grade de botões (presets) organiza em
   pastas, o editor fica embutido no próprio app, e o cliente recarrega
   sozinho quando o servidor sobe uma versão nova.
2. **Backend.** API Fastify em TypeScript. Recebe o pedido de rodar um
   preset, resolve os passos dele e chama o executor.
3. **Executor.** Decide como cada passo roda: abre um programa, manda uma
   tecla, roda um comando, ou fecha algo que já estava aberto.
4. **Scripts PowerShell.** A camada que conversa com o Windows: enumeram
   monitores, movem e redimensionam janelas via Win32 API, extraem ícones de
   `.exe`, descobrem jogos instalados no Steam e na Epic, enviam teclas via
   `SendKeys`.

Cada camada só conhece a interface da vizinha: o frontend não sabe que existe
PowerShell, o executor não sabe que existe uma grade de botões. Dá pra testar
cada uma isolada.

## Funcionalidades

- **Presets em pastas.** Organiza atalhos em pastas aninhadas, igual ao
  Stream Deck físico da Elgato.
- **Cinco tipos de passo por preset.**
  - `launch`: abre um `.exe`, atalho, protocolo (`steam://`, `epicgames://`)
    ou URL, com posicionamento de janela por monitor e tela cheia opcional.
  - `cmd`: roda um comando de shell qualquer e retorna a saída.
  - `key`: envia uma tecla (F11, ESC, Alt+Enter...) pra janela em foco ou
    pra um processo específico. Inclui `MAXIMIZE`/`RESTORE` como ações de
    janela de verdade, que não dependem do app escutar a tecla.
  - `sound`: toca um arquivo de áudio local sem travar o preset.
  - `close`: pede para cada janela de um programa fechar, como o X da janela,
    sem matar o processo.
  - `audio`: ajusta o volume do PC ou do microfone, silencia ou tira do mudo
    e troca o dispositivo padrão.
  - `power`: bloqueia o PC, desliga a tela, suspende, reinicia ou desliga (os
    dois últimos pedem confirmação).
  - `text`: escreve um texto salvo no programa em foco, com Enter opcional no
    fim. Fica salvo sem criptografia, então não use para senhas.
  - `obs`: controla o OBS via WebSocket (trocar cena, mutar/desmutar mic,
    iniciar/parar gravação ou stream).
- **Presets com múltiplos passos.** Um botão abre Spotify, Brave e VS Code de
  uma vez, por exemplo.
- **Espera entre passos.** Cada passo pode esperar alguns segundos antes de
  rodar, então um botão abre o Discord, espera 3 segundos e depois abre o
  jogo.
- **Posicionamento por monitor.** Cada passo escolhe o monitor e decide se
  entra em tela cheia ou fica numa posição e tamanho específicos.
- **Segurar pra fechar.** Segurar um botão encerra exatamente o que aquele
  preset abriu, rastreado por PID ou HWND. Não mata processos com o mesmo
  nome que já estavam abertos por outro motivo.
- **Toque duplo.** Um botão pode rodar uma segunda lista de passos no toque
  duplo. Segurar continua fechando tudo o que as duas listas abriram.
- **Botões que mostram estado.** Um botão pode acompanhar o mic, a gravação
  ou a live do OBS, ou o mudo do mic ou do som do Windows, e acende com
  ícone e cor próprios enquanto aquele estado está ligado.
- **URLs em janela própria.** Abrem via `--app=`, sem abas nem barra de
  endereço, e fecham individualmente sem derrubar o navegador inteiro.
- **Descoberta automática de programas.** Varre Menu Iniciar, Desktop, e os
  manifestos do Steam e do Epic Games Launcher, e classifica sozinho o que é
  jogo e o que é programa comum.
- **Mixer de áudio.** Ajusta volume master, mic e por app, EQ de 2 bandas e
  efeito de voz, além de um soundboard com atalhos de teclado/Discord.
- **Controle do OBS.** Troca cena, muta o mic, e inicia/para gravação ou
  stream, direto de um preset.
- **Navegação de pastas.** Aponta um preset pra uma pasta e navega os
  arquivos como uma grade de botões, sem precisar cadastrar cada um.
- **Stats ao vivo.** CPU, RAM e disco livre na barra de status, mais o %
  de uso da sessão (5h e semanal) do Claude Code. É por conta, então fica
  atualizado mesmo quando o uso é em outra máquina. Escolhe quais tiles
  aparecem no painel CONFIG.
- **Editor de botões.** Editor de botões no estilo do app do Stream Deck: teclas, lista de ações com busca e propriedades da tecla escolhida, salvando sozinho. Abre em `/config/` pelo botão ⚙.
- **Editor de ícone e ícone ao vivo.** Suba uma imagem sua para o botão,
  escolha a cor de fundo, mude o título para cima ou esconda, e mostre um
  valor ao vivo na face (CPU, RAM, disco livre ou relógio).
- **Sincronização ao vivo.** Todo celular ou aba aberta atualiza assim que
  algo muda em outro.
- **PWA instalável.** Funciona como app na tela inicial do celular, com
  grade que mede a tela e pagina para o lado quando os botões não cabem,
  com pontinhos ou contador de páginas.
- **Deck no PC.** Ctrl+Alt+D abre ou esconde uma janela pequena do RigDeck
  que fica por cima de tudo no próprio PC, como o Virtual Stream Deck da
  Elgato. Usa Brave, Chrome ou Edge em modo app.
- **Perfis.** Conjuntos separados de botões (Trabalho, Jogos, Stream),
  cada um com o próprio tema. Trocar vale para todos os aparelhos ao mesmo
  tempo, e um botão pode ser copiado para outro perfil pelo menu do botão
  direito.
- **Conectar por QR code.** As configurações do editor mostram um QR code
  para cada rede, e o celular entra apontando a câmera para a tela.
- **Abas.** Telas separadas de botões no mesmo perfil. O `+` ao lado das abas
  cria uma do zero, e o editor move botões de uma para outra.
- **Filtro de luz azul.** Widget que deixa a tela inteira do PC mais quente,
  com menos azul, num toque. Funciona mesmo onde a luz noturna do Windows não
  muda nada.
- **Widget de notificações.** Alterna entre os apps abertos que têm aviso
  novo, com a contagem, e pulsa quando chega mais um. Um toque mostra a lista
  e traz o app para a frente.
- **Busca de botão.** A lupa na barra de cima, ou a tecla `/`, acha um botão pelo
  nome ou pela sigla em qualquer aba ou pasta e leva até ele.
- **Widget Enviar para o PC.** Digite ou cole um texto no celular e o PC escreve
  no programa em foco, copia ou abre o link. Também pega no celular o texto
  copiado no PC, só quando você toca; senha marcada como protegida não sai do PC.
- **Ação Webhook.** Um toque manda um pedido HTTP do PC para o Home Assistant, Discord, n8n
  ou qualquer endereço, com corpo e cabeçalho de token opcionais. O segredo não vai para o log.
- **Ação Janela.** Minimizar, maximizar, pôr na metade esquerda ou direita, mandar para o
  próximo monitor, deixar sempre visível ou mostrar a área de trabalho, na janela da frente
  ou num programa que você indicar.
- **Kits prontos.** Música, dia a dia, transmissão, estudo, jogos ou controle do PC: um
  toque no editor cria o conjunto inteiro de botões, com Desfazer.
- **Widget Abrir programa.** Busca todos os programas e jogos instalados no PC e abre
  com um toque, sem criar botão. O + cria um, se quiser.
- **Widget Notícias.** Os títulos mais novos de um feed RSS ou Atom à sua escolha.
  Toque numa notícia para abrir no PC ou no celular.
- **Widget Placar.** Pontos de 2 a 6 participantes, para jogo de mesa ou partida, com
  desfazer e marca em quem está na frente.
- **Widget Servidores locais.** Os servidores de desenvolvimento abertos no PC, com
  porta e programa. Abra no celular, com um toque, o site que você está fazendo, ou encerre.
- **Widget Desligar depois.** O PC desliga, suspende ou bloqueia daqui a 1 a 720
  minutos. Um minuto antes, todo deck aberto mostra Cancelar e Mais 15 min.
- **Widget Touchpad.** O celular vira o mouse do PC: um dedo move, um toque clica,
  dois dedos rolam ou clicam com o direito, e toque duplo segurando arrasta. Três
  velocidades, guardadas em cada aparelho. O botão Teclado também digita no PC, com
  Ctrl, Alt, Shift e Win.
- **Widget Volume.** Arraste o botão para cima ou para baixo para mudar o volume do PC,
  do microfone ou de um programa; um toque silencia.
- **Widget Apresentação.** Avançar, voltar, começar, tela preta e sair nos slides da
  janela da frente, com um cronômetro que conta para cima ou até o tempo total.
- **Widget Atalhos do programa.** Botões grandes com as teclas do programa que está em foco
  no PC (abas do navegador, VS Code, Explorador, e Copiar, Colar, Desfazer, Salvar nos demais).
  Um toque envia a tecla.
- **Foto de fundo.** Ponha uma foto sua atrás dos botões, em cada aparelho. Ela nunca
  sai do aparelho.
- **Fotos e arquivos para o PC.** O widget Enviar para o PC também manda fotos e
  arquivos de até 2 GB. Vão para `Downloads\RigDeck` e nunca abrem sozinhos.
  Na volta, ponha arquivos em `Downloads\RigDeck\Para o celular` e baixe no celular.
- **Widget Lembretes.** Um texto num horário, uma vez ou todo dia, com som em todos
  os aparelhos com o deck aberto. Quem acordar até 1 hora depois ainda é avisado.
- **Widget Contador.** Um número com nome que sobe ou desce de 1, 5 ou 10, igual
  em todos os aparelhos.
- **Botões com horário.** Um botão pode rodar sozinho num horário, nos dias que você escolher. As configurações do editor listam todos, com o último resultado e uma opção para pausar. Se um falhar, o deck avisa.
- **Widget Brilho.** Muda o brilho de cada monitor pelo celular, quando o monitor aceita (DDC/CI).
- **Widget Nota.** Texto livre salvo no botão, igual em todos os aparelhos.
- **Widget Sorteio.** Cara ou coroa, dado de 4 a 100 lados ou um nome da sua
  lista.
- **Widget Baterias.** Carga do notebook e dos aparelhos Bluetooth conectados que
  informam ao Windows, da menor para a maior, com aviso opcional em 20%.
- **Widget de disco.** Espaço livre da unidade que você escolher, com cor de
  alerta abaixo de 10%. Um toque mostra todas as unidades.
- **Widgets de água e cotação.** Os copos de água do dia com a sua meta, e a
  cotação diária de uma moeda em outra, com a variação do dia útil anterior.
- **Travar edição por aparelho.** Evita mover, redimensionar ou apagar botões sem querer naquele celular.
- **Ligar outro PC.** Um botão acorda outro computador da sua rede (Wake-on-LAN).
- **Perguntar antes de executar.** Uma opção em qualquer botão, para os que você não quer tocar sem querer.
- **Duas ações no mesmo botão.** O primeiro toque roda uma, o próximo roda a outra, e todos os aparelhos mostram qual lado está ativo.
- **Vários botões de uma vez.** No editor, Ctrl ou Shift+clique escolhe vários para mover, pintar, duplicar ou apagar juntos, com Desfazer.
- **Sua cor de destaque.** Escolha qualquer cor por cima do tema; ela é ajustada para continuar legível.
- **Português ou inglês.** Num aparelho novo, o deck e o editor seguem o idioma do navegador. Para escolher num aparelho, abra o editor, Configurações, "Este aparelho".
- **Widget Treino intervalado.** Séries de esforço e descanso, com números grandes e som.
- **Widget Relógio mundial.** A hora de até 4 cidades numa tecla.
- **Widget Calendário.** O dia de hoje, o mês e os feriados nacionais, sem internet.
- **Widget Desempenho.** Uso de processador, memória e disco, com gráfico dos últimos 2 minutos.
- **Botão Trocar de perfil.** Um toque muda o perfil em todos os decks abertos, sozinho ou como passo de um botão maior.
- **Widget Site no ar.** Se um endereço responde e em quanto tempo, com as últimas 20 consultas.
- **Widget Hábitos.** Marque o que fez hoje e veja os últimos 7 dias e a sequência de cada hábito.
- **Widgets de contagem regressiva e tarefas.** Quantos dias faltam para uma
  data e uma lista curta de tarefas, igual em todos os aparelhos.
- **Widget de relógio** em qualquer fuso, e **FPS** lido do RivaTuner na
  barra de status (opcional).
- **Export e import.** Backup de todos os presets em um JSON, ou exporte um botão ou pasta e acrescente em outro deck. Só importe arquivos de quem você confia: os botões abrem programas e rodam comandos.
- **Cópias automáticas.** Uma cópia dos botões por dia, guardando as 14 últimas, com Restaurar nas configurações do editor.
- **Auto-start sem admin.** Sobe sozinho no login via atalho na pasta
  Inicializar do Windows, sem privilégios elevados.

## Stack

| Camada | Tecnologia |
|---|---|
| Backend | [Fastify](https://fastify.dev) + TypeScript, Node.js 22.13+ |
| Frontend | JavaScript puro (ES modules), zero framework, zero build step |
| Automação | PowerShell (Win32 API via `Add-Type` inline) |
| Testes | `node:test` nativo, `tsx` como loader |
| Persistência | JSON local (sem banco de dados) |

## Por que Fastify?

O backend original usava Express. A troca pra Fastify e TypeScript foi
deliberada nesta versão pública: tipagem de ponta a ponta, schema de rota
nativo, uma base mais próxima do que se usa em produção. A filosofia
minimalista continua a mesma: sem ORM, sem camada de injeção de dependência,
sem abstração que o projeto não precisa.

## Começando

### Pré-requisitos

- Windows 10/11
- [Node.js](https://nodejs.org) 22.13 ou mais recente
- PowerShell (já vem no Windows)

### Instalação

```bash
git clone https://github.com/obrenoalvim/rigdeck.git
cd rigdeck
npm install
npm run build
npm start
```

O servidor sobe em `http://localhost:4321`. Acesse de qualquer dispositivo na
mesma rede local pelo IP da máquina (`http://192.168.x.x:4321`).

Pra desenvolvimento com reload automático:

```bash
npm run dev
```

### Configuração

Copie `.env.example` pra `.env` se quiser mudar a porta ou o caminho do
arquivo de presets:

```bash
cp .env.example .env
```

O RigDeck responde pelo IP do PC, pelo nome dele ou por um nome da rede local.
Se você colocar um proxy reverso com domínio próprio na frente, informe o
domínio em `ALLOWED_HOSTS` (separe vários com vírgula).

### Auto-start no login, sem precisar de admin

```powershell
powershell -ExecutionPolicy Bypass -File scripts\install-startup-shortcut.ps1
```

Cria um atalho na pasta Inicializar do Windows que sobe o servidor sozinho a
cada login.

## Uso

1. Abra `http://localhost:4321`, ou o IP da máquina, no celular ou navegador.
2. Toque em **EDITAR** pra abrir o painel de configuração.
3. Crie uma pasta ou um atalho, escolha o tipo de passo (**Abrir**, **Comando
   CMD** ou **Tecla**), preencha o alvo e salve.
4. Toque no botão criado pra rodar o preset. Segure pressionado pra encerrar
   o que ele abriu.

### Exemplo: Discord e jogo em monitores separados

```json
{
  "name": "Sessão de jogo",
  "steps": [
    { "type": "launch", "target": "C:\\...\\Discord.exe", "monitor": 0 },
    { "type": "launch", "target": "steam://rungameid/730", "monitor": 1, "fullscreen": true }
  ]
}
```

## Estrutura do projeto

```
rigdeck/
├── src/
│   ├── server.ts        # rotas Fastify
│   ├── types.ts         # tipos compartilhados
│   └── lib/
│       ├── executor.ts       # decide como cada passo roda
│       ├── presets-store.ts  # persistência (JSON local)
│       ├── launch.ts         # abre programas/URLs
│       ├── stats.ts          # CPU/RAM/disco/uso do Claude
│       ├── icons.ts          # extrai ícone de .exe
│       └── monitors.ts, programs.ts, json-array.ts
├── scripts/            # PowerShell: a camada que fala com o Windows
├── public/             # PWA (HTML/CSS/JS puro, sem build)
├── test/               # node:test
└── run-hidden.vbs      # sobe o server sem abrir janela de console
```

## Limitações conhecidas

- **Só Windows.** Todo o controle de janela depende de Win32 API via
  PowerShell.
- **Uma máquina, um usuário, uma rede local.** Não tem autenticação. Não
  exponha a porta 4321 pra internet sem colocar algo na frente, como VPN ou
  um reverse proxy com auth.
- **Rastreamento em memória.** Reiniciar o servidor apaga o rastreamento fino
  de PID e HWND. O fechamento cai de volta pra matar por nome de processo.

---

## Perguntas frequentes

**Preciso instalar um app no celular?**
Não. O PC serve uma página web e o celular abre no navegador. Dá pra adicionar à tela inicial como PWA instalável.

**Funciona no macOS ou Linux?**
Não. Todo o controle de janela depende da Win32 API via PowerShell, então é só Windows.

**É seguro expor na internet?**
Não. A única trava é Aprovar aparelhos novos, nas configurações do editor: vem desligada e faz cada aparelho novo da rede esperar seu OK. Não serve de login para a internet aberta, e o que chega ao RigDeck por um proxy neste PC conta como o próprio PC. Mantenha na rede local, ou coloque uma VPN ou um reverse proxy com auth na frente da porta 4321.

**O auto-start precisa de admin?**
Não. Ele sobe no login por um atalho na pasta Inicializar do Windows, sem privilégios elevados.

## Mais ferramentas Windows do mesmo autor

- [**WinDock**](https://github.com/obrenoalvim/windock): um dock de vidro para o Windows. O RigDeck também roda dentro dele como widget, então você tem seus atalhos e controles do PC no dock, sem servidor.
- [**claude-usage-tray**](https://github.com/obrenoalvim/claude-usage-tray): ícone na bandeja com o uso de 5 horas do Claude Code.
- [**win-mute**](https://github.com/obrenoalvim/win-mute): toolkit PowerShell que desliga a IA do Windows, telemetria e bloatware.
- [**claude-terminal-hub**](https://github.com/obrenoalvim/claude-terminal-hub): retome sessões do Claude Code em até quatro painéis de terminal.

## Links

- Landing page: https://rigdeck.vercel.app
- [Contribuindo](CONTRIBUTING.pt-BR.md) e [changelog](CHANGELOG.md)

## Licença

MIT. Veja [LICENSE](LICENSE).

---

<div align="center">

Se o RigDeck substituiu um Stream Deck na sua mesa, uma ⭐ ajuda outras pessoas a encontrá-lo.

<sub>**Tópicos:** stream-deck · remote-control · windows-automation · pwa · fastify · typescript · powershell · gaming · home-automation · obs</sub>

</div>
