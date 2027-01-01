# Pra fazer — Mesa

Ler no início de todo chat. Riscar (`[x]`) o que terminar e anotar a data.

## Esperando o usuário
- [x] **Ramo `gu/fluidez-e-ideias`, do Gu, junto na `main` (31/12/2026)**: consertos em toda a Mesa e na Ilha (o que era cada um está nos commits), Fluidez no botão direito do fundo
      ("leve" continua o padrão), widgets Contagem (fogos no Ano Novo) e Notas, conta na busca da tela de apps, e as novidades da Ilha. Nada muda sozinho nas telas de ninguém.
- [ ] Depois de juntar, recarregar a extensão (1.6.3) em `edge://extensions`; F5 nas abas.
- [ ] Conferir no uso (só testado no Windows 10, sem bateria e sem manete): cápsula, "Terminal" e notificações da barra no Windows 11; PIN e desligar pela manete; mixer depois de reiniciar o som.
- [x] Claude do projeto no git (`.claude/`: skills, agentes, plugins e regras; 31/12/2026), pro Gu trabalhar com o mesmo contexto. Pasta padrão agora é `C:\Mesa`.
- [x] A Mesa do dono também foi pra `C:\Mesa` (31/12/2026). A pasta velha (`Downloads\Mesa Tablet`) ficou de reserva, sem os `.on`: apagar quando o dono disser.
- [ ] Dono: no Edge, remover a extensão antiga e carregar `C:\Mesa\extension`; F5 nas abas.
- [x] Ilha Flutuante do Gu dentro da Mesa (31/12/2026, `ilha/` + `fundo/ilha.cjs`), liga e desliga no botão direito do fundo. Gu convidado como colaborador.
- [x] Ilha: abas arrumadas, capa e hora viajando entre os tamanhos, menos processador, e notificação só nela (31/12/2026).
- [x] Alt+Tab com a animação "Voo" (31/12/2026): cada janela sai do lugar dela na tela e pousa na fila. Toque rápido, apertar de novo no meio, Palco, caixinhas da barra e menus sem corte. Conferir no uso: toque rápido e escolher uma minimizada.
- [ ] Animações de janela (31/12/2026): conferir com os monitores ligados o Win+D com janela em mais de uma tela e o Win+Shift+seta (só testado num monitor).
- [ ] Ilha: conferir no uso se ela não atrapalha a tela de apps, o Palco, a cápsula e jogo em tela cheia; notificações e Bluetooth nela.
- [x] Cápsula no lugar dos botões de cada janela (29/12/2026, `fundo/capsula-fio.cjs`), solta ou maximizada, com maximizar ao vivo e minimizar entrando no ícone da barra. Conferir no uso:
      Discord logado (os ícones do lado dos botões), Steam, Spotify, WhatsApp, Office, jogo em janela.
- [x] Tela de bloqueio nova (29/12/2026): por cima da do Windows, no Win+L, no "Bloquear" e antes do primeiro login, com o PIN digitado nela. Conferida neste PC, inclusive reiniciando. Se algo
      sair errado a do Windows aparece sozinha (ou Esc), e o motivo fica em `C:\Program Files\Mesa\bloqueio\dados\bloqueio.log`.
- [x] Bloqueio "Toca-discos" (31/12/2026): o disco responde ao PIN, com som, e depois do PIN certo toca até a Mesa abrir e vira a ilha (`fundo/chegada.cjs`).
- [x] Toca-discos sem emenda (31/12/2026): a música começa com o PIN certo (ligando o PC, ainda no "Bem-vindo") e o disco passa da tela de bloqueio pra área de trabalho no mesmo ângulo.
      Testado com trava e reinício de verdade no Sandbox (`tests\bloqueio\testar.ps1 -Ligando`). Neste PC o segundo disco ficou pronto 5 a 9 s antes da troca de tela.
