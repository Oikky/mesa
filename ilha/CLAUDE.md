# Ilha Flutuante

Ilha no topo da tela para Windows 10/11: Electron, mais um ajudante em C# compilado no próprio PC. Fale em português simples: quem usa pode não saber programar.

## Instalar para alguém

Use quando a pessoa pedir para instalar a ilha. Só funciona em Windows 10 ou 11.

1. Diga o que vai ser instalado: Git e Node.js (se faltarem, pelo winget) e a ilha em `%USERPROFILE%\Ilha Flutuante`. O Windows pode pedir permissão; quem clica em **Sim** é a pessoa.
2. Confira `git --version` e `node --version`. Instale só o que faltar:

   ```powershell
   winget install -e --id Git.Git --accept-source-agreements --accept-package-agreements
   ```

   ```powershell
   winget install -e --id OpenJS.NodeJS.LTS --accept-source-agreements --accept-package-agreements
   ```

   O terminal aberto não enxerga o que acabou de ser instalado. Acrescente ao PATH dele: `$env:PATH += ";$env:ProgramFiles\Git\cmd;$env:ProgramFiles\nodejs"`.
3. Baixe. Se a pasta já existir com `.git` dentro, rode `git pull --ff-only` nela em vez de clonar. Se existir sem `.git`, pergunte antes de mexer.

   ```powershell
   git clone https://github.com/luizgubatera10/ilha-flutuante "$env:USERPROFILE\Ilha Flutuante"
   ```

4. Prepare, sem perguntas (baixa uns 150 MB; pode levar alguns minutos):

   ```powershell
   & "$env:USERPROFILE\Ilha Flutuante\Instalar.bat" --sem-abrir
   ```

5. Pergunte se a ilha deve abrir junto com o Windows. O padrão é sim. Se a resposta for não, avise que é só desmarcar **Iniciar com o Windows** no botão direito da ilha.
6. Abra pelo Explorer, para a ilha não depender do terminal nem fechar com ele:

   ```powershell
   explorer.exe "$env:USERPROFILE\Ilha Flutuante\Iniciar Ilha Flutuante.bat"
   ```

   O `explorer.exe` costuma devolver código 1 mesmo quando dá certo.
7. Confira depois de uns 8 segundos. Tem que haver processos `electron` e um `ajudante` dessa pasta:

   ```powershell
   Get-Process electron, ajudante -ErrorAction SilentlyContinue | Where-Object Path -like "*\Ilha Flutuante\*"
   ```

8. Conte como usar: passar o mouse, clicar para abrir, botão direito para as opções, `Atualizar.bat` para pegar versão nova.

Não desligue antivírus nem outra proteção para instalar. Se algo for bloqueado, mostre a mensagem e deixe a pessoa decidir.

## Mexer no código

- `app/main.js`: janela, menu, atalhos e a lista de comandos permitidos para o ajudante. Comando novo precisa entrar nessa lista.
- `app/index.html`, `ilha.css`, `ilha.js`: a parte visual. `app/preload.js`: ponte entre as duas.
- `app/*.cs`: o ajudante (volume, brilho, música, Wi-Fi, Bluetooth, notificações, botões). Troca linhas JSON com o `main.js`. `app/compilar.js` monta sozinho quando um `.cs` muda, com o compilador do .NET que já vem no Windows: só aceita C# 5.
- Cada novidade tem o arquivo dela, com o visual em `app/novas.css`: `nivel.js` + `volume.cs` (volume, brilho e roda do mouse), `tempo.js` (aba Tempo), `uso.js` + `uso.cs` (microfone e câmera), `clima.js` + `clima-mesa.js` (graus, só dentro da Mesa) e `festa.js` (virada do ano). Elas se penduram em `ganchos`, do `ilha.js`.
- O que anda até um valor usa o `suave.js`: um laço só, no quadro do monitor, que para sozinho. Com a ilha parada nada pode ficar rodando além do que já roda.
- Para ver a virada do ano sem esperar, abra a ilha com a variável `ILHA_AGORA=2026-12-31T23:59:45`.
- Não há testes automáticos. Rode a ilha para conferir.
- Os `.bat` só levam texto sem acento e terminam as linhas em CRLF.
- Não teste modo avião, hotspot ou desligar o Wi-Fi sem avisar: derruba a internet da pessoa.
