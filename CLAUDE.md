# Mesa — controle de som do notebook pelo tablet

**Este PC não é o do dono (não existe `C:\Noru`)?** Seguir `docs/instalar-com-claude.md` pra instalar e usar; o resto
deste arquivo é sobre o PC do dono. O Gu (`luizgubatera10`) é colaborador: edita, commita e dá push pela parte "Mexer no código" de lá.

**Claude no projeto:** skills de design, agentes, plugins (superpowers, ponytail) e o jeito de trabalhar vêm no git, em `.claude/`; cópias de terceiros com a licença em `.claude/licencas/`.

**Ao começar qualquer chat neste projeto: ler `PRA-FAZER.md`** (lista viva do que falta). Se eu
disser "continua", é dali que sai a próxima tarefa. Ao terminar algo, atualizar a lista.

## O que é
App que roda no notebook (Windows 11) e vira um app instalado em tela cheia no tablet
(Lenovo TB336FU, Chrome; antes Galaxy Tab S6 Lite). Mixer por app e por aba do navegador, master, saídas, microfones, saída por app/aba, tela "tocando agora"
com o vídeo do YouTube ao vivo, pads estilo Stream Deck e um painel por app (fila do YouTube/Spotify,
call do Discord, volume/saída de jogos).

- Endereço do tablet e detalhes da rede de cada PC: `CLAUDE.local.md` (fora do git).
- Liga sozinho no login: tarefa agendada `Mesa (servidor)` (no logon, sem espera e em prioridade normal: a padrão das tarefas deixava tudo lento no login; pythonw, sem janela).
  `Parar Mesa.bat` / `Iniciar Mesa (sem janela).bat` / `Iniciar Mesa.bat` (com console).
  Log: `logs/mesa.log`. Recriar/remover a tarefa: `Iniciar com o Windows.ps1 [-Remover]`.
  Sem janela, `app.py` vira **vigia** (`server/vigia.py`, só biblioteca padrão pra subir na hora): abre as telas (`fundo/`) e roda o servidor num processo filho (`MESA_CHILD=1`) e religa em
  2 s se ele cair (30 s se cair logo ao ligar); `faulthandler` grava no log a pilha de crash nativo.
  No Gerenciador de Tarefas são 2 processos **Mesa** (`Mesa.exe`: vigia e servidor); `Parar Mesa.bat` mata os dois.
  O `.venv/Scripts/Mesa.exe` é o `pythonw.exe` copiado com outra descrição: quem liga continua chamando o `pythonw`, que
  cria/refaz a cópia e se reabre com ela (`vigia.abre_com_nome`); se não der, segue como `pythonw` (aí são 4). Com o Python da
  Microsoft Store (PC do Gu) nem tenta: fora do pacote ele não acha a própria biblioteca.
- App Android (`android-widget/`, sem Gradle: `sh build.sh`): mudou → somar 1 em `VERSION` antes de
  compilar; o APK vai no git e o PC serve em `/app/mesa.apk`. Desde a v7 o app se atualiza sozinho
  ("Atualização do app" na tela inicial → baixa e instala por dentro, o Android só confirma).
  Desde a v17 a Mesa abre por dentro do app (`Tela.java`, WebView em tela cheia; endereço `.ts.net`, senão o WebAPK): no Chrome,
  puxar a barra do Android empurrava a página 39 px. O ícone do WebAPK na nossa tela inicial também cai nela. ☰ → "Travar gestos do
  tablet" = fixação de tela do Android (`mesa-app://trava?on=1`, volta em `window.mesaTrava`); soltar cai na tela de bloqueio,
  menos neste tablet: `settings put secure lock_to_app_exit_locked 0` (28/12, pedido meu; voltar: `1`).
  Tela inicial (`Home.java`): páginas + grade de células (posição salva em células, prefs `widgets`/`pages`),
  nada se sobrepõe; widgets da Mesa em `Tile.java` (o cartão hora + música é o `card*`); `Wall.java` só
  desenha o fundo e pergunta o estado a cada 2 s.
  Regras de produto da tela inicial (decididas por mim): tocar num widget **não** abre a Mesa, só os
  botões dele fazem algo (o tablet também é usado sem o PC); apps ficam soltos na grade, sem moldura;
  o cartão hora + música tem 4 versões (PC, Tablet, Só a hora, "Tudo junto" que troca arrastando pro
  lado e pula sozinho pro que começa a tocar); segurar um app = menu (pôr na tela, informações,
  desinstalar). Widget de baterias mostra fones e a caneta (Bluetooth, só quando conectada).
  Som do próprio tablet (`Som.java`, v18): widget `som` e painel (saídas, volumes, mutar microfone), também pela Mesa (`mesa-app://som`). O Android não deixa
  app nenhum trocar a saída ou o microfone dos outros: a saída troca pela janela dele (`showSystemOutputSwitcher`), o microfone só dá pra mutar.
- Atualizar um PC: `Atualizar tudo.bat` (git pull + `Atualizar.bat` + recria a tarefa de ligar no login).
- Mudou algo em `web/`: o tablet recarrega sozinho (versão no endereço do CSS/JS + aviso pelo WS).
  Mudou algo em `server/`: reiniciar com os .bat (o tablet reconecta sozinho).

## Compartilhar / atualizar
- Repositório git próprio nesta pasta (branch `main`). Fora do git: `.env`, `config/secrets.json`,
  `config/pads.json`, `config/channels.json`, `config/pad-images/`, `certs/`, `logs/`, `.venv/`.