- [x] Som das teclas do PIN no Win+L (31/12/2026): sai pelo segundo disco. Medido neste PC trancado: as teclas saíram nas caixas, a primeira menos de 0,1 s depois de apertada.
- [ ] Som das teclas ao ligar o PC: o processo de som do Chromium não achava a placa na tela do PIN por rodar cercado (sandbox); tirado em 01/01/2027, e no Win+L ela já abriu. Falta ouvir numa ligada.
      No diário, "som na primeira tecla: …, saída 41 ms" (ou 42) = saiu; 30 ms = placa de mentira, mudo.
- [x] Mesa mais rápida no login (01/01/2027): do PIN até ela abrir inteira, 12 s (10 deles são o "Bem-vindo" do Windows); antes, 21 s e 44 s. O servidor subia em 11 a 17 s e agora em 3,8. Era o
      antivírus conferindo arquivo por arquivo: o vigia já lia eles antes do PIN, mas antes de o antivírus ligar; agora lê de novo (a segunda volta leva uns 6 s no diário, e é a que vale).
- [x] PIN pela manete na tela de bloqueio (29/12/2026): a sequência de botões do Windows em volta do vinil. Neste PC a manete assumiu e destrancou na primeira (diário, 23:28). Um céu só nos três monitores.
- [x] Imagem da tela de bloqueio travando ao digitar, ligando o PC e no Win+L (31/12/2026 e 01/01/2027): era o `disable-direct-composition`, posto pra placa de vídeo do notebook não cair ali ("GPU crashed 34").
      Agora, com uma tela só e ao ligar o PC, ela desenha por software; e o vigia confere a tela a cada tecla ("a imagem parou" no diário). Filmado no Sandbox: 21 de 21 teclas apareceram.
- [ ] Tela de bloqueio com uma tela só e música tocando: por software o disco girando gasta uns 90% de um núcleo (pela placa, 7%). Achar um caminho pela placa que não caia nem congele (candidatos em
      `docs/tela-de-bloqueio.md`), ou girar mais devagar sem ninguém por perto.
- [ ] Visual novo na linha da colagem que mandei (retrato em blocos, papel, título espaçado; `config/bloqueio/ideias/furina-colagem.webp`, fora do git): começar por rascunhos, **só depois de eu liberar**.
- [x] Win+Tab de volta ao antigo; a fila com o disco em quem toca música foi pro Alt+Tab, e a barra ganhou prévia das janelas (29/12/2026). Conferir no uso: tocar no Spotify, e com janela minimizada.
- [x] Widget "Vistos há pouco" e layout "Vinil" na tela do meio (29/12/2026), pelo botão direito.
- [x] **App v18, som do tablet** (31/12/2026): APK gerado e no git; os tablets oferecem a atualização. Instalada a v18, desinstalar o app separado "Som do tablet" (`com.mesa.som`).
- [ ] Som do tablet no aparelho: "Trocar saída" abre a janela do Android? Mutar o microfone vale numa call? (só testado em Android simulado)
- [ ] App v17 (28/12/2026), Mesa por dentro do app: conferir trocar imagem de pad (escolher arquivo) e renomear canal (teclado).
- [ ] Teclado K617: em 31/12/2026 o Fn parou (Fn+W saía "w") e voltou religando o cabo. Se repetir, testar com a Mesa sem escrever nele (sem `config/teclado.on`): as cores vão até 20x por segundo.
- [ ] Teclado K617 na cor da música (13/12): cor do fundo pulsando nos graves (botão na capa troca pro desenho); EQ do teclado no botão ao lado: testar o "ouvir"; conferir no teclado (ritmo,
      digitação sem engasgo, religar o cabo).
- [x] Tela da direita "Mesa de som" (28/12/2026): volume solto, cartões pretos, dB no EQ (dois cliques = zero), call em avatares, fila na gaveta.
- [ ] Tela da direita: conferir numa call de verdade do Discord (só testado com gente de mentira).
- [x] Tela do notebook no mesmo visual: "Painel do PC" (29/12/2026).
- [ ] Painel da barra (29/12): testar desligar/ligar Wi-Fi, Bluetooth e modo avião de verdade, trocar de rede e conectar um fone (só testado sem mudar o estado).
- [ ] Luzes do fundo (29/12): sentir se o mouse e os jogos seguem lisos; brilho e velocidade no gosto.
- [x] Mesa mais leve (29/12/2026), sem mudar o visual: servidor de 35% pra 10% de um núcleo (e o serviço de Áudio do Windows de 28% pra
      2%), telas que ninguém vê param, página do tablet dorme em silêncio, 470 MB a menos de memória reservada no servidor.
