// Botão direito (ou segurar) no fundo vazio: opções da tela, entre elas a galeria do que dá pra pôr; num widget ou
// app: abrir e remover. Nada fica rodando: só ouve o mouse.
import { h, icon, opcoes } from "./ui.js";
import { dragScroll } from "./som.js";

const HOLD = 550;

/**
 * api: capsula() -> bool, trocaCapsula(), ilha() -> bool, trocaIlha(), luzes() -> "tons" | "cores", trocaLuzes(), fluidez() -> "leve" | "suave" | "maxima", trocaFluidez() (a próxima), catalog() -> [{ id, nome, desc, app }], previa(id, caixa), semPrevia(), tapar(sim), put(id, [cx, cy]) -> bool, drop(id), cellAt(x, y) -> [cx, cy], sistema(a), abre(id),
 *      layouts() -> [{ id, nome, desc, atual }], trocaLayout(id), previaLayout(id, caixa), idOf(widgetEl) -> id
 */
export function editar(api) {
  let timer = 0, from = null, pop = null;

  const close = () => {
    if (pop) { pop.remove(); api.tapar(false); api.semPrevia(); }
    pop = null;
  };
  // o clique que vem junto com o soltar não vale (senão abriria o app que acabou de ser segurado)
  const eatClick = () => {
    const eat = (c) => { c.stopPropagation(); c.preventDefault(); };
    addEventListener("click", eat, { capture: true, once: true });
    setTimeout(() => removeEventListener("click", eat, { capture: true }), 400);
  };

  // no fundo: o que dá pra fazer com a tela; num widget ou app: com ele
  function act(target, x, y) {
    close();
    const w = target.closest(".w"), id = w && api.idOf(w), sis = (a) => () => api.sistema(a);
    const adiciona = { nome: "Adicionar nesta tela…", icone: "plus", faz: () => list(x, y) };
    opcoes(x, y, w ? [
      ...(id.startsWith("app:") ? [{ nome: "Abrir", icone: "external-link", faz: () => api.abre(id) }] : []),
      { nome: "Remover desta tela", icone: "trash-2", faz: () => api.drop(id) },
      null,
      adiciona,
    ] : [
      ...(api.layouts().some((l) => l.atual && l.id !== "mesa") ? [] : [adiciona]),  // noutro layout os widgets estão guardados
      ...(api.layouts().length ? [{ nome: "Mudar o layout…", icone: "layout-grid", faz: telas }] : []),
      { nome: api.luzes() === "tons" ? "Luzes: usar várias cores da capa" : "Luzes: usar só a cor da capa", icone: "sun", faz: api.trocaLuzes },
      { nome: `Fluidez: ${api.fluidez().replace("maxima", "máxima")}`, icone: "zap", faz: api.trocaFluidez },
      { nome: api.capsula() ? "Janelas: tirar a cápsula" : "Janelas: pôr a cápsula", icone: "app-window", faz: api.trocaCapsula },
      { nome: api.ilha() ? "Ilha: tirar do topo da tela" : "Ilha: pôr no topo da tela", icone: "bell", faz: api.trocaIlha },
      null,
      { nome: "Arquivos da área de trabalho", icone: "folder", faz: sis("area") },
      { nome: "Terminal", icone: "terminal", faz: sis("terminal") },
      { nome: "Gerenciador de tarefas", icone: "cpu", faz: sis("tarefas") },
      null,
      { nome: "Configurações de tela", icone: "monitor", faz: sis("tela") },
      { nome: "Configurações de som", icone: "volume-2", faz: sis("som") },
      null,
      { nome: "Recarregar esta tela", icone: "rotate-cw", faz: () => location.reload() },
    ], { fim: () => { w?.classList.remove("marked"); if (!pop) api.tapar(false); } });
    w?.classList.add("marked");
    api.tapar(true);  // depois do opcoes(): ele fecha o menu anterior, que destapa
  }

  function abre(titulo) {
    pop = h("div", "galeria");
    pop.setAttribute("role", "dialog");
    pop.setAttribute("aria-label", titulo);
    const topo = h("header", "", titulo), sair = h("button"), rolo = h("div", "rolo");
    sair.setAttribute("aria-label", "Fechar");
    sair.innerHTML = icon("x");
    sair.addEventListener("click", close);
    topo.append(sair);
    pop.append(topo, rolo);
    dragScroll(rolo);  // a rodinha nem sempre chega na área de trabalho: arrastar também rola
    return { topo, rolo, sair };
  }

  // layouts da tela inteira, separados dos widgets: cada um aparece encolhido, como vai ficar
  function telas() {
    const { rolo, sair } = abre("Layout desta tela"), g = h("div", "cartoes telas"), previas = [];
    for (const l of api.layouts()) {
      const b = h("button", "cartaz"), caixa = h("div", "previa");
      b.setAttribute("aria-pressed", String(l.atual));
      b.append(caixa, h("b", "", l.atual ? `${l.nome} (em uso)` : l.nome), h("span", "dim", l.desc));
      b.addEventListener("click", (e) => { e.stopPropagation(); close(); api.trocaLayout(l.id); });
      g.append(b);
      previas.push([l.id, caixa]);
    }
    rolo.append(g);
    document.body.append(pop);
    api.tapar(true);
    for (const [id, caixa] of previas) api.previaLayout(id, caixa);
    sair.focus({ preventScroll: true });
  }

  // galeria: cada widget aparece de verdade, com o que ele mostraria agora
  function list(x, y) {
    const items = api.catalog(), onde = api.cellAt(x, y), { topo, rolo, sair } = abre("Adicionar nesta tela");
    if (!items.length) rolo.append(h("p", "dim", "Tudo já está nesta tela."));
    const por = (b, it) => b.addEventListener("click", (e) => {
      e.stopPropagation();
      if (api.put(it.id, onde)) return close();
      pop.querySelector(".err")?.remove();
      topo.after(h("p", "err", "Não coube: tire ou diminua algum widget desta tela."));
    });
    const widgets = items.filter((i) => !i.app), apps = items.filter((i) => i.app), previas = [];
    if (widgets.length) {
      const g = h("div", "cartoes");
      for (const it of widgets) {
        const b = h("button", "cartaz"), caixa = h("div", "previa");
        b.append(caixa, h("b", "", it.nome), h("span", "dim", it.desc));
        por(b, it);
        g.append(b);
        previas.push([it.id, caixa]);
      }
      rolo.append(g);
    }
    if (apps.length) {
      const g = h("div", "opts");
      for (const it of apps) {
        const b = h("button", "", it.nome), img = new Image();
        img.alt = ""; img.draggable = false;
        img.src = `/appicon/${encodeURIComponent(it.id.slice(4))}`;
        img.onerror = () => img.remove();
        b.prepend(img);
        por(b, it);
        g.append(b);
      }
      rolo.append(h("b", "", "Apps"), g);
    }
    document.body.append(pop);
    api.tapar(true);
    for (const [id, caixa] of previas) api.previa(id, caixa);
    sair.focus({ preventScroll: true });
  }

  addEventListener("mousedown", (e) => {
    if (e.target.closest(".galeria, .ctx")) return;
    if (pop) { close(); return; }
    if (e.button !== 0 || e.target.closest("input, .grip, .jogos, [data-no-drag]")) return;
    from = [e.clientX, e.clientY];
    const target = e.target;
    timer = setTimeout(() => { timer = 0; eatClick(); act(target, ...from); }, HOLD);
  }, true);
  addEventListener("mousemove", (e) => {
    if (timer && Math.hypot(e.clientX - from[0], e.clientY - from[1]) >= 6) { clearTimeout(timer); timer = 0; }
  }, true);
  addEventListener("mouseup", () => { clearTimeout(timer); timer = 0; }, true);
  addEventListener("contextmenu", (e) => { e.preventDefault(); if (!e.target.closest(".galeria, .ctx")) act(e.target, e.clientX, e.clientY); });
  addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });
}
