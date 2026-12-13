// Um atalho de programa solto na grade: ícone e nome, sem moldura (como os apps no tablet).
import { h, icon } from "./ui.js";

export const appWidget = (padId) => ({
  nome: "Atalho",
  fixed: true,
  mount(el, ctx) {
    el.addEventListener("click", () => ctx.send({ t: "pad", id: padId, force: true }));
  },
  on: {
    pads(d, el) {
      const p = (d || []).find((x) => x.id === padId);
      if (!p) return;
      const face = h("div", "face");
      if (/^(\/|https?:)/.test(p.bg || "")) face.style.backgroundImage = `url("${encodeURI(p.bg)}")`;
      else face.innerHTML = icon(p.icon || "app-window");
      el.replaceChildren(face, h("span", "", p.label || ""));
      el.setAttribute("role", "button");
    },
  },
});