- PC novo do zero: mandar só `Instalar Mesa (do zero).bat` (instala Git/Python pelo winget, clona
  https://github.com/Oikky/mesa em `C:\Mesa` e chama o `Instalar.bat`, que pede as chaves).
- Amigo instala com `Instalar.bat` (`instalar.py`: venv, deps, chaves, iniciar com o Windows) e
  atualiza com `Atualizar.bat` ou pela tecla de atualizar no tablet (`server/updates.py`).
- Dependência nova: pôr no `requirements.txt` (o Atualizar.bat instala). Commits: `Área: o que mudou`.

## Estrutura
- `server/` (Python 3.14, venv `.venv`): `app.py` (FastAPI; HTTPS 8443 = app, HTTP 8070 = página
  de setup + coisas só do notebook: `/yt` e `/ext` da extensão, login do Spotify), `audio.py`
  (pycaw, thread COM própria), `media.py` (winrt, controle de mídia do Windows), `routing.py`
  (saída por app, interface não documentada do EarTrumpet), `pads.py`, `icons.py` (ícone do .exe e
  `config/channels.json`: ícone/nome/escondido por canal), `video.py` (estado/fila do YouTube vindo da extensão), `tabs.py` (abas com som e volume por aba), `spotify.py`
  (Web API, PKCE), `discord_rpc.py` (RPC local pelo pipe), `rta.py` (grave/médio/agudo do som do PC pro Clock, loopback WASAPI + FFT; só liga com o Clock aberto),
  `eq.py` (EQ de 10 bandas da saída pelo Equalizer APO:
  escreve `mesa.txt` na pasta config dele; ajuste salvo em `config/eq.json`), `teclado.py` (música no teclado Redragon K617: cor forte do fundo pulsando nos graves, ou a capa desenhada
  nas teclas; botão na capa do widget do meio troca, fica salvo no `teclado.on`; o que faz pulsar é o EQ paramétrico
  `teclado_eq.py` / `web/desk/teq.js` (`config/teclado_eq.json`), e "ouvir" escreve `mesa-teclado.txt` no Equalizer APO; a rodinha no painel vem de `roda.py`, porque o WE não repassa; report HID de 382 bytes; só liga se existir
  `config/teclado.on`; com o programa da Redragon aberto não escreve), `secrets_store.py`, `certs.py`.
- `web/`: HTML/CSS/JS puro, sem build (`index.html`, `styles.css`, `app.js`, `sw.js`).
- `extension/`: extensão MV3 do Edge/Chrome (lê vídeo/tempo/fila do YouTube, recebe comandos;
  `tabvol-page.js` roda no mundo da página e aplica o volume da aba em `<video>/<audio>` e WebAudio,
  `tabvol.js` é a ponte; `background.js` manda as abas com som pro `/tabs`).
- `config/`: `pads.json`, `channels.json`, `pad-images/`, **`secrets.json` (tokens) e `.env` na raiz (client id/secret Spotify/Discord,
  nunca mostrar/compartilhar)**.

## Layouts
Dois layouts, salvos no tablet em `mesa.layout3`; **dois dedos (arrastar pra cima ou dois toques)** alternam (fora dos faders; com animação de
View Transition). Tocar em MESACONTROL não faz nada.
- **A · Painel** (no código ainda `data-layout="e"`): faders à esquerda; no meio o "tocando agora"
  no estilo do mini player do Spotify (capa numa faixa da cor dela; tocar mostra controles e tempo
  por cima) + pads 3×3 quadrados. Deitado: **barra lateral** à direita com os ícones das partes
  (o que toca, call, o que eu abri) e as teclas do rodapé (Saídas/Mic/Faders = abas que abrem
  sozinhas na gaveta; Bloquear/Reiniciar/Desligar segurando). Tocar ou arrastar pra esquerda abre a
  gaveta por cima do centro (`data-drawer`, `data-view` no `#device`). Em pé: painel embaixo e rodapé.
- **B · Barra lateral** (`data-layout="e"` + `data-deck="b"`): teclas do rodapé numa barra à
  esquerda, barra do player do Spotify em cima (vídeo 16:9 pequeno no lugar da capa), faders e
  pads quadrados embaixo, barra das partes à direita.
- **Luizin** (`?layout=g`, `data-gu` no `#device`): o A com abas Mixer/Clock em cima e trava no Main
  (`mesa.lockMain`). Clock (`#clock`): relógio Space Grotesk com o progresso da música, capa + vinil
  (selo retrô na cor da capa), faders do Main e dos apps tocando, RTA (`{"t":"rta"}` pelo WS).
  Deitado o Mixer segue o rascunho: faders | player compacto + pads 3×3, sem barra (≡ no canto de cima).
  Dois dedos: A → B → Luizin → A. Tecla "Layout do Luizin" (menu ≡ deitado / rodapé em pé) alterna A ↔ Luizin.
  O layout fica salvo no tablet (`mesa.layout3`) até trocar.
O, A antigo, C, D são tentativas velhas (só por `?layout=`; ver PRA-FAZER: limpar).

## Telas do PC
A tela inicial do tablet no fundo das telas do PC, pelo app próprio `fundo/` (Electron, `main.cjs`; não usa
mais o Wallpaper Engine). Uma janela por monitor, filha da janela dos ícones da área de trabalho (acima deles:
não uso ícones), então o Win+D não esconde e o mouse/teclado funcionam de verdade. Cada monitor vira tela
sozinho: **o principal do Windows é o `meio`**, o do notebook (`display.internal`) é o `note`, outro é a
`direita`; ligar/desligar monitor refaz as janelas. A URL leva `&mon=x,y,w,h` (px de verdade do monitor).
As janelas ficam em posição relativa à camada (Progman), e o Explorer muda a origem dela depois dos avisos de
tela (ex.: plugar monitores depois do boot): sem corrigir, tudo fica deslocado com faixas pretas. Por isso o app
confere a camada a cada 2 s e refaz se ela mudou (20/12/2026). Também liga direto no login pela chave Run
`Mesa Fundo`, e o vigia abre junto com o servidor; a página tenta de novo a cada 0,5 s até a Mesa responder. No login
nada pode vir antes do Explorer: as telas esperam a camada dos ícones e a bandeja espera a barra do Windows existir.
Ícone que falha tenta de novo sozinho (`teima()` em `ui.js`); a lista de apps fica guardada em `config/apps-lista.json`.
A Mesa liga o app se existir `config/fundo.on` e religa se ele fechar (confere a cada 30 s; um só: trava de
instância única); log em `logs/fundo.log`. Armadilhas (Windows 11): mostrar a janela pelo Electron (`showInactive`),
nunca só pelo Windows (senão ele não desenha: tela preta); deixar placa + DirectComposition (padrão), porque
desenho comum ou janela "layered" ficam pretos dentro da área de trabalho.
`Tela no PC.ps1` instala (npm + `node node_modules\electron\install.js`, o npm novo não roda o script do
Electron), cria o `fundo.on`, fecha o wallpaper do WE e liga; `-Remover` desliga e volta pras fitas no WE.
Parar o app: só o `electron.exe` com `Mesa\fundo` na linha de comando (o da Noru também é electron.exe).
Segurar (ou botão direito) abre um menu: num widget ou app, abrir/remover; no fundo vazio, opções do Windows e a galeria "Adicionar nesta tela", com cada widget de verdade em miniatura (qualquer widget ou app em qualquer tela,
um de cada por tela, `editar.js`). Tela vazia de propósito fica vazia.
Página em `web/desk/` (módulos JS; `main.js`
grade/WebSocket, `meio.js`, `som.js`, `note.js`, `fundo.js` com as medidas de `C:\Fundo`), servida só pro
próprio PC em `http://127.0.0.1:8070/desk/index.html?tela=meio|note|direita`. Posições em `config/desk.json`
(`cidade` ali liga o clima); tarefas em `config/tarefas.json`. Spec e plano em `docs/superpowers/`.
Segue as regras da tela inicial do tablet: grade de células, nada se sobrepõe (solta no lugar livre mais
perto, com prévia tracejada), apps soltos sem moldura (`apps.js`, pads "abrir programa" postos pelo "Adicionar"), cartão
parado = hora grande + data + baterias. Ícones grandes dos apps vêm de `server/appicon.py` (`/appicon/<pad>`). Troca de faixa: `swap`/`coverKeeper` em `ui.js`.
A tela do meio tem o visual "3A": hora grande (widget `relogiao`), cartão em pé com o vinil (só o selo gira enquanto
toca, pedido meu) e a prateleira de jogos no canto, que sobe com o mouse e abre pela Steam (`jogos.js`,
`server/jogos.py`; lista em `config/jogos.json`, capas em `config/jogos/`, horas anotadas à mão).
Botão direito no fundo do meio → "Mudar o layout…" (29/12/2026): troca a tela inteira, à parte dos widgets. "Mesa" é a grade; "Vinil" (`vinil.js`) entra
no lugar dela sem mexer nas posições (`layout` no `desk.json`; layout novo = `LAYOUTS` em `main.js` e em `desk.py`). A busca dele abre site ou Google
(`desk.endereco`). Sem música, o centro do disco é o relógio de dia e noite (`ceu.js`, na ideia do do Minecraft, liso; sol e lua pintados, âmbar de dia e azul de noite; nascer e pôr do sol vêm do clima). Widget "Vistos há pouco" (`vistos.js`): últimos vídeos do YouTube, do `history.json`.
Widgets **Contagem** e **Notas** (31/12/2026, pela galeria, em qualquer tela). `contagem.js`: quanto falta pro Ano Novo ou pra uma data minha (`contagem` no `desk.json`, `server/contagem.py`);
na virada, fogos em todas as telas (`fogos.js`), se alguma tem o widget. `notas.js`: um texto só, igual em todas (`config/notas.json`); cada tela manda dizendo de que versão partiu, e quem chegou depois junta os dois.
A da direita é a "Mesa de som" (28/12/2026), na mesma lógica: volume solto e grande, cartões pretos (música, saídas/microfones,
EQ com dB por faixa e dois cliques = zero), call do Discord em avatares que acendem (só aparece em call) e a fila na gaveta de
baixo (`fila.js`). Fader (telas do PC e tablet; fixado sempre fica) só pra quem tocou nos últimos 5 min, ou está mutado/no zero (`som` do `audio.py`; `DE_FUNDO` = nunca).
A do notebook é o "Painel do PC" (29/12/2026): argolas, internet e disco soltos, clima (Montes Claros) e tarefas nos cartões,
bloquear/reiniciar/desligar na gaveta (`gavetaEnergia`). Sinal nos faders e nas saídas da direita: mensagem `sinal`, 12x/s só pra
ela, tudo que se mexe nas telas usa o `relogio.js` (`vive()`: um passo de 40 ms, no mesmo instante nas três; `requestAnimationFrame` ou
relógio próprio pesa na placa).
**Fluidez** (31/12/2026, botão direito no fundo; `fluidez` no `desk.json`): "leve" (o padrão, o passo de 40 ms), "suave" (até 72 quadros por segundo) ou "máxima" (todos os
do monitor). Por isso o que anda faz a conta pelo tempo que passou (`dt`), nunca por passo. O `cada()` bate na virada certa do segundo: os relógios mudam juntos.
Número que muda nas telas anda até o valor novo, nunca pula (`anda()` em `note.js`): quero tudo suave, sempre.
**Luzes do fundo** (29/12/2026, `web/desk/luz.js` + `server/luz.py`): 4 luzes desfocadas na cor da capa atravessam as três telas como um
desenho só (posição contada no servidor, mensagem `luz` 10x/s); lentas (320 s a 110 s pra atravessar), sentem o clima da música
(cada trecho contra o resto dela) e pulsam no grave; cores: por padrão claros e escuros da cor da capa (`tonsDaCor`, pra
não mudar o tema), ou os tons vivos dela (`paletaDaCapa`); troca no botão direito do fundo, vale nas três (`luzes` no `desk.json`). Por cima do fundo tem um
grão fixo (`grao()`, o fundo da própria `#grade`): sem ele o degradê vira faixas nas minhas telas de 8 bits.
**Tela que ninguém vê para inteira** (29/12/2026): coberta por uma janela ou várias lado a lado, PC bloqueado ou monitor apagado
(`janelas.tapados`, mensagem `luz` com `para`, `cobre()` no `relogio.js`). Um quadro custa ~4 ms de processador, visto ou não: relógio
novo usa `cada()`, nunca `setInterval`. As telas dividem um processo do Chromium (`process-per-site`); barra, apps e Palco ficam em
outro (`partition: "sobre"`). Com monitores em duas placas de vídeo são **duas cópias do app** (a segunda com `--sobre`, `main.cjs`), cada janela
na placa do monitor dela: desenhada numa e mostrada na outra, o Windows copia a cada quadro (15% de um núcleo no `dwm`, e a tecla Windows perdia quadros).
O fundo em si não redesenha sem parar (só na troca de cor): o `dwm` ia de 10% a 35% da placa. Sem medidor de volume (`lvl`) e com animação/consulta em ritmo
baixo: a 25x por segundo travava o mouse. CSS: unidade `cq*` no próprio `.body` mede a janela.

Baterias: o `Listener.java` manda a cada 30 s `{aneis}` pro mesmo `POST /tablet` (tablet, caneta, fone). Os lados do
fone QCY vêm do BLE (`Fone.java`: anúncio 0x521C num endereço diferente do de áudio → serviço a001, característica
0008 = [esq, dir, estojo], bit 7 = carregando). Uma argola: meia de cada lado; um lado só = argola inteira com E/D. Com o fone ligado no notebook quem lê é o
`server/fone.py` (mesmo protocolo, chamado pelo `battery.py`).

O que toca no tablet também aparece no cartão do PC: o `Listener.java` manda pro `POST /tablet` (`server/tablet.py`)
a cada 2 s e recebe de volta os botões apertados no PC. Mesma regra do widget: PC tocando ganha.

**Barra da Mesa** (`fundo/barra.cjs` + `web/desk/barra.*` + `server/janelas.py`): o "Dock" na tela principal, por cima das
janelas, no lugar da barra do Windows (esconde a nativa; fica escondida e a tela toda livre, sobe com o Iniciar/tecla
Windows ou com o mouse no meio da borda de baixo; some em tela cheia). Liga
com `config/barra.on`; `Barra do Windows.bat` apaga o arquivo e devolve a do Windows. Programas fixos em `FIXOS`
(ou `config/barra.json`, que nasce quando eu fixo/tiro/arrasto algo: botão direito na barra ou na tela de apps;
jogo da Steam também). Win+1 a 9 abre na ordem da barra (`server/tecla.py`); programa fechado pula até a janela
aparecer. Armadilha: janela `focusable: false` do Electron come o apertar do mouse (nenhum clique chega): `barra.cjs`
devolve ele no `WM_MOUSEACTIVATE`.
Bateria do notebook sempre na barra; o clique abre o painel rápido (`.painel`, `server/controles.py`): Wi-Fi e Bluetooth (rádios do Windows,
por um PowerShell de 1 s: o pacote winrt deles puxaria versão nova dos outros), modo avião (interface não documentada do Windows) e brilho
(WMI, só a tela do notebook). A setinha de cada um abre a lista ali mesmo: redes (`server/wifi.py`; conecta só nas salvas, senha nova é na
tela do Windows) e aparelhos (`server/bluetooth.py`; conecta os de som, os outros ligam sozinhos). Nunca testar desligando de verdade: derruba a internet, o tablet e o fone.
**Manete** (Xbox/XInput; `server/manete.py` lê, a classe `Manete` do `app.py` escolhe a página, `web/desk/manete.js` anda com o
destaque `.mira`): botão Xbox (ou ☰ + ⧉ juntos) abre a tela de apps, em jogo de tela cheia só segurando; direcional/analógico anda, A abre,
B volta, X opções, Y todos os apps, LB/RB troca apps ↔ janelas (na área de trabalho, entre as telas), ☰ abre o menu do fundo; descer da
última linha entra na barra. Na tela inicial só funciona com a área de trabalho na frente. Não depende do foco da janela.
Num programa comum a manete vira mouse e teclado (`Mouse`): analógico esquerdo move, direito rola, A clica, X botão direito, B volta,
Y teclado na tela (`web/desk/teclado.js`, dentro da janela da barra; o do Windows parava a manete; quem digita é `janelas.digita`), setas, ☰ Enter, LB Esc, RB janelas; os dois analógicos apertados desligam/ligam.
Jogo (pasta da Steam/Epic/Xbox ou cobrindo a tela, `janelas._do_jogo`) não recebe nada disso. Com o PC trancado (`janelas.frente()` = "trancado") a Mesa não ouve a manete: ela é da tela de bloqueio.
A Steam disputava o botão Xbox: desliguei lá "Botão Guia coloca Steam em 1º plano" (Controle → avançadas).
**Bandeja** (seta ao lado da capa, `server/bandeja.py`): com a barra do Windows escondida o Windows 11 não entrega os ícones
dos apps em segundo plano. A Mesa cria uma janela `Shell_TrayWnd` na frente da do Explorer, anota os avisos dos programas
e repassa tudo. Por isso `FindWindow("Shell_TrayWnd")` acha a NOSSA: a do Windows é a que tem `TrayNotifyWnd` dentro.

**Tela de apps** (`fundo/menu.cjs` + `web/desk/menu.*` + `server/menu.py`), no lugar do Iniciar, ligada junto com a barra:
a tecla Windows sozinha (`server/tecla.py`, gancho de teclado) e o Iniciar da barra abrem; Win+E etc. seguem do Windows.
Só troca se a tela está conectada (senão abre o Iniciar normal). Fixados em `config/apps.json`; botão direito num app ou jogo = menu de opções (`opcoes()` em `ui.js`);
jogos = 3 mais jogados + últimos jogados na Steam + os de fora dela (`jogos.recentes()`; nomes pela loja,
guardados em `config/jogos/nomes.json`); reiniciar/desligar só segurando.

Rolar pra baixo (ou descer da prateleira na manete; subir no topo volta) mostra a biblioteca inteira (instalados, depois "Pra instalar": o clique abre a loja, que oferece
instalar): Steam e Epic, lidas dos arquivos que elas guardam no PC (`server/biblioteca.py`, sem internet nem senha);
a busca da tela também acha esses jogos, e faz conta (`conta.js`, sem `eval`: `12*3`, `15% de 200`; Enter copia). Xbox e outras lojas não entram (instalados, aparecem na lista de apps).

**Palco** (`fundo/palco.cjs` + `web/desk/palco.*`), no lugar da Visão de Tarefas: Win+Tab (engolido por `server/tecla.py`)
abre a lista de janelas com a escolhida grande, ao vivo (miniatura do DWM, desenhada pelo Windows por cima da
página). Tab/setas escolhem, Enter ou clique vai, Delete/× fecha a janela, Esc sai. Liga junto com a barra. Fica assim: não trocar o visual dele (pedido meu, 29/12/2026).

**Alt+Tab** (`fundo/troca.cjs` + `web/desk/troca.*`, 29/12/2026), engolido por `server/tecla.py` (classe `AltTab`): as janelas numa fila, a escolhida maior, todas ao vivo
(`fundo/miniaturas.cjs`: a página manda o lugar de cada uma a cada quadro). Quem toca música (só app de música, YouTube conta: `janelas.quem_toca`) tem o disco saindo de trás.
Animação "Voo" (escolhida por mim entre três, 31/12/2026): cada janela sai de onde está na tela, ou do ícone na barra se minimizada, e pousa na fila; a escolhida voa de volta pro lugar dela (minimizada, quem voa é a foto
dela, pelo `anima.cjs`). Apertar de novo com a fila fechando reabre de onde cada miniatura está (`ar` em `troca.js`). As miniaturas levam a cápsula junto.
Soltar o Alt vai pra janela, Esc desiste; no toque rápido a nova vem pra frente na hora e a de antes se desfaz por cima dela, sem a fila (`rapida()`). Num jogo, com programa de administrador na frente, ou com a Mesa fora, é o do Windows.
**Prévias na barra**: mouse parado num programa aberto mostra as janelas dele ao vivo (clique vai, × fecha), com as mesmas miniaturas.

**Cápsula** (`fundo/capsula-fio.cjs`, ligada pelo `fundo/capsula.cjs`; desenho em `fundo/pilula.cjs`; 29/12/2026): os botões de **cada** janela numa pílula, no lugar dos do
programa, solta ou maximizada, sempre à vista (a de trás, apagada). Pedido meu: colada na janela, nunca flutuando nem sumindo. São janelinhas do próprio Windows, sem página, numa thread
(`Worker`) só delas. Barra comum do Windows: o Windows mesmo pinta da cor da pílula (o 10 não deixa escolher a cor: lá ela vai pra versão escura, `escurece()`). Onde ficam os botões: pergunta à janela (`WM_NCHITTEST`), senão ao DWM, senão procura os três desenhos
na foto do canto (Discord). Sem botão, em tela cheia ou programa de administrador: sem cápsula. Liga com `config/capsula.on` (botão direito no fundo).
Arrastar: o aviso do Windows de que a janela andou chega meio milésimo depois, então enquanto ela anda a thread olha a posição sem parar (só aí gasta meio núcleo; parada, 0,3%). Nunca medir os
botões com o mouse apertado: cada pergunta espera o programa, e ela parava no caminho. Puxar pela pílula entrega o arrasto pro Windows (`AttachThreadInput` até soltar).
Animações: abrir (desenrola), maximizar, voltar e encaixar são **ao vivo**, na própria thread: o `palco`, uma janela vazia onde o Windows desenha miniaturas de tudo que está no monitor, e a
janela em tamanho real numa moldura que cresce ou encolhe. Nunca esticar o conteúdo. Vale também pra dois cliques e Win+seta (a do Windows mistura o texto dobrado); voltar do maximizado usa
uma foto da tela, tirada quando apertam a barra, e pelo teclado é na hora. Minimizar (gota) e fechar (borrada) são foto em WebGL (`fundo/anima.cjs` + `web/desk/anima.*`): a gota entra por
**trás do ícone do programa na barra**, cruzando de monitor se precisar (uma folha por monitor), e o ícone dá um pulinho. Falhou ou demorou, vai do jeito comum.
**Nenhuma animação de janela é pulada nem recomeça** (pedido meu, 31/12/2026): pedir o contrário no meio dá meia-volta de onde ela está, guardando a velocidade. Na gota é o "voo" (`voa()`/`vira()` em
`anima.cjs`, um por janela, vários juntos); no maximizar é o `caminho()` do `capsula-fio.cjs`. Animação nova segue isso.
Vale pras caixinhas também: as da barra e o menu do botão direito saem pelo caminho em que entraram (CSS com `@starting-style` e `allow-discrete`, nunca só `hidden`), e miniatura some de leve (`miniaturas.cjs`).
**Atalhos do Windows com animação** (31/12/2026; `atalho()` em `tecla.py` e em `janelas.py`, `todas()` em `anima.cjs`): Win+D, Win+M, Win+Shift+M, Win+Home, Win+↓ e Alt+F4. No D e no M quem esconde e devolve é o
próprio Windows (ordens 407, 419 e 416 pra barra dele), por baixo das fotos: assim ele guarda a ordem das janelas. Win+↑/←/→ e Win+Shift+←/→ são ao vivo no `muda()`. Em jogo tudo segue do Windows.
Fechou ou minimizou a última janela, o Windows põe o teclado no botão Iniciar da barra dele, escondida: `soltaTeclado()` em `barra.cjs` tira de lá. Se o Iniciar dele abrir, fica no `logs/fundo.log`.
Pra trazer janela pra frente usar a tecla 0xE8, nunca o Alt: ele abre o menu do programa e trava ele. Teste com janela: só nas que o próprio teste abriu (pelo processo), nunca
pelo título (29/12/2026: dois testes fecharam o meu Edge; o Discord com perfil vazio abre uma aba "Discord" no meu navegador). Electron de teste precisa do `CalculateNativeWinOcclusion`
desligado, como no `main.cjs`. Fechar o app com a thread no meio de uma chamada do Windows derruba com erro: `desliga()` espera ela sair.
A faixa de layouts do Windows (ao levar a janela ao topo ou parar no maximizar) foi desligada neste PC: `EnableSnapBar` e `EnableSnapAssistFlyout` = 0.

**Ilha** (pasta `ilha/`, do Gu; `fundo/ilha.cjs`; 31/12/2026): a Ilha Flutuante no topo da tela principal, com música, controles e notificações. É um programa à parte, aberto com o Electron
das telas (não precisa do `Instalar.bat` dela) e com o ajudante em C# dela. Liga com `config/ilha.on` (botão direito no fundo, ou "Fechar a ilha" nela). Com a variável `MESA_PAI` ela sai junto com
as telas e se tira do início do Windows. Não aparece em print: pra ver, abrir com `--remote-debugging-port`.
A capa e a hora são uma peça só, que viaja entre os tamanhos (`LUGAR` em `ilha.js`); o mouse só abre a versão média se parar nela 0,16 s. As abas são no jeito "Luz" (31/12/2026): cor da capa, nome na escolhida, clarão no clique, e a página troca por desfoque. Só elas: os botões de dentro das páginas ficam como estão (pedido meu). Capa do YouTube: a do Windows tem 150×83, então o `main.js` pergunta o vídeo à Mesa (`/ilha/video`) e baixa a grande. Notificação aparece **só na ilha** (pedido meu): o
`balao.cs` deixa a janela do balão do Windows transparente enquanto ela está aberta e devolve ao fechar (o `ShowBanner` do registro o Windows não relê). Aviso desenhado pelo próprio programa (Steam, NVIDIA) não passa por aí. Veio por `git subtree`, com o histórico dele; novidade do repositório dela:
`git subtree pull --prefix=ilha https://github.com/luizgubatera10/ilha-flutuante main`. O `Atualizar.bat` e o `Instalar.bat` de dentro de `ilha/` são só da versão avulsa.
Novidades de 31/12/2026 (cada uma num arquivo, lista em `ilha/CLAUDE.md`): volume nela quando muda por tecla ou programa, e a roda do mouse em cima dela mexe nele; aba Tempo; ponto do microfone (laranja)
e da câmera (verde) em uso; graus do clima (`GET /ilha/estado`); contagem e fogos na virada do ano; "Movimento máximo" no botão direito dela (desligado: as barrinhas no passo de 40 ms).

**Bloqueio** (`Bloqueio da Mesa.ps1 [-Remover]`, pede administrador; `config/bloqueio.on`, 29/12/2026): a tela viva (`web/desk/bloqueio.*`) fica **por cima da tela do PIN do Windows**, no
Win+L, no "Bloquear" e antes do primeiro login. Quem tranca e confere o PIN é o Windows; mexer o mouse só mostra o campo no disco (pedido meu: nunca cair na do Windows). Falhou qualquer coisa, ou Esc:
fica a do Windows até destrancar. **Antes de mexer, ler `docs/tela-de-bloqueio.md`**: como funciona, como testar sem trancar e o que o Windows apronta. Diário: `C:\Program Files\Mesa\bloqueio\dados\bloqueio.log`.
Roda como SYSTEM naquela pasta: nada dele pode ficar em pasta que programa comum escreve (a chegada ele abre com a minha conta). Mudou a página: nada a fazer (vem da Mesa, e fica guardada em `dados\web` pra antes do login). Mudou o
`fundo/bloqueio/Vigia.cs` ou o `main.cjs`: rodar o ps1 de novo.
**Toca-discos** (31/12/2026, o rascunho A que escolhi; `web/desk/toca-discos.js`, `sons.js`): cada número do PIN empurra o disco inteiro 30°, com som; errou, ele treme, arranha e volta tudo; acertou,
toca uma musiquinha (menos se já tem música tocando) até a Mesa abrir **inteira**, o disco desce e o fundo com a hora encolhem até virar a ilha. Do PIN certo em diante é outra janela, já na área de
trabalho: `fundo/chegada.cjs`, pronta por baixo e igual, quando o Windows troca de tela: **ninguém pode ver a emenda nem ouvir a música recomeçar**. Ao ligar o PC a música começa já no
"Bem-vindo", e quem abre a chegada é o vigia; ela já liga a Mesa, antes da tarefa do login (só uma fica: `sozinho()` no `vigia.py`). Quem toca é a chegada, até com o PC trancado; antes do primeiro login, a tela do PIN (o processo de som dela roda fora do cercado do Chromium: dentro, ali, ele não acha a placa). Entrou mal? `logs/chegada.log`. Clique ou Esc pula. No layout Vinil o disco inteiro também gira; no cartão, só o selo.
**Pela manete** (pedido meu: a sequência de botões do Windows, no nosso visual): 1 a 4 no direcional (↑ ← ↓ →), 5 LT, 6 RT, 7 LB, 8 RB, 9 Y, 0 X; B ou ⧉ apaga, ☰ confirma; o número apertado não acende (tem gente
olhando). Campo de senha (não PIN) fica com o do Windows. Com mais de um monitor o céu é um só: gira em volta do disco, e os do lado mostram a continuação dele, sem morros (`?lado=e|d`). O céu é `ceu.js` +
`borrao.js` (WebGL); a foto dele (`fundo/ceu.cjs` + `server/bloqueio.py`) é o que aparece ao ligar o PC até a tela abrir. Ao ligar o PC, e com uma tela só, ela desenha por software: pela placa do notebook, ali, ou cai ou congela a imagem (01/01/2027).

**Quarto da Noru** (widget `noru`, em qualquer tela): corpo vazio e transparente; o app 3D da Noru
(`C:\Modelos Noru`) põe a janela do quarto por baixo das janelas, em cima desse espaço. A página manda
`{t:"noru-rect", tela, x, y, w, h, vw, vh, sx, sy, sw, sh}` (px da página; `s*` = px de verdade na tela do
Windows, só quando roda no app `fundo/`) ao montar/mover/redimensionar e `{t:"noru-cores", cores}`
quando o fundo troca de cor; o servidor (`server/noru.py`) guarda e serve
`GET http://127.0.0.1:8070/noru/estado` (só deste PC, CORS `*`, só lê memória, o app consulta 2x/s):
`{"rect": {"tela","x","y","w","h","vw","vh","sx"?,"sy"?,"sw"?,"sh"?} | null, "cores": ["#rrggbb", ...2 a 4], "grave": 0..1}`.
`cores` = os dois brilhos do fundo (cor da capa e ela a 70%); `grave` = `Teclado.grave()`, o pulso do K617
(0 com o teclado desligado, pausado ou no modo capa). O rect é o da última página que mandou: uma
prévia aberta em outro tamanho sobrescreve (por isso vai `vw`/`vh` junto; prévia não tem `sx`...).

## Design (aprovado)
Controlador de hardware preto fosco (Boss / Novation Launch Control / Elektron). LEDs só brancos,
monocromático, com duas exceções: fundos coloridos opcionais dos pads e o "tocando agora", que pega a
cor da capa/miniatura (fundo e brilho em volta, como o YouTube) e pode virar P&B (tecla nos controles
no A, toque na barra no B; salvo em `mesa.mono`). Capas de fader claras, teclas de borracha. Fontes self-hosted: Inter, IBM Plex Mono, Silkscreen.
Ícones Lucide em `web/icons/sprite.svg` (adicionar símbolos novos lá). Antes de UI, seguir as skills
do CLAUDE.md global (impeccable etc.).

## Como testar
- **Antes de dizer que está pronto: `Checar.bat`** (ruff, pytest em `tests/`, ESLint; não liga nada).
  Regras, dívidas e revisão de segurança: `docs/quality.md`. Como o projeto foi configurado: `docs/setup.md`.
- Pergunta sobre o código ("quem chama X", "o que depende de Y"): `graphify query "..."` (grafo em
  `graphify-out/`, fora do git; refazer com `graphify update .`). Ler o arquivo continua valendo pro detalhe.
- **Playwright com o Edge** (`channel="msedge"`), nunca o Chrome. Screenshots: deitado 1000×600 @2x,
  em pé 600×1000 @2x (+ desktop). Página: `https://127.0.0.1:8443/?layout=e` (ignore_https_errors).
- **Eu costumo estar ouvindo música**: não mutar o master nem tocar som nos testes. Edge de teste com
  `--mute-audio`. Não mandar estado falso de YouTube pro `/yt` enquanto tem aba real tocando (o tablet
  de verdade pisca entre os dois vídeos).
- Nunca testar reiniciar/desligar/bloquear o PC. Pads que abrem apps fechados vão abrir de verdade.
- **O que tranca, instala serviço ou driver, ou mexe no registro: num Windows Sandbox**, nunca neste PC (gostei muito desse jeito, 30/12/2026). `tests\sandbox.ps1 -Abre`,
  `-Roda 'comando'` ou `-Roda arquivo.ps1`, `-Fecha`; o que ele não imita e as manhas estão em `docs/tela-de-bloqueio.md`.
- Ferramentas de teste ficam no scratchpad (cliente WS do estado, screenshots).

## Armadilhas já resolvidas (não repetir)
- `sys.coinit_flags = 0` antes de importar comtypes/pycaw (senão o WinRT trava: "Nada tocando").
- Edge aberto pelo Playwright não aparece no controle de mídia do Windows.
- CSS: variável que usa outra variável resolve no elemento onde é declarada.
- `RoGetActivationFactory` precisa de COM inicializado na thread.
- Chrome Android só instala PWA sem barra de URL em HTTPS confiável → Tailscale.
- Pipe do Discord: ler e escrever no mesmo handle em threads diferentes trava no Windows → uma
  thread só, com fila de escrita e PeekNamedPipe.
- YouTube no tablet: player 480×270 de verdade reduzido por CSS (cortado 18% nas bordas), só aparece
  4 s depois de tocar (some a camada de controles); legenda desligada no player.
- `[hidden]` precisa de `display:none !important` (as teclas têm display próprio).
- pythonw não tem console: stdout/stderr vão pro `logs/mesa.log`.
- Mesa não ligava no login pelo atalho da pasta Inicializar: o Windows às vezes nem passa pela pasta
  (07/12: só rodou as chaves Run) ou desativa o atalho (StartupApproved 03). Virou tarefa agendada;
  o `Iniciar com o Windows.ps1` apaga o atalho velho. Conferir com `Get-ScheduledTask 'Mesa (servidor)'`.
- Saber o que demora na subida do servidor: `logs/subida.log` (quanto cada import levou na última). Nunca `faulthandler.dump_traceback_later`: no
  Python 3.14 ele derruba o processo no meio dos imports (só quando demora, ou seja, no login; quem pegou foi o Sandbox).
- Mesa "caída" no launcher do tablet com o servidor de pé: bateria do Notebook aparecendo = conectado;
  "nada tocando" pode ser o Windows sem sessão de mídia (conferir com winrt antes de mexer).
- Tela inicial do app (Home + papel de parede) roda numa thread só: coisa animando atrás da gaveta
  trava a rolagem. Medir com `adb shell dumpsys gfxinfo com.mesa.widget` (reset antes).
- Editar arquivo com `Get-Content`/`Set-Content` no PowerShell 5 estraga acentos e fim de linha:
  usar a ferramenta de edição.
- Sombra do vidro dos widgets cortada (aparece um quadrado): o pai precisa de `setClipChildren(false)`
  (a `layer` e a `Cell` em `Home.java`).
- Consulta repetida ao Windows sai cara, e às vezes quem paga é outro processo (medir o `Audiosrv` e o `dwm` junto): o `soundcard`
  perguntava o período da placa ~1000x por segundo (`calmo()` em `rta.py`); o pycaw lê todas as propriedades de cada aparelho (varrer
  só os ids); `process_iter` com `cmdline` leva 2 s (pedir o nome, e a linha de comando só de quem interessa); PowerShell ou
  `nvidia-smi` a cada tanto viraram `cfgmgr32` e `nvml.dll`.
- Edge que não deixa arrastar a janela e prende o mouse até o Alt+Tab (29/12/2026): não era a Mesa. O `msedge.exe` principal ficava em 100% de um
  núcleo num experimento da Microsoft (`PinpointMediaControlsStableAB`, com YouTube/Spotify aberto). Desligado neste PC pela política
  `ExperimentationAndConfigurationServiceControl` = 1 (`HKLM\SOFTWARE\Policies\Microsoft\Edge`). Ela só vale depois de apagar,
  com o Edge fechado, a lista que ele já tinha baixado (`VariationsSeedV2`, `VariationsSafeSeedV2` e `VariationsRuntimeSeedV2` em `User Data`).
- .bat que roda `git pull` é reescrito no meio da execução (o cmd lê aos pedaços → "-only não é
  reconhecido"): `Atualizar.bat` e `Atualizar tudo.bat` se copiam pro `%TEMP%` e rodam de lá
  (guarda `MESA_COPIA`, pasta em `MESA_DIR`), chamando os outros .bat com caminho completo.
- `.ps1` com acento precisa de BOM UTF-8 (um só: dois BOMs quebram o PowerShell 5).

## Comunicação
pt-BR, direto. Decisões de produto são minhas: perguntar antes. Commits: `Área: o que mudou`.

Quarto da Noru: `/noru/estado` também manda `musica` (título, artista, tocando, capa) quando há mídia, e `GET /noru/capa` (só deste PC, CORS `*`) devolve a capa atual pra tela do PC dela.

Microfone da Noru: `web/desk/meq.js` (botão no cartão do meio, só neste PC) fala direto com o cérebro dela (`ws://127.0.0.1:12500`, mensagens `mic`); o filtro fica em `C:\Noru\cerebro\filtro.py`. Painel aberto (`ctx.tapar`) tira o quarto 3D da frente.
