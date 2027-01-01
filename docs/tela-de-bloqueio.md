# Tela de bloqueio: como funciona e como foi testada

Feita em 29/12/2026. A regra que mandou em tudo: **nunca trancar, reiniciar ou desligar o PC do dono pra testar**. O que
precisava da trava de verdade foi feito num **Windows Sandbox**, um Windows descartável que já vem no Windows 11 Pro. O mesmo
truque serve pra qualquer coisa que mexe no Windows inteiro: serviço, driver, registro, instalador.

## Como funciona

1. **Win+L** (ou o "Bloquear" da Mesa): quem tranca é o Windows. A tela do PIN dele (`LogonUI`) fica embaixo, funcionando.
2. O serviço `MesaBloqueio` (roda como SYSTEM) mantém um **vigia** na área segura, `winsta0\winlogon`, onde programa comum não
   entra. Trancou, o vigia cobre tudo de preto na hora e abre a tela viva: `main.cjs` (Electron) com `web/desk/bloqueio.html`.
3. O vigia lê a tela do Windows pela **acessibilidade**: quantas bolinhas há no campo e a mensagem de erro. Conta isso pra
   página, uma linha por aviso (`campo`, `erro`, `espera`, `certo`, `sai`, `mexeu`, `monitor`, `manete`, `chegada`). Quem
   confere o PIN é o Windows.
4. **Tudo que falha cai na tela do Windows**: Esc, Electron fechou ou travou, serviço caiu, o Windows pediu outra coisa. O
   vigia e o Electron ficam num grupo que morre junto, então nunca sobra uma tela nossa sem ninguém por trás.
5. **Manete:** um botão por número. Ela é lida direto do aparelho (HID), uma thread só anota os botões e outra escreve no campo.
6. **Ao ligar o PC** é o mesmo caminho, mas a página vem da cópia guardada em `dados\web`: a Mesa ainda não está no ar. Com o
   PC parado no PIN, o vigia lê os arquivos que a Mesa vai abrir (`config/aquece.txt`, feito pelo `server/bloqueio.py`): o
   antivírus só confere cada um na primeira leitura, e isso dobrava o tempo dela. Lê mais de uma vez, porque ele só fica pronto uns
   10 s depois da nossa tela: no diário, a volta que demora ("aqueceu N arquivos em ...") é a que valeu.
   **O desenho é por software** ao ligar o PC e sempre que há uma tela só (o vigia abre o Electron com `software`); com mais monitores
   no Win+L, é pela placa. O porquê está em "O que o Windows apronta". Sem a placa o céu é pintado em metade do tamanho (`lenta` no
   `borrao.js`), senão ele sozinho levava 2 s. Custa uns 90% de um núcleo só enquanto o disco gira (trancado com música tocando).
7. **Som:** quem toca é a chegada (item 8), sempre que ela está no ar, mesmo por baixo da tela de bloqueio: assim a música passa de
   uma tela pra outra sem emenda. Cada aviso leva o som que é pra sair (`som` no `agora.json`), e o vigia cala a tela de bloqueio
   quando vê o nome `Local\MesaChegada`. Antes do primeiro login, ou com jogo em tela cheia, não há chegada, e quem toca é a tela de
   bloqueio. As duas ligam a placa caladas, assim que abrem e de novo quando alguém mexe: do zero ela leva 0,6 a 0,8 s, e o PIN
   inteiro saía mudo. Na tomada ela fica acordada por até 1 h (placa em uso não deixa o PC dormir sozinho); com fone Bluetooth não,
   que ele pode estar tocando do tablet. Ligado e calado não basta: com 30 s de silêncio o Chromium larga a placa, e o estado segue
   "running". Quem segura é um fiapo de som que nenhuma placa toca (`sons.js`).
8. **Deu o PIN certo**, o Windows fecha a área segura e a nossa tela some junto. Quem segue dali é outra janela, a **chegada**
   (`fundo/chegada.cjs`, a mesma página com `?chegada`), que já está pronta por baixo, igual, quando o Windows troca de tela:
   - **no Win+L** quem abre ela é o app das telas, assim que o PC tranca. Da senha aceita até a troca são uns 60 ms;
   - **ao ligar o PC** é o vigia, assim que o PIN vale (`chegada-login.cjs`, com o Electron dele, que já está na memória, e com a
     conta e os poderes da pessoa). O "Bem-vindo" do Windows dura de 7 a 20 s neste PC: a música toca por cima dele. Ela também já
     liga a Mesa, em vez de esperar a tarefa do login, que neste PC dispara uns 4 s depois do PIN. Quem chegar depois vê que já tem
     uma e sai (`sozinho()` em `server/vigia.py`).

   A tela de bloqueio deixa em `dados\passagem\agora.json` onde o disco está (ângulo, velocidade e hora) e quando a música
   começou; a chegada lê e faz a mesma conta, que só depende da hora: entra no mesmo ângulo e na mesma nota. Ela fica até a
   Mesa abrir inteira (`aberta()`: todas as telas desenhadas, barra e ilha) e vira a ilha. Clique ou Esc pula; no máximo 40 s
   ligando o PC e 5 s destrancando; jogo em tela cheia não recebe.