- [x] Tecla Windows engasgando (29/12/2026): cada janela na placa de vídeo do monitor dela (duas cópias do app). A tela de apps não perde mais
      quadro, e o gerenciador de janelas do Windows gasta a metade.
- [x] Edge prendendo o mouse ao arrastar (29/12/2026): experimento da Microsoft, desligado por política neste PC (ver Armadilhas no CLAUDE.md).
- [x] Página do tablet conferida no aparelho (29/12/2026): dorme em silêncio (de 18% pra 2% de um núcleo), acorda com o som, e com música
      gasta a metade (de 130% pra 65%).
- [ ] Conferir no uso (29/12): bateria dos dois lados do fone QCY ligado no notebook.
- [ ] Abrir a tela de apps depois de um tempo parado ainda perde 2 a 5 quadros no começo: parece ser a placa da NVIDIA acordando. Sempre foi assim.
- [ ] Tarefas da tela do notebook: ainda são os exemplos (`config/tarefas.json`).
- [x] Cidade do clima: Montes Claros (29/12). (Branch `tela-pc` juntado no `main` em 28/12, pro amigo receber.)
- [ ] Fundo próprio (`fundo/`, 18/12, sem o Wallpaper Engine): testar com as 3 telas ligadas (só deu pra
      testar com o notebook sozinho), Win+D, e reiniciar o Explorer (as janelas voltam sozinhas em 2 s?).
      Amigos sem Node não têm o app (só quem roda o `Tela no PC.ps1`).
- [ ] Instalar o **Equalizer APO** no notebook (download aberto no navegador em 22/10; rodar o instalador,
      marcar a saída no Configurator, reiniciar o PC).
      Depois o cartão "EQ · saída" ao lado dos faders vira o equalizador (escreve `mesa.txt` na pasta
      config do APO). Testar mexendo de leve, com música baixa.
- [ ] Recarregar a extensão em `edge://extensions` (↻ no card da Mesa) — **versão 1.5.0 (volume, medidor e saída por aba; fila do YouTube pelos dados) pede acesso
      a todos os sites** (precisa pra mexer no volume de qualquer aba): aceitar. Depois dar F5 nas abas
      que já estavam abertas (sem F5 a aba aparece, mas só o mute funciona; o painel avisa).
- [x] Spotify conectado (22/10/2026). Era: criar o app em developer.spotify.com (redirect `http://127.0.0.1:8070/spotify/callback`,
      Web API), Client ID já no `.env` (22/10). Falta: redirect URI no dashboard + autorizar em http://127.0.0.1:8070/spotify/login no notebook.
      Passo a passo no fim do `PROMPT.md`. (Abas já abertas no Edge em 22/10/2026.)
- [x] Discord conectado (22/10/2026). Era: criar o app em discord.com/developers (OAuth2: Client ID + Reset Secret, redirect
      `http://127.0.0.1`). Client ID e Secret já no `.env` (22/10); falta conferir o redirect e "Conectar" no painel e aprovar no
      Discord do notebook.
- [x] Hook do RTK instalado (27/10/2026).
- [x] Plugins carregados e Context7 testado (27/10/2026).
- [x] Correção de segurança: **aprovado o código de pareamento** (27/10/2026). Fazer agora (ver "Próximo").

## Amigo (Luiz) usando a Mesa — 22/10/2026
- [ ] 27/12: layout do Windows no PC dele (telas, barra, tela de apps; sem a Noru): o Claude dele segue
      `docs/instalar-com-claude.md`. Falta ele rodar e contar o que quebrou.
- Tablet dele (06/12): **Redmi Pad SE** 11", 8 GB, 256 GB (Snapdragon 680, GPU fraca, tela 1920×1200
  90 Hz). Gaveta de apps travava (vídeo no WhatsApp); correção no app v6 (já no GitHub, app v7).
