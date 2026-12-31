# Tela de bloqueio: como funciona e como foi testada

Feita em 29/12/2026. A regra que mandou em tudo: **nunca trancar, reiniciar ou desligar o PC do dono pra testar**. O que
precisava da trava de verdade foi feito num **Windows Sandbox**, um Windows descartável que já vem no Windows 11 Pro. O mesmo
truque serve pra qualquer coisa que mexe no Windows inteiro: serviço, driver, registro, instalador.

## Como funciona

1. **Win+L** (ou o "Bloquear" da Mesa): quem tranca é o Windows. A tela do PIN dele (`LogonUI`) fica embaixo, funcionando.
2. O serviço `MesaBloqueio` (roda como SYSTEM) mantém um **vigia** na área segura, `winsta0\winlogon`, onde programa comum não
   entra. Trancou, o vigia cobre tudo de preto na hora e abre a tela viva: `main.cjs` (Electron) com `web/desk/bloqueio.html`.
3. O vigia lê a tela do Windows pela **acessibilidade**: quantas bolinhas há no campo e a mensagem de erro. Conta isso pra
   página, uma linha por aviso (`campo`, `erro`, `espera`, `mexeu`, `monitor`, `manete`). Quem confere o PIN é o Windows.
4. **Tudo que falha cai na tela do Windows**: Esc, Electron fechou ou travou, serviço caiu, o Windows pediu outra coisa. O
   vigia e o Electron ficam num grupo que morre junto, então nunca sobra uma tela nossa sem ninguém por trás.
5. **Manete:** um botão por número. Ela é lida direto do aparelho (HID), uma thread só anota os botões e outra escreve no campo.
6. **Ao ligar o PC** é o mesmo caminho, mas a página vem da cópia guardada em `dados\web`: a Mesa ainda não está no ar.

7. **Deu o PIN certo**, o Windows fecha a área segura na hora, e a nossa tela some junto. Quem segue dali é outra janela, a
   **chegada** (`fundo/chegada.cjs`, a mesma página com `?chegada`): o app das telas abre ela na área de trabalho assim que o PC
   tranca, e quando ele destranca ela já está lá. Fica até a Mesa abrir inteira (`aberta()`: servidor com todas as telas, a do
   meio desenhada, barra e ilha) e vira a ilha. Clique ou Esc pula; no máximo 40 s; jogo em tela cheia não recebe. Ao ligar o PC
   ela só nasce quando o app das telas abre, um pouco depois do login: até lá aparece o Windows.

| Arquivo | O que é |
|---|---|
| `fundo/chegada.cjs` | a janela do PIN certo até a Mesa abrir |
| `web/desk/toca-discos.js`, `sons.js` | o disco que responde ao PIN, e os sons (feitos na hora, sem arquivo) |
| `Bloqueio da Mesa.ps1` | compila e instala em `C:\Program Files\Mesa\bloqueio` (pede administrador; `-Remover` desfaz) |
| `fundo/bloqueio/Vigia.cs` | o serviço e o vigia |
| `fundo/bloqueio/main.cjs` | a janela em cada monitor |
| `web/desk/bloqueio.*`, `ceu.js`, `borrao.js` | o desenho |
| `C:\Program Files\Mesa\bloqueio\dados\bloqueio.log` | o diário: tudo que aconteceu em cada trava, com a hora |

## O que testar onde

| Quero ver | Comando |
|---|---|
| Se nada quebrou (trava de verdade, senha, manete, quedas; ~4 min) | `tests\bloqueio\testar.ps1` |
| Investigar à mão, com a trava de verdade | `tests\bloqueio\testar.ps1 -SoAbre`, depois `tests\sandbox.ps1 -Roda ...` |
| Os monitores e a placa de vídeo deste PC | `.venv\Scripts\python tests\bloqueio\monitores.py foto.jpg` |
| Só o desenho | Edge em `http://127.0.0.1:8070/desk/bloqueio.html` (`?lado=e`, `?lado=d`, `?foto`) e, no console, `bloqueio('campo','PIN','3')` |
| O que aconteceu no PC de verdade | o diário. Só o dono tranca |

`monitores.py` usa outro truque do Windows: uma **área de trabalho escondida** (`CreateDesktop`). A tela abre de verdade, nos
monitores e na placa de verdade, mas ninguém vê. Foi assim que deu pra saber que a faixa preta do notebook era do desenho, e não
da janela. Depois do nome da foto vão os avisos que o vigia mandaria, tipo `"campo|PIN|2" "manete|a"`.

## O Sandbox, passo a passo

`tests\sandbox.ps1` serve pra qualquer teste, não só este:

1. `-Abre`: um Windows limpo em 15 a 30 s, atrás das janelas e sem internet. A pasta `%TEMP%\mesa-sandbox` daqui é `C:\m` lá.
   `-Leitura @{ 'C:\lá' = 'C:\aqui' }` empresta outras pastas, sem deixar escrever.
2. `-Roda 'comando'` ou `-Roda arquivo.ps1`: um ouvinte lá dentro pega o `.ps1` que cai na pasta, roda e devolve o que saiu.
   Já é administrador e segue funcionando com a tela trancada.
