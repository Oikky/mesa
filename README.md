# Ilha Flutuante

Uma ilha flutuante para Windows 10/11, no topo da tela, com relógio, controles rápidos, música e notificações.

## Instalar

**Num PC novo:** baixe só o arquivo [`Instalar Ilha Flutuante (do zero).bat`](Instalar%20Ilha%20Flutuante%20(do%20zero).bat) e dê dois cliques. Ele instala o Git e o Node.js se faltarem, baixa a ilha em `Ilha Flutuante`, na sua pasta de usuário, e abre.

Se o Windows mostrar um aviso azul, é porque o arquivo veio da internet: clique em **Mais informações** e depois em **Executar assim mesmo**.

**Se você já baixou a pasta:** instale o [Node.js](https://nodejs.org) e rode o `Instalar.bat`.

## Os arquivos da pasta

| Arquivo | O que faz |
| --- | --- |
| `Iniciar Ilha Flutuante.bat` | Abre a ilha |
| `Parar Ilha Flutuante.bat` | Fecha a ilha |
| `Atualizar.bat` | Baixa a versão nova e abre de novo (precisa ter sido baixada pelo Git) |
| `Instalar.bat` | Prepara tudo de novo e pergunta se a ilha abre com o Windows |
| `Instalar Ilha Flutuante (do zero).bat` | Instala num PC novo; é o único que precisa mandar para alguém |

Com o botão direito na ilha dá para trocar o tema, silenciar as notificações, ligar ou desligar o início com o Windows, ou fechar.

## O que já funciona

- Ilha sempre no topo, com animações
- Dois estilos: Área de trabalho e Vidro
- Data e hora
- Música que está tocando no Windows: capa, cores, andamento e botões
- Lista de redes Wi-Fi, com senha para as novas
- Volume, Wi-Fi, Bluetooth e brilho do monitor principal (se ele aceitar comandos do PC)
- Notificações do Windows: aparecem na ilha quando chegam, com aba própria e botão de silenciar
- Inicia junto com o Windows
- Esconde-se com janela maximizada e some em tela cheia

O estilo Vidro usa a imagem da tela que está atrás da ilha. Ela é desenhada na hora, não é gravada nem enviada. Por causa disso, a ilha não aparece em prints.

## Próximas etapas

1. Bateria (em notebooks)
2. Ocultar a barra de tarefas e restaurar ao fechar
3. Gerar o instalador `.exe`

A pasta `prototipo` guarda a prévia usada para escolher o visual.

Fonte Inter, sob a licença SIL Open Font License (`app/fontes/LICENCA-Inter.txt`).
