// Fila de músicas guardada embaixo da tela da direita, na mesma gaveta dos jogos da principal: sobe com o mouse,
// o clique pula pra faixa. Sem fila, a gaveta nem aparece.
import { h } from "./ui.js";
import { pedeFila, proximas } from "./som.js";

let desenhada = "[]", sp = null, pede = null;

/** Chamar a cada mensagem: `ytq` e `panel` trazem a fila; `media` diz de quem ela é; faixa nova pede a nova. */
export function fila(msg, ctx) {
  if (msg.t === "spnow") return ctx.send({ t: "panel", app: "spotify" });
  if (msg.t === "panel" && msg.d.app === "spotify") sp = msg.d.data;
  else if (msg.t === "media") (pede ||= pedeFila(ctx.send))(msg.d);
  else if (msg.t !== "ytq") return;
  const itens = proximas(ctx.last.ytq, sp, ctx.send, ctx.last.media).filter((i) => !i.current).slice(0, 6);
  const chave = JSON.stringify(itens);
  if (chave === desenhada) return;  // nada mudou: não desce na mão
  desenhada = chave;
  document.querySelector(".jogos")?.remove();
  if (!itens.length) return;
  const canto = h("div", "jogos musicas"), capas = h("div", "capas");
  for (const i of itens) {
    const b = h("button"), nome = h("span"), img = h("img");
    nome.append(h("span", "", i.title));
    b.title = i.sub ? `${i.title} · ${i.sub}` : i.title;
    img.alt = "";
    img.draggable = false;
    if (i.img) img.src = i.img;
    b.append(nome, img);
    b.addEventListener("click", () => { b.blur(); i.play(); });
    capas.append(b);
  }
  canto.append(capas);
  document.body.append(canto);
}
