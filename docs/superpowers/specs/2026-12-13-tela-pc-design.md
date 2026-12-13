# Mesa nas telas do PC (13/12/2026)

## Para quê
Ter no PC a mesma tela inicial do tablet, espalhada nas três telas, para ver e mexer. "Bem completo".
Condição do dono: tudo tem que se encaixar e fazer sentido.

## O que é
- Fica atrás das janelas: aparece quando a área de trabalho está à vista, nunca cobre nada.
- Fundo preto com a capa desfocada e brilhos na cor do que toca (como `Wall.java`), um desenho só,
  contínuo nas três telas em tamanho físico. As fitas atuais saem; `C:\Fundo\CLAUDE.md` dá as medidas.
- Widgets numa grade, arrastáveis e redimensionáveis, sem sobrepor; posições salvas no PC.
- Visual igual ao do tablet (`Tile.java` é a referência).

## O que vai em cada tela
| Tela | Tema | Widgets |
|---|---|---|
| Meio (32") | como o tablet | cartão capa + vinil + hora + controles, calendário, baterias, relógio, atalhos de programas |
| Notebook (15,6") | o PC e o dia | uso de CPU/GPU/RAM, temperatura da placa de vídeo, clima, tarefas, rede e discos, bloquear e desligar |
| Direita (27") | som | volume por app e aba + master, saída e microfone, equalizador, pads 3×3, próximos da fila, call do Discord |

Fora: widgets de Android (Duolingo).

## Escolhas de construção (minhas, o dono não opinou)
- Wallpaper Engine, um wallpaper web por monitor, carregando `http://127.0.0.1:8070/desk?tela=meio|note|direita`.
  Página em `web/` (HTML/CSS/JS puro), dados pelo servidor e WebSocket que a Mesa já tem.
- Tamanhos em cm (unidade CSS por tela), para um widget ter o mesmo tamanho físico nas três.
- Temperatura de CPU fica de fora: no Windows exige programa rodando como administrador.
- Clima pelo Open-Meteo (grátis, sem chave), cidade escolhida nas configurações.
- Desligar/reiniciar só segurando, como no tablet.
- Sem nada tocando, o fundo usa a última cor; widget sem dado (call, EQ, fila) mostra estado vazio.
- Desenhar o fundo sem pesar: parar quando coberto (o WE já pausa) e manter leve nas três.

## Testado em 13/12 no Wallpaper Engine
Arrastar, clicar e segurar funcionam nas três. Roda do mouse e botão direito **não**: nada depende
deles (listas rolam arrastando; redimensionar é por um canto que se arrasta).

## Agenda
Por enquanto sem calendário externo (o meio já tem o calendário). No notebook, um widget de tarefas
com exemplos, para o dono ver se se anima a montar a agenda dele: clicar marca como feita. Como o
wallpaper não recebe teclado, o texto vem de `config/tarefas.json` (fora do git).

## Ordem sugerida
1. Teste do clique/arrastar. 2. Meio. 3. Som (direita). 4. PC e dia (notebook).