3. `-Fecha`: some tudo. Um por vez: o Windows não abre dois.

Pra mexer na tela do PIN não basta ser administrador: tem que ser **SYSTEM, na área segura**. O `Mao.exe` (`Mao.cs`) faz isso:
uma tarefa agendada roda ele como SYSTEM e ele se reabre em `winsta0\winlogon` (`lanca`). Dali digita, aperta a manete virtual,
congela a tela do Windows e fotografa. O roteiro é uma linha: `l e4000 b1 b2 b256 b32768 b16` liga a manete, espera 4 s e aperta
↑ ↓ LB Y ☰. A lista de passos está no topo do `Mao.cs`; a função `Mao` do `dentro.ps1` mostra como chamar.

### O que o Sandbox não imita, e o jeito

- **PIN:** lá só há senha. O `testar.ps1` troca uma palavra na cópia do `Vigia.cs` pra ela contar como PIN.
- **Sessão do console:** a de lá é remota. O `testar.ps1` também troca isso na cópia.
- **Placa de vídeo:** o Electron só abre com vídeo por software (chaves no `testar.ps1`). Velocidade e cor, só no PC de verdade.
- **Manete:** o driver virtual ViGEmBus já instalado neste PC é copiado pra lá e vira uma manete de verdade pro Windows. Só a
  tecla que o Windows manda junto (`VK_GAMEPAD_*`) não sai: o `Mao` manda.
- **Janela mexida:** se arrastarem a janela do Sandbox, a resolução muda no meio do teste.
- **Notebook na bateria:** o Sandbox também fica, e aí tarefa agendada não roda sem `-AllowStartIfOnBatteries`.

### Antes do primeiro login

O `testar.ps1` não cobre. É à mão, com o Sandbox do `-SoAbre` (cada passo por um `-Roda`):

```text
0. instalar a tela lá dentro: & 'C:\m\projeto\Bloqueio da Mesa.ps1'
1. o ouvinte passa a subir como SYSTEM junto com o Windows:
   Register-ScheduledTask ouvinte -Trigger (New-ScheduledTaskTrigger -AtStartup) -User SYSTEM -RunLevel Highest `
     -Settings (New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries) `
     -Action (New-ScheduledTaskAction -Execute powershell -Argument '-NoProfile -ExecutionPolicy Bypass -File C:\m\ouvinte.ps1')
2. pedir a senha ao ligar: em HKLM:\SOFTWARE\Policies\Microsoft\Windows NT\Terminal Services, fPromptForPassword = 1 (DWord)
3. Remove-Item C:\m\out\pronto; shutdown /r /f /t 1. Volta na tela de login, sem ninguém na conta, e o próximo -Roda espera por ele
4. no mesmo -Roda, que agora já é SYSTEM (a sessão expira em 1 ou 2 minutos, e a senha voltou à original):
   net user WDAGUtilityAccount Teste123
   C:\m\Mao.exe lanca roteiro C:\m\boot.txt e6000 k09 e7000 fligou 'dTeste123~' e7000 fentrou
   (k09 é o Tab: lá o cursor nasce no nome do usuário, e a nossa tela só entra com o campo da senha em foco)
```

Ali a acessibilidade não lista a tela (erro 0x80040154), só diz quem tem o foco: é o "lendo só pelo foco" do diário.

## O que fez diferença pra achar os defeitos

- **Desconfiar da imitação.** Com uma manete de mentira (um arquivo no lugar do XInput) passou 13 de 13, e no PC de verdade não
  apareceu a nossa tela. Com a manete virtual, o defeito apareceu.
- **Rodar de novo depois de passar.** Dois defeitos só apareciam às vezes. Lote com o mesmo roteiro 5 a 10 vezes, rápido e devagar.
- **Diário detalhado só na cópia do Sandbox.** Linhas a mais no `Vigia.cs` de lá (botão visto, foco, bolinhas) mostram onde some.
- **Provocar o azar.** Congelar o `LogonUI` por 0,9 s (passo `z900`) imita o monitor acordando, e sempre dá o defeito.
- **Comparar dois caminhos no mesmo instante.** XInput e HID lado a lado mostraram qual dos dois mentia.

## O que o Windows apronta (não descobrir de novo)

- Com a tela do PIN na frente, o XInput às vezes responde "tudo solto", sem erro. O HID vê sempre. Num Sandbox novo, na
  primeira vez que a manete liga, acontece sempre: é o jeito de reproduzir.
- O teclado de manete do Windows é o `TabTip` (`IPTip_Main_Window`): fica por cima de tudo e o `EnumWindows` não mostra. O
  `FindWindow` e o `WindowFromPoint` mostram.
- O campo do PIN, ao receber o foco, seleciona tudo **instantes depois**: a segunda tecla apaga a primeira. Por isso o foco não
  volta no meio do PIN.
- Trazer janela pra frente na área segura: tecla `0xE8` antes do `SetForegroundWindow`.
- No Electron do Windows o `process.stdin` vem sempre vazio (ler o descritor 0), e a janela nasce sem o pedaço da barra.
- `NoLockScreen` tira a cortina com a hora, aquela antes do PIN.