- [ ] Ele atualizar: tecla de atualizar da Mesa no tablet (PC dá git pull) → "Atualização do app" na
      tela inicial. 6 → 7 ainda vai pelo navegador (a v6 baixa pelo Chrome); da v8 em diante é dentro
      do app (1ª vez o Android pede "liberar a Mesa a instalar apps", depois só "Atualizar").
- [ ] Perguntar se a gaveta de apps ficou lisa no Redmi. Se ainda pesar: propor "modo leve" (relógio
      de ponteiro/vinil a menos fps, papel de parede sem animação contínua) — decisão do usuário.
- [ ] 06/12: ele vai instalar o app Android pelo `/app` e escolher entre os rascunhos B+C do widget (resposta no WhatsApp).
- [ ] Testar no tablet: botões do cartão (tocar/pular) com música, cartão em pé (o fundo só desenha deitado).
- Repo público: https://github.com/Oikky/mesa (branch main). Ele instalou em `C:\Users\luizg\Mesa`
  com `Instalar.bat`, usa **Opera** e a **própria rede Tailscale** (`Instalar.bat --tailscale`).
- Pra mandar atualização pra ele: commit + `git push` daqui; ele toca na seta do tablet ou roda
  `Atualizar.bat`. Mudou a extensão → ele precisa recarregar em `opera://extensions`.
- Status: Discord dele conectado (faltava o Redirect `http://127.0.0.1` no app do Discord).
  Spotify dele levou 429 e o Spotify mandou esperar 1 h (versão antiga perguntava demais; já corrigido).
- [ ] Confirmar com ele depois da 1 h: fila do Spotify e do YouTube aparecendo no Opera. Se não,
      pedir o texto de http://127.0.0.1:8070/diag do PC dele.
- [x] 05/12/2026: ele só conseguia "atalho" (abria pelo IP). Popup de instalar (commit 320eb3a) levou
      pro endereço do Tailscale (`pcluizin-1…ts.net:10443`) e instalou. Se "não abrir": o app do
      Tailscale do tablet dele desliga sozinho.
- [x] 05/12/2026: **layout do Luizin** (`?layout=g`, ou dois dedos: A → B → Luizin): abas Mixer/Clock,
      trava no fader do Main, Clock = relógio + capa com vinil (selo retrô) + faders do Main e dos apps
      tocando + RTA de verdade (`server/rta.py`, numpy + soundcard: o Atualizar.bat instala).
- [ ] Conferir o RTA com música tocando (faixa -50..-6 dBFS em `rta.py`; ajustar se ficar baixo/estourado).
- [ ] Se o Spotify der 403 "conta não liberada": ele está usando o Client ID de outra pessoa → criar
      o app dele (developer.spotify.com, redirect `http://127.0.0.1:8070/spotify/callback`).

## Próximo
- [ ] 27/12: conferir no próximo login de verdade se as telas e a tela de apps abrem rápido (religando na mão: telas
      em ~1 s, servidor em ~2 s; antes o servidor esperava 10 s e levou 24 s) e se os ícones não quebram mais.
- [ ] Luiz: rodar `Atualizar tudo.bat` no PC dele (cria a tarefa de ligar no login) e atualizar o app
      por dentro (7 → 12). Ele vai ver o cartão virar widget e os atalhos virarem apps na grade.
- [ ] Testar no tablet com música tocando: "Tudo junto" pulando sozinho pro PC/tablet quando começa a
      tocar; botões do cartão (PC e tablet); arrastar item pra borda passando de página; tela em pé;
      menu de app na tela inicial e desinstalar até o fim.
- [ ] Conferir no próximo login de verdade se a tarefa `Mesa (servidor)` ligou a Mesa sozinha.
- [ ] Causa do crash da Mesa: 06/12 22:30 conferido: desde o vigia (19:02) nenhum crash de verdade
      (sem `Fatal Python error`; o único "servidor saiu" tinha código -1 = `Stop-Process` do
      `Parar Mesa.bat`). Agora o log tem hora no "Mesa rodando" e no "servidor saiu". Se cair de novo:
      código ≠ -1 + pilha do faulthandler logo acima → atacar o módulo (COM/áudio/WinRT).
