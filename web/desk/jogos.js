// Prateleira de jogos guardada no canto da tela do meio, a mesma da tela de apps: sobe com o mouse (ou o foco),
// pega a cor da capa apontada, o clique abre pela Steam e o botão direito mostra as opções.
import { corDaCapa } from "./fundo.js";
import { botaoJogo, h, itensJogo, opcoes } from "./ui.js";

let desenhada = "";
export function jogos(lista, ctx) {
  const chave = JSON.stringify(lista);
  if (chave === desenhada) return;  // nada mudou: não pisca nem desce na mão
  desenhada = chave;
  document.querySelector(".jogos")?.remove();
  if (!lista.length) return;
  const canto = h("div", "jogos"), fila = h("div", "capas");
  canto.append(fila);
  const acende = (img) => {
    if (!img.naturalWidth) return;
    const c = document.createElement("canvas");
    c.width = c.height = 24;
    const g = c.getContext("2d");
    g.drawImage(img, 0, 0, 24, 24);
    canto.style.setProperty("--jogo", corDaCapa(g.getImageData(0, 0, 24, 24).data, [200, 200, 200]).join(" "));
    canto.classList.add("acesa");
  };
  for (const jogo of lista.slice(0, 8)) {
    const botao = botaoJogo(jogo), id = String(jogo.id), aponta = () => acende(botao.querySelector("img"));
    botao.title = jogo.nome;
    botao.addEventListener("pointerenter", aponta);
    botao.addEventListener("focus", aponta);
    botao.addEventListener("click", () => ctx.send({ t: "jogo", id }));
    botao.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      e.stopPropagation();  // senão abre também o menu do fundo
      canto.classList.add("aberta");
      opcoes(e.clientX, e.clientY, itensJogo(id, jogo.barra, ctx.send), { fim: () => { canto.classList.remove("aberta"); document.activeElement?.blur(); } });
    });
    fila.append(botao);
  }
  canto.addEventListener("pointerleave", () => {
    canto.classList.remove("acesa");
    if (canto.contains(document.activeElement)) document.activeElement.blur();
  });
  document.body.append(canto);
}
