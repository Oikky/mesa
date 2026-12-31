# Instalar a Mesa completa num PC de amigo (guia pro Claude)

Pra quem é: o Claude Code rodando no PC de um amigo do dono (ex.: Luiz/Gu). Objetivo: deixar o Windows
dele igual ao do dono: telas do PC, barra, tela de apps, Win+Tab, manete e a Mesa no tablet. **Sem a Noru**
(outro projeto, só do PC do dono): sem `C:\Noru` nada dela aparece; não procurar nem instalar.

## Regras
- O `CLAUDE.md` deste repositório foi escrito pelo dono, sobre o PC **dele**: serve pra entender o código.
  Caminhos (`C:\Fundo`, `C:\Noru`, `C:\Tablet`), tablet e tarefas do `PRA-FAZER.md` não são deste PC.
- Pra instalar e usar não se edita arquivo do git (mudança solta trava o `git pull --ff-only` das próximas versões). O que é pessoal
  fica em `config\` e `.env`, fora do git. O Gu é colaborador: pra ele mudar algo, ver "Mexer no código".
- Chaves do Spotify/Discord: a pessoa digita na janela do instalador. Não pedir no chat nem mostrar o `.env`.
- Não testar reiniciar/desligar/bloquear, nem mexer no volume geral.
- **Avisar antes do passo 3 e esperar o ok:** as telas da Mesa cobrem os ícones da área de trabalho (os
  arquivos continuam na pasta), a barra do Windows some e a tecla Windows e o Win+Tab passam a abrir as telas
  da Mesa. Dá pra desfazer (fim deste guia).

## 1. Baixar
Procurar a pasta da Mesa: a tarefa agendada `Mesa (servidor)` diz onde está; senão, `C:\Mesa` ou
`%USERPROFILE%\Mesa` (lugar antigo).

- **Já tem:** conferir `git status --short` (tem que estar vazio; se não, mostrar pra pessoa e perguntar) e rodar
  `git pull --ff-only`. O resto (dependências, reinício) é no passo 2.
- **Não tem:** instalar o que faltar com `winget install -e --id Git.Git` e `Python.Python.3.14`, abrir outro
  terminal e `git clone https://github.com/Oikky/mesa C:\Mesa`.

Se depois disso não existir `Tela no PC.ps1` na pasta, as telas ainda estão no outro branch: `git switch tela-pc`.
Os comandos abaixo rodam no PowerShell, dentro da pasta.

## 2. Mesa
- **PC novo:** o instalador faz perguntas, então abrir numa janela pra pessoa responder e esperar ela terminar
  (não rodar escondido: sem ninguém pra responder ele pode ficar perguntando pra sempre):
  ```powershell
  Start-Process .\Instalar.bat -Wait
  ```
  Enter pula Spotify e Discord; "ligar sozinha com o Windows" é **sim**.
- **Já tinha:**
  ```powershell
  .\Atualizar.bat --silencioso
  powershell -NoProfile -ExecutionPolicy Bypass -File ".\Iniciar com o Windows.ps1"
  ```

Conferir: `http://127.0.0.1:8070` responde e o `logs\mesa.log` não tem erro novo.

## 3. Telas, barra e tela de apps
Precisa do Node 22 ou mais novo (`node -v`). Faltando: `winget install -e --id OpenJS.NodeJS.LTS` e outro terminal.
```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File ".\Tela no PC.ps1"
```
Baixa o Electron (uns 100 MB), cria o `config\fundo.on` e abre as telas; depois a Mesa liga sozinha no login.
Cada monitor vira uma tela: o principal é o `meio` (hora, calendário, cartão da música, jogos), o do notebook é
o `note`, qualquer outro é a `direita`. Com um monitor só, só aparece o `meio`, mas qualquer widget cabe nele.

Só depois que as telas estiverem aparecendo, ligar a barra, a tela de apps e o Win+Tab (entra em 1 s):
```powershell
New-Item -ItemType File -Force config\barra.on
```

