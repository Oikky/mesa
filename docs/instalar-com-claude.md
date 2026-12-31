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
Procurar a pasta da Mesa: a tarefa agendada `Mesa (servidor)` diz onde está; senão, `%USERPROFILE%\Mesa`.

- **Já tem:** conferir `git status --short` (tem que estar vazio; se não, mostrar pra pessoa e perguntar) e rodar
  `git pull --ff-only`. O resto (dependências, reinício) é no passo 2.
- **Não tem:** instalar o que faltar com `winget install -e --id Git.Git` e `Python.Python.3.14`, abrir outro
  terminal e `git clone https://github.com/Oikky/mesa "$env:USERPROFILE\Mesa"`.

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