- [ ] Widget/launcher: play não funciona quando só a extensão vê o YouTube (Windows já largou a sessão
      da aba pausada). Precisa de um comando novo na extensão (play/pause na aba) + `/widget` mandar pra ela.
- [ ] Conferir a reconexão do `media.py` quando o serviço de mídia do Windows reinicia (log `[media] … - reconectando`).
- [ ] Arquivos soltos fora do git: `web/rascunhos-suspensa.html` (rascunho, 04/12) e `rw1-4.png` — perguntar se sobe ou apaga.
- [ ] Tela inicial do tablet (app v4): montar a tela do usuário com os widgets novos da Mesa (Tocando
      agora, Vinil, Relógio, Calendário, Baterias) e testar no tablet: tocar play/próxima nos widgets,
      esticar e conferir o desenho, widget de outro app entrando depois do CRIAR (correção do "cancelado"),
      tirar com ×, continuar lá depois de reiniciar, modo retrato.
- [ ] Avisar o Luiz: existe o código do tablet opcional (desligado por padrão); se quiser, liga em
      http://127.0.0.1:8070 no PC dele, passo 4.
- [ ] Testar volume por aba de verdade (depois de recarregar a extensão): duas abas tocando, sub-faders,
      painel do Edge, mute nativo, aba com WebAudio (jogo de navegador), Spotify Web.
- [ ] Conferir no Discord se o volume das pessoas bate (a call real veio com 200 = máximo da escala).
- [ ] Testar saída por aba de verdade (primeira vez num site: permitir o microfone no Edge do notebook).
- [ ] Testar a call do Discord de verdade (fotos, quem fala) e o medidor das abas com o Edge real.
- [ ] Testar os pads novos de verdade (Create 26.2 pelo CurseForge, OBS pelo atalho, Discord, VS Code).
- [ ] Ideia pra depois: "sub-canais" em outros apps com várias sessões de áudio do mesmo .exe.

## Depois
- [x] Lenovo travando (04/12/2026): o grão do fundo (SVG feTurbulence) era refeito a cada quadro na
      tela 2560×1600; foi pra uma camada própria (`.device::before`). Relógio do player e marca de pico
      só mexem no DOM quando mudam. Era ~20 fps com a GPU a 158% de CPU; agora ~30 fps e o vídeo tocando.
- [ ] Testar de verdade no Lenovo (TB336FU): vários dedos ao mesmo tempo, tela cheia, tela sem apagar,
      reconexão, vídeo sincronizado, painel, segurar pra reiniciar/desligar.
- [ ] Testar Spotify e Discord com as contas reais (ainda não rodaram com dados de verdade).
- [ ] Testar no tablet: barra lateral e gaveta (puxar, abas Saídas/Mic/Faders), três dedos pra cima
      (A <-> B, com animação), controles por cima da capa no A, cor da capa, banco de mics (arrastar
      pra baixo traz os mics).
- [ ] Conferir no tablet a fila na barra lateral (capinhas; tocar numa toca ela). No A cabem ~3, o resto rola.
- [ ] Apagar os layouts antigos O/A/C/D (CSS/JS); hoje só abrem pelo `?layout=` no endereço.
- [ ] Pads: hoje o layout E mostra só os 9 primeiros; decidir se tem página extra ou rolagem.
- [ ] Pad "Mime" do desenho: descobrir o que é (app/atalho) e o que o painel dele deve mostrar.

## Próximo
- [ ] Sugestões nos outros pads: Discord (servidores/canais), OBS (cenas), etc.
- [ ] Spotify: autorizar a Mesa de novo (segurar o pad do Spotify > "Autorizar no notebook") pra
      aparecer o que tocou antes (permissão nova `user-read-recently-played`).

