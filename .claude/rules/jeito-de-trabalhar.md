# Jeito de trabalhar na Mesa (vale pro dono e pro Gu)

- Responder sempre em português do Brasil, direto e informal, com a parte técnica em linguagem simples. Interface e commits também em pt-BR.
- Decisão de produto (o que mostrar, fluxo, visual) é da pessoa: perguntar antes. Visual já aprovado ou que muda pra todo mundo: combinar com o dono.
- Commit curto, `Área: o que mudou`. A `main` vai pro PC de todo mundo: `Checar.bat` passando antes do push.
- Janela aberta pra pessoa ver vai no monitor principal.
- Comando que desliga, remove ou desfaz vai no texto corrido, nunca em bloco de código: o app põe botão Run e a pessoa clica sem querer.
- O que tranca, instala serviço ou driver, ou mexe no registro se testa num Windows Sandbox (`tests\sandbox.ps1`, receita em `docs/tela-de-bloqueio.md`).

## Design e front-end
Antes de qualquer trabalho de UI, ler `PRODUCT.md`, `DESIGN.md` e a skill certa (todas em `.claude/skills/`, já vêm no git):
- Qualidade de design (criar, revisar, polir, cor, tipografia, layout, acessibilidade): `impeccable` primeiro; ela aponta pro `reference/<comando>.md`.
- Polimento e princípios de UI: `emil-design-eng`.
- Animação: `animate` (criar), `review-animations` (revisar), `improve-animations` (auditar), `find-animation-opportunities` (onde animar), `animation-vocabulary` (nomes de efeitos), `apple-design` (gestos e movimento físico).
- Direção visual: `design-taste-frontend`, `high-end-visual-design`, `minimalist-ui`, `redesign-existing-projects`.
- Tablet e celular: `mobile-native`.

Tudo que se mexe tem que parecer vivo e suave, nunca travado, com versão calma pra "reduzir movimento". Conferir com os olhos (Playwright no Edge, print deitado e em pé) antes de dizer que está pronto.
