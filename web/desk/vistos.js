// Vistos há pouco: os últimos vídeos do YouTube que tocaram no PC (server/suggest.py). Tocar num abre ele de novo.
import { h } from "./ui.js";

/** Um vídeo da lista: miniatura e título. */
export function botaoVideo(v, ctx) {
  const b = h("button", "video"), img = h("img");
  img.alt = "";
  img.draggable = false;
  img.onerror = () => { img.style.visibility = "hidden"; };
  img.src = `https://i.ytimg.com/vi/${encodeURIComponent(v.id)}/mqdefault.jpg`;
  b.title = v.title;
  b.append(img, h("span", "", v.title));
  b.addEventListener("click", () => ctx.send({ t: "visto", id: v.id }));
  return b;
}

const vazio = () => h("p", "dim", "Os vídeos que tocarem no PC aparecem aqui.");
export const poeVideos = (el, lista, n, ctx) => el.replaceChildren(...(lista.length ? lista.slice(0, n).map((v) => botaoVideo(v, ctx)) : [vazio()]));

export const vistos = {
  nome: "Vistos há pouco",
  mount(el) { el.append(h("b", "", "Vistos há pouco"), h("div", "videos")); },
  on: { vistos: (d, el, ctx) => poeVideos(el.lastChild, d, 4, ctx) },
};
