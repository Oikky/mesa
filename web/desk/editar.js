// Segurar no fundo vazio abre a lista do que dá pra pôr nesta tela; segurar num widget mostra "Remover".
// O botão direito faz o mesmo na hora. Nada fica rodando: só ouve o mouse.
import { h } from "./ui.js";

const HOLD = 550;

/**
 * api: catalog() -> [{ id, nome, app }], put(id, [cx, cy]) -> bool, drop(id), cellAt(x, y) -> [cx, cy],
 *      idOf(widgetEl) -> id
 */
export function editar(api) {
  let timer = 0, from = null, pop = null, marked = null;

  const close = () => {
    pop?.remove(); pop = null;
    marked?.classList.remove("marked"); marked?.querySelector(".rm")?.remove(); marked = null;
  };
  // o clique que vem junto com o soltar não vale (senão abriria o app que acabou de ser segurado)
  const eatClick = () => {
    const eat = (c) => { c.stopPropagation(); c.preventDefault(); };
    addEventListener("click", eat, { capture: true, once: true });
    setTimeout(() => removeEventListener("click", eat, { capture: true }), 400);
  };

  function act(target, x, y) {
    close();
    const w = target.closest(".w");
    if (w) mark(w); else list(x, y);
  }

  function mark(w) {
    marked = w;
    w.classList.add("marked");
    const b = h("button", "rm", "Remover");
    b.addEventListener("click", (e) => { e.stopPropagation(); const id = api.idOf(w); close(); api.drop(id); });
    w.append(b);
  }

  function list(x, y) {
    const items = api.catalog();
    pop = h("div", "pop");
    pop.setAttribute("role", "menu");
    pop.append(h("b", "", "Adicionar aqui"));
    if (!items.length) pop.append(h("p", "dim", "Tudo já está nesta tela."));
    const grupo = (nome, arr) => {
      if (!arr.length) return;
      pop.append(h("span", "dim", nome));
      const g = h("div", "opts");
      for (const it of arr) {
        const b = h("button", it.app ? "app" : "", it.nome);
        b.setAttribute("role", "menuitem");
        if (it.app) {
          const img = new Image();
          img.alt = ""; img.draggable = false;
          img.src = `/appicon/${encodeURIComponent(it.id.slice(4))}`;
          img.onerror = () => img.remove();
          b.prepend(img);
        }
        b.addEventListener("click", (e) => {
          e.stopPropagation();
          if (api.put(it.id, api.cellAt(x, y))) return close();
          pop.querySelector(".err")?.remove();
          pop.append(h("p", "err", "Sem espaço livre nesta tela."));
        });
        g.append(b);
      }
      pop.append(g);
    };
    grupo("Widgets", items.filter((i) => !i.app));
    grupo("Apps", items.filter((i) => i.app));
    document.body.append(pop);
    // abre do lado do dedo, sem sair da tela
    const r = pop.getBoundingClientRect();
    pop.style.left = `${Math.max(8, Math.min(x, innerWidth - r.width - 8))}px`;
    pop.style.top = `${Math.max(8, Math.min(y, innerHeight - r.height - 8))}px`;
  }

  addEventListener("mousedown", (e) => {
    if (pop?.contains(e.target) || e.target.closest(".rm")) return;
    if (pop || marked) { close(); return; }
    if (e.button !== 0 || e.target.closest(".grip, .jogos")) return;
    from = [e.clientX, e.clientY];
    const target = e.target;
    timer = setTimeout(() => { timer = 0; eatClick(); act(target, ...from); }, HOLD);
  }, true);
  addEventListener("mousemove", (e) => {
    if (timer && Math.hypot(e.clientX - from[0], e.clientY - from[1]) >= 6) { clearTimeout(timer); timer = 0; }
  }, true);
  addEventListener("mouseup", () => { clearTimeout(timer); timer = 0; }, true);
  addEventListener("contextmenu", (e) => { e.preventDefault(); act(e.target, e.clientX, e.clientY); });
  addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });
}
