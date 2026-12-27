// Um atalho de programa solto na grade: ícone e nome, sem moldura (como os apps no tablet).
import { h, icon, teima } from "./ui.js";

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
      // o ícone do próprio programa; sem programa (um site), vale o desenho do pad
      const img = new Image();
      img.className = "face";
      img.alt = "";
      img.draggable = false;
      const src = /youtube\.com/.test(p.action?.target || "") ? "/desk/youtube.svg"
        : `/appicon/${encodeURIComponent(padId)}?v=${encodeURIComponent(p.action?.target || "")}`;
      teima(img, src, () => {
        const face = h("div", "face plate");
        if (/^(\/|https?:)/.test(p.bg || "")) face.style.backgroundImage = `url("${encodeURI(p.bg)}")`;
        else face.innerHTML = icon(p.icon || "app-window");
        return face;
      });
      el.replaceChildren(img, h("span", "", p.label || ""));
      el.setAttribute("role", "button");
    },
  },
});