| Arquivo | O que é |
|---|---|
| `fundo/chegada.cjs`, `chegada-login.cjs` | a janela do PIN certo até a Mesa abrir; e o programa dela ao ligar o PC |
| `logs/chegada.log` | uma linha por entrada, em segundos a partir da troca de tela: quando ela abriu, ficou pronta (tem que ser antes do 0) e cada parte da Mesa apareceu |
| `web/desk/toca-discos.js`, `sons.js` | o disco que responde ao PIN, e os sons (feitos na hora, sem arquivo) |
| `Bloqueio da Mesa.ps1` | compila e instala em `C:\Program Files\Mesa\bloqueio` (pede administrador; `-Remover` desfaz) |
| `fundo/bloqueio/Vigia.cs` | o serviço e o vigia |
| `fundo/bloqueio/main.cjs` | a janela em cada monitor |
| `web/desk/bloqueio.*`, `ceu.js`, `borrao.js` | o desenho |
| `C:\Program Files\Mesa\bloqueio\dados\bloqueio.log` | o diário: tudo que aconteceu em cada trava, com a hora |

## O que testar onde

| Quero ver | Comando |
|---|---|
| Se nada quebrou (trava de verdade, senha, manete, quedas, imagem parada; ~4 min) | `tests\bloqueio\testar.ps1` |
| A primeira ligada: música, chegada e troca de tela (~2 min) | `tests\bloqueio\testar.ps1 -Ligando` |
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
- **Placa de vídeo:** a emprestada leva 5 s pra ligar, então os testes vão por software (chaves no `testar.ps1`). Velocidade e cor,
  só no PC de verdade.
- **Manete:** o driver virtual ViGEmBus já instalado neste PC é copiado pra lá e vira uma manete de verdade pro Windows. Só a
  tecla que o Windows manda junto (`VK_GAMEPAD_*`) não sai: o `Mao` manda.
- **Janela mexida:** se arrastarem a janela do Sandbox, a resolução muda no meio do teste.
- **Notebook na bateria:** o Sandbox também fica, e aí tarefa agendada não roda sem `-AllowStartIfOnBatteries`.

### Antes do primeiro login

O `testar.ps1 -Ligando` faz: instala, põe o ouvinte pra subir como SYSTEM junto com o Windows, pede a senha ao ligar
(`fPromptForPassword`), reinicia e entra. A receita está no `ligando.ps1`. Pra investigar à mão, os mesmos passos valem no
Sandbox do `-SoAbre`; a sessão expira em 1 ou 2 minutos sem ninguém digitar, e a senha volta à original a cada partida.

No reinício, às vezes a janela do Sandbox para e pergunta se é pra reconectar. Até alguém responder, lá não nasce nem a tela de
entrada, e o teste falha inteiro: o `-Roda` do `sandbox.ps1` responde sozinho.

Ali a acessibilidade não lista a tela (erro 0x80040154), só diz quem tem o foco: é o "lendo só pelo foco" do diário.

## O que fez diferença pra achar os defeitos

- **Desconfiar da imitação.** Com uma manete de mentira (um arquivo no lugar do XInput) passou 13 de 13, e no PC de verdade não
  apareceu a nossa tela. Com a manete virtual, o defeito apareceu.
- **Rodar de novo depois de passar.** Dois defeitos só apareciam às vezes. Lote com o mesmo roteiro 5 a 10 vezes, rápido e devagar.
- **Diário detalhado só na cópia do Sandbox.** Linhas a mais no `Vigia.cs` de lá (botão visto, foco, bolinhas) mostram onde some.
- **Provocar o azar.** Congelar o `LogonUI` por 0,9 s (passo `z900`) imita o monitor acordando, e sempre dá o defeito.
- **Comparar dois caminhos no mesmo instante.** XInput e HID lado a lado mostraram qual dos dois mentia.
- **Filmar o Sandbox daqui.** `PrintWindow(janela, dc, 2)` fotografa ele mesmo atrás das outras, 25 vezes por segundo: foi assim que
  apareceu um quadro só com o disco no lugar errado. O som se grava lá dentro (loopback), com o `.venv` emprestado por `-Leitura`.