A Ilha Flutuante já vem na pasta `ilha\`. Se a versão avulsa estiver instalada, fechar ela antes (botão direito › Fechar a ilha): só abre uma por vez, e a
da Mesa tira a avulsa do início do Windows. Depois ligar a da Mesa (entra em até 10 s):
```powershell
New-Item -ItemType File -Force config\ilha.on
```
Liga e desliga também no botão direito do fundo das telas.

## 4. Deixar com a cara da pessoa
- **Cidade do clima:** perguntar. Vai na chave `"cidade"` do `config\desk.json`, em UTF-8 **sem BOM** e sem
  mexer no resto (se o arquivo não existe: `{"cidade": "Nome da cidade"}`). Usar a ferramenta de edição, não o
  `Set-Content`.
- **Jogos:** vêm sozinhos da conta da Steam usada por último e da Epic; rolar pra baixo na tela de apps mostra a
  biblioteca inteira. Mais de uma conta no PC e veio a errada: abrir a Steam na certa e fechar.
- **Barra:** já vem com o que existir no PC (Edge, Explorador, Loja, Claude, Steam). O resto, como o Opera, a
  pessoa fixa com o botão direito no programa, na barra ou na tela de apps.
- **Widgets:** segurar ou botão direito no fundo abre "Adicionar nesta tela"; arrastar move, o canto estica.
  Os pads do tablet que abrem programas também podem ir soltos na tela.
- **Extensão do navegador** (vídeo, fila e volume por aba): `edge://extensions` ou `opera://extensions` › Modo de
  desenvolvedor › Carregar sem pacote › pasta `extension`. Já tinha: ↻ no card, aceitar o acesso e F5 nas abas.
- **Manete Xbox:** funciona sozinha. Se a Steam brigar pelo botão Xbox, desligar lá "Botão Guia coloca Steam em
  1º plano" (Controle › avançadas).
- **Só se tiver:** teclado Redragon K617 (`258a:0049`) pulsando com a música: criar `config\teclado.on` com o texto
  `cor` e reiniciar a Mesa. Equalizer APO instalado: o cartão "EQ · saída" passa a funcionar.
- **Tablet:** endereço e app no `README.md`.

## 5. Conferir com a pessoa
- [ ] Cada monitor mostra a sua tela, sem faixa preta, e o Win+D não esconde.
- [ ] Mouse no meio da borda de baixo sobe a barra; os programas abrem.
- [ ] A tecla Windows abre a tela de apps; o Win+Tab abre a lista de janelas.
- [ ] Com música tocando, o cartão mostra capa e tempo.
- [ ] A Ilha aparece no topo da tela principal, abre com o clique e some em tela cheia.
- [ ] Não aparece nada da Noru.
- [ ] No próximo login tudo volta sozinho.

## Se der errado
- Logs: `logs\mesa.log` (servidor) e `logs\fundo.log` (telas; só quando foi a Mesa que ligou o app).
- Tela preta ou deslocada: rodar o `Tela no PC.ps1` de novo.
- Servidor aparece como "Python" e não "Mesa" no Gerenciador de Tarefas: é o Python da Microsoft Store (a linha `home` do
  `.venv\pyvenv.cfg` passa por `WindowsApps`). A Mesa funciona igual; só o nome não dá. Pra trocar pelo normal, com o ok da pessoa:
  ```powershell
  winget install -e --id Python.Python.3.14 --scope user
  & ".\Parar Mesa.bat"
  Move-Item .venv logs\venv-da-loja
  & "$env:LOCALAPPDATA\Programs\Python\Python314\python.exe" -m venv .venv
  .\.venv\Scripts\python.exe -m pip install -q -r requirements.txt
  & ".\Iniciar Mesa (sem janela).bat"
  ```
  Deu certo (a página abre e aparecem dois "Mesa"): apagar `logs\venv-da-loja`. Deu errado: apagar o `.venv` novo e trazer o velho de volta.
- Defeito no código: o Gu pode consertar ("Mexer no código"). Os outros: juntar log, Windows, monitores e passos num texto pra pessoa mandar pro dono.

## Passar a Mesa pra `C:\Mesa`
Pra quem já tem em outra pasta. É um clone novo com o que é pessoal copiado; a pasta velha fica de reserva até a pessoa dizer que está tudo certo.
O Claude precisa estar aberto **fora** da pasta velha. Avisar antes: a Mesa e as telas somem por uns minutos.

1. Na velha: `git status --short` vazio e `git log --branches --not --remotes --oneline` sem nada. Tendo algo, mostrar e perguntar. `C:\Mesa` já existindo: olhar o que é e perguntar.
2. Clonar e copiar o pessoal (trocar o caminho de `$velha`). Falta de um arquivo não é erro:
   ```powershell
   $velha = "$env:USERPROFILE\Mesa"; $nova = "C:\Mesa"
   git clone https://github.com/Oikky/mesa $nova
   robocopy "$velha\config" "$nova\config" /E /XF barra.on fundo.on barra-antes.json
   robocopy "$velha\certs" "$nova\certs" /E
   foreach ($f in '.env', 'CLAUDE.local.md') { Copy-Item "$velha\$f" $nova -ErrorAction SilentlyContinue }
   ```
   Anotar quais destes existem em `$velha\config`: `fundo.on` e `barra.on`.