## Feito (resumo)
- 07/12/2026: App v10: sombra do vidro dos widgets não corta mais (era o quadrado). v11: segurar um
  app (gaveta ou tela inicial no modo edição) abre menu com pôr na tela, informações e desinstalar;
  app desinstalado some da grade. v12: bateria da caneta (Bluetooth PERIPHERAL) no widget de baterias.
  Mesa liga no login por tarefa agendada `Mesa (servidor)` (sem janela) em vez do atalho da pasta
  Inicializar. `Atualizar tudo.bat` novo; os .bat de atualizar rodam de uma cópia no `%TEMP%`.
- 06/12/2026: atualização por dentro do app testada (v7 → v8 no Lenovo: liberar fonte → Atualizar → v8).
  App v9, tela inicial nova: páginas (arrastar pro lado, + Página, página vazia some), grade de células
  com o mesmo espaço entre itens na horizontal e na vertical e sem sobrepor (cai no lugar livre mais
  perto, com prévia tracejada), apps soltos na grade sem moldura (segurar na gaveta põe na página),
  cartão hora + música virou widget (`Tile` "card*": PC, Tablet, Só a hora e "Tudo junto" que troca
  arrastando e segue o que começa a tocar). Papel de parede só faz o fundo. Tocar em widget não abre
  mais a Mesa (só os botões fazem algo). Gaveta opaca.
- 06/12/2026: Mesa caindo sozinha (crash nativo sem rastro): vigia em `app.py` religa o servidor e
  `faulthandler` grava a pilha no log; `media.py` reconecta quando o serviço de mídia do Windows reinicia.
  App v6: widget abre direto o WebAPK (sem o Chrome na frente), música pausada continua no widget,
  gaveta de apps lisa (ícones em cache, widgets e papel de parede pausam atrás dela; 36 → 8 ms por quadro).
  `/widget` usa a aba do YouTube da extensão quando o Windows não tem sessão de mídia.
  App v7 (commit b356659): atualização baixa e instala por dentro do app (PackageInstaller, sem navegador).
  Mesa não ligava no login: o Windows tinha o atalho desativado (StartupApproved = 03); reativado.
- 06/12/2026: tela inicial da Mesa com widgets (commits def4ef9 e b9cbc97, app v4): widgets de qualquer
  app (galeria em sanfona por app, Mesa primeiro, com prévia), grade de pontinhos pra alinhar, mover/esticar/×,
  cartão arrastável; 5 widgets próprios ao vivo (`Tile.java`). Texto de atualização mandado pro Luiz no chat.
- 06/12/2026: app Android da Mesa (`android-widget/`, commit 907e8b7): widget Vidro único, papel de parede
  animado (60 fps), tela inicial própria (gaveta puxando pra cima, atalhos fixados), Ajustes (endereço,
  permissões, visual). Amigo instala por `https://<pc>.ts.net:10443/app`; app avisa atualização
  (somar 1 em `android-widget/VERSION` + `sh build.sh` antes de subir). Explicação + rascunhos mandados pro Luiz.
- 06/12/2026: widgets da Mesa na tela inicial do Lenovo (app nativo `android-widget/`, 3 rascunhos: Player, Volume, Barra) lendo `GET/POST /widget`. Falta: escolher o favorito, endereço configurável (hoje fixo no Tailscale deste PC), testar os botões com música.
- 03/12/2026: tablet novo Lenovo TB336FU configurado: Tailscale (`lenovo-idea-tab`), Mesa instalada
  como app pelo Chrome (WebAPK, tela cheia), notificações do Chrome recusadas.
- 27/10/2026: polimento do A/B: nome dos pads sempre embaixo e no tamanho do pad (quebra em 2 linhas
  em vez de cortar), pontinhos do "tocando agora" no topo da capa no A, painel em pé menor (27%) pra
  dar curso aos faders.
