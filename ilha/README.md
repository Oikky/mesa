# Ilha Flutuante

Uma ilha flutuante para Windows 10/11, no topo da tela, com relógio, controles rápidos, música e notificações.

## Como instalar

Precisa de **Windows 10 ou 11** e internet. Leva poucos minutos.

### Jeito 1: pelo instalador (mais fácil)

1. Baixe o **[Instalar-Ilha-Flutuante.bat](https://github.com/luizgubatera10/ilha-flutuante/releases/latest/download/Instalar-Ilha-Flutuante.bat)**. Se o navegador reclamar do arquivo, escolha **Manter**.
2. Dê dois cliques nele. Se aparecer uma tela azul do Windows, clique em **Mais informações** e em **Executar assim mesmo**. Ela aparece porque o arquivo veio da internet.
3. Se faltar o Git ou o Node.js, ele instala sozinho. O Windows pode pedir permissão: clique em **Sim**.
4. No fim ele pergunta se a ilha deve abrir junto com o Windows. Aperte **Enter** para sim, ou digite **N** e Enter para não.
5. Pronto: a ilha está no topo da tela. Passe o mouse nela e clique para abrir.

A ilha fica na pasta `Ilha Flutuante`, dentro da sua pasta de usuário.

### Jeito 2: pedindo para o Claude Code

Cole isto no Claude Code, no PC onde a ilha vai ficar:

```text
Instale a Ilha Flutuante neste PC: https://github.com/luizgubatera10/ilha-flutuante
Leia o CLAUDE.md do repositório e siga a parte "Instalar para alguém".
```

### Jeito 3: na mão

Com o [Git](https://git-scm.com/download/win) e o [Node.js](https://nodejs.org) instalados, rode um comando por vez:

```powershell
git clone https://github.com/luizgubatera10/ilha-flutuante "$HOME\Ilha Flutuante"
```

```powershell
& "$HOME\Ilha Flutuante\Instalar.bat"
```

## Se algo der errado

- **"Deu erro" logo depois de instalar o Git ou o Node.js:** feche a janela e rode o instalador de novo.
- **"winget não é reconhecido":** instale o Git e o Node.js pelos links do jeito 3 e rode o instalador de novo.
- **As notificações não aparecem:** em Configurações > Privacidade > Notificações, permita o acesso dos aplicativos.
- **O brilho não muda:** o monitor precisa aceitar comandos do PC (DDC/CI, no menu do próprio monitor).
- **Algum botão aparece "Indisponível":** o seu PC não tem aquele recurso.

## Como remover

1. Botão direito na ilha: desmarque **Iniciar com o Windows** e clique em **Fechar a ilha**.
2. Apague a pasta `Ilha Flutuante`.

## Os arquivos da pasta

| Arquivo | O que faz |
| --- | --- |
| `Iniciar Ilha Flutuante.bat` | Abre a ilha |
| `Parar Ilha Flutuante.bat` | Fecha a ilha |
| `Atualizar.bat` | Baixa a versão nova e abre de novo (precisa ter sido baixada pelo Git) |
| `Instalar.bat` | Prepara tudo de novo e pergunta se a ilha abre com o Windows |
| `Instalar Ilha Flutuante (do zero).bat` | Instala num PC novo; é o único que precisa mandar para alguém |

Com o botão direito na ilha dá para trocar o tema, silenciar as notificações, ligar o **Movimento máximo** (as barrinhas da música acompanham a velocidade do monitor e gastam um pouco mais), ligar ou desligar o início com o Windows, ou fechar.

## O que já funciona

- Ilha sempre no topo, com animações
- Dois estilos: Área de trabalho e Vidro
- Data e hora
- Música que está tocando no Windows: capa, cores, andamento e botões
- Lista de redes Wi-Fi, com senha para as novas
- Lista de aparelhos Bluetooth, para conectar, desconectar e parear novos
- Central de controle: modo avião, luz noturna, assistente de foco e hotspot (com o nome e a senha na setinha), com atalhos para capturar a tela, projetar, transmitir, compartilhar, localização, VPN, som e configurações
- Carga da bateria, em notebooks
- O volume aparece na ilha quando muda pelas teclas ou por outro programa (em notebooks, o brilho também), e a roda do mouse em cima dela aumenta e abaixa
- Aba Tempo: conta para trás, mostra o que falta com a ilha fechada e avisa quando acaba
- Ponto laranja com o microfone em uso e verde com a câmera, como no iPhone; com a ilha aberta, o nome do programa
- Contagem e fogos na virada do ano
- Volume, Wi-Fi, Bluetooth e brilho do monitor principal (se ele aceitar comandos do PC)
- Notificações do Windows: aparecem na ilha quando chegam, com aba própria e botão de silenciar
- Inicia junto com o Windows
- Esconde-se com janela maximizada e some em tela cheia

O estilo Vidro usa a imagem da tela que está atrás da ilha. Ela é desenhada na hora, não é gravada nem enviada. Por causa disso, a ilha não aparece em prints.

## Próximas etapas

1. Ocultar a barra de tarefas e restaurar ao fechar
2. Gerar o instalador `.exe`

A pasta `prototipo` guarda a prévia usada para escolher o visual.

Fonte Inter, sob a licença SIL Open Font License (`app/fontes/LICENCA-Inter.txt`).