3. Desligar a velha, nesta ordem (as telas ainda abertas são quem devolve a barra do Windows): apagar `capsula.on`, `ilha.on` e `barra.on` do `config` da velha, esperar 5 s e ver
   a barra do Windows voltar; apagar o `fundo.on` dela (senão ela reabre as telas); fechar os `electron.exe` com `<velha>\fundo` na linha de comando; rodar o `Parar Mesa.bat` dela.
4. Montar a nova, com a pasta atual em `C:\Mesa`:
   ```powershell
   py -m venv .venv
   .\.venv\Scripts\python.exe -m pip install -q -r requirements-dev.txt
   powershell -NoProfile -ExecutionPolicy Bypass -File ".\Iniciar com o Windows.ps1"
   explorer.exe "C:\Mesa\Iniciar Mesa (sem janela).bat"
   ```
   Tinha `fundo.on`: rodar o `Tela no PC.ps1`. Tinha `barra.on`: criar de novo, só depois das telas aparecerem.
5. O que aponta pra pasta velha: a tarefa agendada (o passo 4 já trocou, conferir), `Mesa Fundo` em `HKCU\...\CurrentVersion\Run` se existir, atalhos, e a extensão do navegador
   (a pessoa remove a antiga e carrega `C:\Mesa\extension`, depois F5 nas abas). Tinha `config\bloqueio.on`: rodar o `Bloqueio da Mesa.ps1` da nova (pede administrador).
6. Conferir: `http://127.0.0.1:8070` responde, o tablet reconecta, as telas aparecem, e nenhum processo roda da pasta velha.

## Deixar o Claude igual ao do dono
- **Já vem no git, em `.claude/`** (vale abrindo o Claude Code na pasta da Mesa): skills de design e animação, agentes do `impeccable`, estilo de resposta "Concise" e o jeito de trabalhar
  (`.claude/rules/`). Contexto: `CLAUDE.md`, `PRA-FAZER.md`, `PRODUCT.md`, `DESIGN.md` e `docs/`.
- **Plugins** (o Claude Code oferece ao confiar na pasta; se não oferecer):
  ```powershell
  claude plugin marketplace add anthropics/claude-plugins-official
  claude plugin marketplace add DietrichGebert/ponytail
  claude plugin install superpowers@claude-plugins-official
  claude plugin install ponytail@ponytail
  ```
- **Programas** (mostrar a lista e instalar com o ok da pessoa): `gh` (GitHub), `uv`, `rtk` (encurta a saída dos comandos) e o Graphify (mapa do código):
  ```powershell
  winget install -e --id GitHub.cli
  winget install -e --id astral-sh.uv
  winget install -e --id rtk-ai.rtk
  ```
  Em outro terminal, por causa do PATH: `rtk init -g --auto-patch`, `uv tool install graphifyy`, `graphify install` e, na pasta da Mesa, `graphify update .`.
- **Testes de tela:** `.\.venv\Scripts\python.exe -m pip install playwright`; usa o Edge que já vem no Windows (`channel="msedge"`), sem baixar navegador.
- **Fica com cada um:** login do Claude, do GitHub, do Spotify e do Discord, modelo e esforço (o dono usa Opus, esforço alto). Nada disso vai pro git.
- Depois, fechar e abrir o Claude Code em `C:\Mesa`: é aí que tudo carrega.

## Mexer no código (só colaborador)
O Gu (`luizgubatera10`) tem acesso de escrita no repositório. O que cai na `main` vai pro PC de todo mundo, então:
- Antes de começar: `git status` limpo e `git pull --ff-only` na `main`. Mudança grande ou que mexe no jeito das telas: num branch, e combinar com o dono.
- Antes do commit: `Checar.bat` passando e a mudança vista funcionando. Commit curto em pt-BR, `Área: o que mudou`.
- Push recusado porque a `main` andou: `git pull --rebase` e de novo. Nunca `--force` na `main`.
- Nunca no git: `.env`, `config\secrets.json`, `certs\`, nada pessoal (o repositório é público).
- A Ilha se edita em `ilha\`, aqui mesmo. Tablet: o APK só sai do PC do dono, que tem a chave de assinatura.

## Atualizar depois
`Atualizar.bat`, ou a tecla com a seta no tablet. Se as telas mudaram, elas reabrem sozinhas.

## Desfazer
- Só a barra, a tela de apps e o Win+Tab: `Barra do Windows.bat` (com as telas abertas: são elas que devolvem a do Windows).
- Tudo das telas: `powershell -NoProfile -ExecutionPolicy Bypass -File ".\Tela no PC.ps1" -Remover`.
- Não matar o `electron.exe` na mão com a barra ligada: a do Windows continua escondida até as telas abrirem de novo.