- **Calar o Sandbox por dentro.** O som dele sai nas caixas deste PC, por cima da música de quem está ouvindo. Os testes começam pelo
  passo `s` do `Mao`, que põe a saída de lá no mudo: a placa segue ligada (o teste do som vale) e nada fica mexido no mixer daqui.
- **Medir o processador lá.** Sem placa de vídeo, conta por quadro vira tortura: o céu levava cem quadros pra virar, 80% de 16 núcleos
  por 30 s. Contado por tempo, são 4 quadros.

## O que o Windows apronta (não descobrir de novo)

- Com a tela do PIN na frente, o XInput às vezes responde "tudo solto", sem erro. O HID vê sempre. Num Sandbox novo, na
  primeira vez que a manete liga, acontece sempre: é o jeito de reproduzir.
- O teclado de manete do Windows é o `TabTip` (`IPTip_Main_Window`): fica por cima de tudo e o `EnumWindows` não mostra. O
  `FindWindow` e o `WindowFromPoint` mostram.
- O campo do PIN, ao receber o foco, seleciona tudo **instantes depois**: a segunda tecla apaga a primeira. Por isso o foco não
  volta no meio do PIN.
- Trazer janela pra frente na área segura: tecla `0xE8` antes do `SetForegroundWindow`.
- No Electron do Windows o `process.stdin` vem sempre vazio (ler o descritor 0), e a janela nasce sem o pedaço da barra.
- **O processo de som do Chromium roda num cercado (sandbox), e cercado ele não toca aqui.** Trancado, ou antes do login, o Windows
  responde pra ele que não existe nenhuma saída (`format: FAKE` no `chromium.log`); fora do cercado, com a mesma conta do sistema, a
  placa abre (medido neste PC em 01/01/2027). Por isso o `AudioServiceSandbox` desligado no `main.cjs`. No Sandbox isso não aparece.
- **"running" no diário não prova que o som sai.** Sem conseguir abrir a placa, o Chromium toca numa de mentira, com atraso e tudo, e
  não avisa. O que entrega é o atraso da saída, que o diário mostra junto: 41 ou 42 ms na placa deste PC, 30 na de mentira. Pra ter certeza:
  listar as sessões de áudio do Windows (pycaw) enquanto o PC está trancado. Um programa aberto antes continua rodando e vê tudo.
- **A imagem pode parar com a página viva.** Ela segue respondendo, contando as teclas e até pedindo quadros (o `requestAnimationFrame` não
  para), e quem digita acha que o Windows travou. Perguntar pra página não adianta: quem confere é o vigia, olhando a tela de verdade
  (`ConfereImagem`): duas teclas sem nada mudar e a nossa sai da frente.
- **Filmar a tela do PIN** resolveu em minutos o que dois palpites não resolveram: um programinha como SYSTEM em `winsta0\winlogon`, fotografando
  a tela a cada 30 ms (`StretchBlt`), do lado dos avisos que a página recebeu. No Sandbox o defeito aparecia igual; faltava digitar devagar.
- **O diário do disco conta a hora de cada escrita**, até de antes do login e sem administrador (`FSCTL_READ_UNPRIVILEGED_USN_JOURNAL`):
  foi pelas escritas do `agora.json` que deu pra saber que as teclas chegavam com a imagem parada.
- Pra saber o que o Chromium fez lá dentro: criar um `registro.on` na pasta instalada (como administrador), e ele conta tudo do som e do
  vídeo em `dados\chromium.log`. Apagar depois.
- **Placa de vídeo na área do PIN:** com o notebook sozinho, o DirectComposition derruba ela 3 vezes seguidas ("GPU crashed 34", contexto
  perdido). Desligar ele (`disable-direct-composition`) tira a queda, mas aí a imagem congela uns 3 s depois de abrir, sem erro nenhum,
  também no Sandbox. Por software não acontece nem um nem outro. Com monitores na NVIDIA a placa aguenta. Ainda sem testar se congelam:
  `use-angle=d3d11on12`, `use-angle=vulkan`, `in-process-gpu` e forçar a NVIDIA, que neste PC não caem.
- `NoLockScreen` tira a cortina com a hora, aquela antes do PIN.
- Electron aberto de uma pasta emprestada do Sandbox (`C:\m`) leva 10 s ou mais pra mostrar uma página: lá, usar o de Program Files.
- `LogonUser` da conta sem poderes é `LocalService`, sem espaço: "LOCAL SERVICE" não existe no Windows em português.
- Programa aberto pelo vigia morre com ele (o grupo), a não ser com `CREATE_BREAKAWAY_FROM_JOB`.
