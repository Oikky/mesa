// Prateleira de jogos guardada no canto da tela do meio: sobe com o mouse (ou o foco), pega a cor da
// capa apontada e o clique abre o jogo pela Steam. A lista vem de config/jogos.json (server/jogos.py).
import { corDaCapa } from "./fundo.js";
import { h } from "./ui.js";

export function jogos(lista, ctx) {
  document.querySelector(".jogos")?.remove();
  if (!lista.length) return;
  const canto = h("div", "jogos");
  const fila = h("div", "capas"), nome = h("span", "nome"), jogar = h("button", "jogar", "Jogar ▷"), pe = h("div", "pe");
  pe.append(nome, jogar);
  canto.append(fila, pe);
  let escolhido = null;
  const abre = (jogo) => { if (jogo) ctx.send({ t: "jogo", id: jogo.id }); };
  const escolhe = (botao, jogo) => {
    escolhido = jogo;
    fila.querySelectorAll("button").forEach((b) => b.classList.toggle("on", b === botao));
    canto.classList.add("acesa");
    nome.textContent = jogo.horas ? `${jogo.nome} · ${jogo.horas} h` : jogo.nome;
    const img = botao.firstChild;
    if (!img.naturalWidth) return;
    const c = document.createElement("canvas");
    c.width = c.height = 24;
    const g = c.getContext("2d");
    g.drawImage(img, 0, 0, 24, 24);
    canto.style.setProperty("--jogo", corDaCapa(g.getImageData(0, 0, 24, 24).data, [200, 200, 200]).join(" "));
  };
  for (const jogo of lista) {
    const botao = h("button"), img = new Image();
    img.src = `/jogos/${encodeURIComponent(jogo.capa)}`;
    img.alt = jogo.nome;
    img.draggable = false;
    botao.append(img);
    botao.addEventListener("pointerenter", () => escolhe(botao, jogo));
    botao.addEventListener("focus", () => escolhe(botao, jogo));
    botao.addEventListener("click", () => abre(jogo));
    fila.append(botao);
  }
  jogar.addEventListener("click", () => abre(escolhido));
  canto.addEventListener("pointerleave", () => {
    canto.classList.remove("acesa");
    fila.querySelectorAll("button").forEach((b) => b.classList.remove("on"));
    nome.textContent = "";
    escolhido = null;
    if (canto.contains(document.activeElement)) document.activeElement.blur();
  });
  document.body.append(canto);
}