- 27/10/2026: código do tablet **opcional** (`server/pairing.py`, desligado por padrão; liga/desliga em
  http://127.0.0.1:8070, passo 4; ligado = `config/pair.txt`). Ligado, o tablet digita uma vez e guarda
  num cookie. Sempre valem: Origin checado no /ws e /pair, endpoints da extensão recusam sites,
  /padbg e /icon só servem imagens.
- 27/10/2026: vibe-coding-toolkit (prompt 12) aplicado: `Checar.bat` (ruff + 21 testes pytest + ESLint),
  `docs/quality.md` e `docs/setup.md`, Graphify (grafo do código, fora do git), uv e RTK instalados,
  revisão de segurança de base (privada). Propostas separadas: quebrar `web/app.js`, winrt 4.x.
- 22/10/2026: segurar um pad (e soltar sem arrastar) abre as sugestões dele por cima dos pads:
  YouTube (o que passou no notebook, `config/history.json`), Spotify (tocou há pouco + playlists),
  Create 26.2 (mundos; escolher marca como último jogado com cópia `level.dat_mesa` e abre o jogo),
  VS Code (pastas recentes). Editar o pad: lápis na gaveta. Fila da barra anda suave (anel desliza,
  lista sobe); arrastar o player funciona no tablet; três dedos sem filter/blur (fluido).
- 22/10/2026: EQ saiu da tela (o servidor continua com `eq.py`). Faders com largura padrão (112 px,
  encolhem até 84 se faltar lugar); L/R também na aba (extensão 1.6.0: StereoPanner; recarregar + F5).
  Canal chega abrindo espaço e sai apagando/encolhendo, vizinhos deslizam. Mute = tecla do tamanho do
  fader com ícone, clara quando mudo. Segurar no nome: renomear, fixar (fica apagado sem som) ou
  arrastar pra mudar a ordem (`chpin`/`chorder` em `config/channels.json`, chave `_order`).
  Fila na barra em grupos (YouTube, Spotify, Discord), com as capas que cabem divididas entre eles.
  Vídeo do A em 16:9. "Tocando agora": só troca de app se o Windows ficar 5 s no outro; arrastar pro
  lado escolhe o app (pontinhos embaixo). Dependência nova: `winrt-Windows.Foundation.Collections`.
- 22/10/2026: medidor da aba (extensão 1.5.1) não fica mudo quando o YouTube troca de música (o
  `<video>` troca a trilha de áudio; o medidor agora passa pra trilha nova). Recarregar a extensão + F5.
- 22/10/2026: canais acendem na cor do app enquanto têm som (sobe devagar, desce mais devagar).
  Balanço L/R por app e no master (régua embaixo do nome; arrastar, dois toques centraliza).
  Cartão do EQ ao lado dos faders quando sobra espaço (some com muitos canais ou no banco de mics).
  Pads: mais fileiras quando cabe (até 15), vazias com "+". B: barra de teclas igual à da direita,
  sem a marca; vídeo na barra do player sem a miniatura atrás; fila na barra lateral.
- 22/10/2026: "tocando agora" no estilo do Spotify (A: cartão do mini player com controles por cima
  ao tocar; B: barra do player, vídeo 16:9 pequeno no lugar da capa), cor ambiente da capa/miniatura
  com P&B opcional. Teclas do rodapé viraram barra lateral no A (abas que abrem sozinhas na gaveta,
  sem empilhar parte nova). Pads quadrados e maiores. Aba do navegador igual aos outros faders.
  Banco de mics invertido (arrastar pra baixo traz os mics) e indicadores viraram mic/caixa de som.
  Três dedos com animação. E → "A" nos nomes. Spotify: a fila da playlist voltou (o Spotify desligou
  `/playlists/{id}/tracks`, que respondia 403 "Forbidden"; agora é `/items`).
- 22/10/2026: deitado, o painel da direita virou gaveta: trilho fino com os ícones de cada parte
  (quem fala na call aparece embaixo); arrastar pra esquerda ou tocar abre por cima do centro, pra
  direita ou tocar no fundo fecha. Pedido direto (rodapé, nome do canal) abre; pad só pisca o LED do
  ícone no trilho. Saídas abrem como gaveta também. Capa grande na tela, transporte no estilo do
  mini player do Spotify (play num círculo claro). Tocar em MESACONTROL não troca mais layout: três
  dedos pra cima alternam E <-> B. B refeito em cima do E (`data-deck="b"`): trilho à esquerda com as
  teclas do rodapé e a marca em pé, faixa de cima com tela larga + transporte + knob do volume geral.
- 22/10/2026: fila do YouTube lida dos dados do YouTube (`extension/yt-data.js`, mundo da página):
  vem completa até em aba de fundo, com nome do canal (antes lia a tela, que monta aos poucos).
  Parte do Spotify aparece quando a conta diz que está tocando (`spnow`, vale pro Spotify Web/Opera);
  a do YouTube quando a extensão diz que tem vídeo tocando. Diagnóstico em http://127.0.0.1:8070/diag.
- 22/10/2026: pronto pra compartilhar: repositório git próprio (main), `Instalar.bat`/`instalar.py`
  (venv, dependências, chaves no terminal, ligar com o Windows), `Atualizar.bat` (pull + deps +
  reinicia; avisa se a extensão mudou), aviso de versão nova no tablet (tecla com seta no rodapé,
  `server/updates.py`), README pro amigo. Config pessoal fica fora do git (.gitignore).
- 22/10/2026: painel sem rótulos e sem parte vazia (sem nada aberto a coluna some e faders/pads
  crescem); cada parte minimiza no cabeçalho (lembrado em `mesa.folded`; a call minimizada mostra as
  fotinhas). Pessoas da call viram faders depois do Discord (0–200). Banco de mics na coluna dos
  faders: arrastar pra baixo troca (som sobe, mics entram), LEDs na borda mostram/trocam o banco.
  Lista não rolava: `.track` do fader pegava os itens da lista (agora `.fader .track`).
  Sliders do painel não pulam mais durante o arrasto (`data-drag`).
- 22/10/2026: painel dividido em até 3 partes (o que toca · call do Discord · o que eu abri), tecla de
  mic no rodapé (mic padrão do Windows com volume/mute/medidor; mic e saída do Discord com volume,
  via `SET_VOICE_SETTINGS`), saída por aba (chip do fader da aba; `setSinkId` na página — o Edge pede
  permissão de microfone uma vez por site pra mostrar as saídas; extensão 1.4.0).
- 22/10/2026: medidor por aba (extensão 1.3.0: `captureStream()` dos `<video>/<audio>` + analisador no
  ganho do WebAudio, 10x/s pelo WS `/ext`). Call do Discord assume o painel ao entrar: fotos em grade,
  anel pulsando em quem fala, toque na pessoa = volume/mute dela. Pads: segurar e arrastar troca de
  lugar (`padMove`), segurar e soltar abre o editor.
- 22/10/2026: imagens prontas pros pads em `web/pad-presets/` (logos YouTube/Spotify, ícones de
  Discord/VS Code/OBS, foto de fone e de Acer Nitro, print da Create; créditos no CREDITOS.txt),
  escolhíveis no editor. Pads novos: VS Code, Create 26.2 (abre pelo CurseForge,
  `curseforge://launch-game?instanceId=<guid>&gameId=432`), Discord, OBS.
- 22/10/2026: config dos canais no notebook (`config/channels.json`: `name`, `hidden`, `icon`; chaves
  .exe, `master`, `dev:<id>`, `site:<domínio>`): painel "Canais" (tecla do olho) esconde qualquer
  fader, inclusive o Main, e renomeia (lápis) apps, abas, Main e saídas. Pads com fundos prontos
  (`"bg": "preset:<nome>"`, 8 neutros + 8 coloridos) escolhidos no editor; os 5 pads ganharam cor.
- 22/10/2026: volume por aba do navegador (extensão 1.2.0: script na página ajusta `<video>/<audio>`
  e WebAudio; mute é o nativo da aba), sub-faders das abas no mixer depois do canal do navegador,
  abas no painel do app do navegador (toque no nome de um canal abre o painel dele), tecla de olho
  no rodapé pra escolher quais faders aparecem, fader só arrasta
  pegando na capa (passar o dedo no trilho rola a fileira), borda esmaecida quando tem mais faders.
- 22/10/2026: vídeo do YouTube na tela (extensão + player sincronizado), iniciar com o Windows,
  ícone por canal (trocável), layouts A–E, tela 16:9, pads no início + fundo de imagem,
  layout E do desenho com painel (YouTube/Spotify/Discord/app), recarregar sozinho no tablet.
