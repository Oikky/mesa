export const icon = (name) =>
  `<svg class="ic" aria-hidden="true"><use href="/icons/sprite.svg#i-${String(name).replace(/[^\w-]/g, "")}"/></svg>`;
export const $ = (el, sel) => el.querySelector(sel);
export const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const norm = (s) => String(s || "").toLowerCase().replace(/^\(\d+\)\s*/, "").trim();
/**
 * Capas do que toca, da melhor pra pior. A miniatura que o Windows entrega do YouTube tem 150 px:
 * sendo o mesmo vídeo que a extensão vê, vai a grande. (hqdefault não: vem com tarja preta em cima e embaixo.)
 */
export function coverUrls(media, video) {
  const a = norm(media?.title), b = norm(video?.title);
  const same = a && b && (a.includes(b) || b.includes(a));
  const big = same ? ["maxresdefault", "hq720", "mqdefault"].map((n) => `https://i.ytimg.com/vi/${encodeURIComponent(video.id)}/${n}.jpg`) : [];
  return [...big, media?.art].filter(Boolean);
}

/** Tenta as capas em ordem e avisa qual carregou ("" se nenhuma). */
export function loadArt(urls, done) {
  const [url, ...rest] = urls;
  if (!url) return done("");
  const img = new Image();
  img.onerror = () => loadArt(rest, done);
  // miniatura que não existe volta como uma imagem cinza de 120 px
  img.onload = () => (img.naturalWidth <= 120 && rest.length ? loadArt(rest, done) : done(url));
  img.src = url;
}

/** Apaga, troca o conteúdo e acende: nada muda de uma vez. */
export function swap(el, apply) {
  const out = el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, easing: "ease-in", fill: "forwards" });
  out.onfinish = () => {
    apply();
    out.cancel();
    el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 450, easing: "cubic-bezier(.22, 1, .36, 1)" });
  };
}

/**
 * Entrega a capa nova só quando ela já carregou. Entre uma música e outra o Windows manda a faixa sem
 * capa e o vídeo chega depois: espera assentar antes de trocar.
 */
export function coverKeeper(apply) {
  let key = null, timer = 0;
  return (urls) => {
    const next = urls.join(" ");
    if (next === key) return;
    key = next;
    clearTimeout(timer);
    timer = setTimeout(() => loadArt(urls, (url) => { if (next === key) apply(url); }), urls.length ? 400 : 2500);
  };
}

/** Anel de carga/uso, o mesmo desenho das baterias do tablet. */
export function ring(pct, name, label, mark, zap, dir = -1, lado = "") {
  const c = h("div", "ring");
  const meio = dir >= 0;
  // fone com os dois lados: uma argola, meia de cada, enchendo de baixo pra cima (o svg já vem girado -90°)
  const meia = (sweep, v) => {
    const d = `M50 92 A42 42 0 0 ${sweep} 50 8`;
    return `<path d="${d}" pathLength="100" stroke-dasharray="90 200" stroke-dashoffset="-5"/>` +
      (v > 0 ? `<path class="on" d="${d}" pathLength="100" stroke-dasharray="${0.9 * Math.min(100, v)} 200" stroke-dashoffset="-5"/>` : "");
  };
  const arcos = meio
    ? `<g transform="rotate(90 50 50)">${meia(1, Number(pct))}${meia(0, Number(dir))}</g>`
    : `<circle cx="50" cy="50" r="42"/><circle class="on" cx="50" cy="50" r="42" pathLength="100" stroke-dasharray="${Number(pct) || 0} 100"/>`;
  c.innerHTML = `<svg viewBox="0 0 100 100">${arcos}</svg>${icon(mark)}`;
  if (meio || lado === "E") c.append(h("i", "lado e", "E"));
  if (meio || lado === "D") c.append(h("i", "lado d", "D"));
  const value = h("b", "", label);
  if (zap) value.insertAdjacentHTML("beforeend", icon("zap"));
  c.append(value);
  if (name) c.append(h("span", "dim", name));
  return c;
}
/**
 * Menu de opções (botão direito) em x, y. itens: [{ nome, icone, faz }], null = linha. Devolve quem fecha.
 * `acima`: abre pra cima do ponto (a barra); `pe`: altura no pé da tela que a barra cobre; `fim`: fechou.
 * Precisa do ctx.css.
 */
let fechaCtx = () => {};
export const fechaOpcoes = () => fechaCtx();
export function opcoes(x, y, itens, { acima = false, pe = 8, fim } = {}) {
  fechaCtx();
  const m = h("div", "ctx"), antes = document.activeElement;
  m.setAttribute("role", "menu");
  m.append(...itens.map((i) => {
    if (!i) return h("hr");
    const b = h("button", "", i.nome);
    b.setAttribute("role", "menuitem");
    b.insertAdjacentHTML("afterbegin", icon(i.icone));
    b.onclick = (e) => { e.stopPropagation(); fecha(); i.faz(); };
    return b;
  }));
  const fora = (e) => { if (!m.contains(e.target)) { e.stopPropagation(); fecha(); } };
  const tecla = (e) => {
    const bs = [...m.querySelectorAll("button")], n = bs.indexOf(document.activeElement);
    if (e.key === "Escape") fecha();
    else if (e.key === "ArrowDown") bs[(n + 1) % bs.length].focus();
    else if (e.key === "ArrowUp") bs[(n - 1 + bs.length) % bs.length].focus();
    else if (e.key !== "Enter" && e.key !== " " && e.key !== "Tab") return;
    e.stopPropagation();
    if (e.key.startsWith("Arrow")) e.preventDefault();
  };
  const fecha = () => {
    if (!m.isConnected || m.inert) return;
    const { opacity } = getComputedStyle(m);
    m.className = "foi";
    m.inert = true;
    m.animate({ opacity: [opacity, 0] }, { duration: 120, easing: "ease-out", fill: "forwards" }).onfinish = () => m.remove();
    removeEventListener("mousedown", fora, true);
    removeEventListener("keydown", tecla, true);
    antes?.focus?.();
    fim?.();
  };
  fechaCtx = fecha;
  document.body.append(m);
  const r = m.getBoundingClientRect();
  m.style.left = `${Math.max(8, Math.min(acima ? x - r.width / 2 : x, innerWidth - r.width - 8))}px`;
  m.style.top = `${Math.max(8, acima ? y - r.height : Math.min(y, innerHeight - r.height - pe))}px`;
  addEventListener("mousedown", fora, true);
  addEventListener("keydown", tecla, true);
  m.querySelector("button").focus({ preventScroll: true });
  return fecha;
}

/** A caixinha com o nome, no lugar da do Windows: vale pra qualquer coisa com `title`. Precisa do ctx.css. */
export function dicas() {
  const caixa = h("div", "dica");
  caixa.setAttribute("aria-hidden", "true");  // quem lê a tela já tem o nome no aria-label
  let alvo = null, espera = 0, sumiu = 0;
  const some = () => {
    clearTimeout(espera);
    if (caixa.isConnected) { caixa.remove(); sumiu = performance.now(); }
    alvo = null;
  };
  const mostra = () => {
    if (!alvo?.isConnected || alvo.getAttribute("aria-expanded") === "true" || document.querySelector(".ctx")) return;
    // o nome já está escrito ali, inteiro: não repete
    const nome = [...alvo.querySelectorAll("span")].find((s) => s.textContent === alvo.dataset.dica);
    if (nome && nome.scrollWidth <= nome.clientWidth && nome.scrollHeight <= nome.clientHeight + 1) return;
    caixa.textContent = alvo.dataset.dica;
    document.body.append(caixa);
    const r = alvo.getBoundingClientRect(), c = caixa.getBoundingClientRect(), cima = r.y - c.height - 8;
    caixa.style.left = `${Math.max(8, Math.min(r.x + r.width / 2 - c.width / 2, innerWidth - c.width - 8))}px`;
    caixa.style.top = `${cima > 8 ? cima : r.bottom + 8}px`;
  };
  addEventListener("mousemove", (e) => {
    const el = e.target.closest?.("[title], [data-dica]");
    if (el?.title) {  // tira o `title`: senão a do Windows aparece junto
      el.dataset.dica = el.title;
      if (!el.hasAttribute("aria-label")) el.setAttribute("aria-label", el.title);
      el.removeAttribute("title");
    }
    if (el === alvo) return;
    some();
    alvo = el || null;
    // já estava lendo as caixinhas: a do vizinho vem na hora
    if (el) espera = setTimeout(mostra, performance.now() - sumiu < 300 ? 0 : 450);
  }, true);
  addEventListener("mousedown", some, true);
  document.addEventListener("mouseleave", some);
}

/** O que dá pra fazer com um jogo: na tela de apps e na prateleira. `depois`: escolheu algo que sai da tela. */
export function itensJogo(id, naBarra, send, depois = () => {}, tem = true) {
  const steam = (a) => () => { send({ t: "jogo", a, id }); depois(); };
  return [
    tem ? { nome: "Jogar", icone: "gamepad-2", faz: steam(undefined) } : { nome: "Instalar…", icone: "download", faz: steam(undefined) },
    // da Epic não vai pra barra por aqui: instalado, tem atalho na lista de apps
    ...(String(id).startsWith("epic:") ? [] : [null, { nome: naBarra ? "Tirar da barra" : "Fixar na barra", icone: "pin", faz: () => send({ t: "apps", a: "barra", id: `steam://rungameid/${id}` }) }]),
    // jogo de fora da Steam (atalho) tem número enorme e não tem loja
    ...(Number(id) < 2 ** 32 ? [null,
      { nome: "Ver na biblioteca", icone: "list-music", faz: steam("biblioteca") },
      { nome: "Página da loja", icone: "globe", faz: steam("loja") },
      ...(tem ? [{ nome: "Desinstalar…", icone: "trash-2", faz: steam("desinstalar") }] : [])] : []),
  ];
}

/** Um jogo da prateleira: nome e horas em cima da capa. */
export function botaoJogo(j) {
  const b = h("button"), img = h("img"), nome = h("span");
  img.alt = "";
  img.draggable = false;
  img.src = `/jogos/${encodeURIComponent(j.capa)}`;
  nome.append(h("span", "", j.nome), h("small", "", j.horas ? `${j.horas} h` : ""));
  b.append(nome, img);
  return b;
}

/** Roda `muda` e faz cada elemento escorregar de onde estava pra onde foi parar. */
export function desliza(els, muda) {
  const meio = (e) => { const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; };
  const antes = els.map(meio);
  for (const e of els) for (const a of e.getAnimations()) if (a.id === "desliza") a.cancel();
  muda();
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  els.forEach((e, i) => {
    const agora = meio(e), dx = antes[i][0] - agora[0], dy = antes[i][1] - agora[1];
    if (e.isConnected && Math.hypot(dx, dy) > 1) e.animate({ translate: [`${dx}px ${dy}px`, "0px 0px"] }, { id: "desliza", duration: 260, easing: "ease", composite: "add" });
  });
}

/** Elemento com texto (nunca HTML: títulos e nomes vêm de fora). */
export function h(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

/** Ícone que falhou (Mesa reiniciando, Windows acabando de ligar) tenta de novo por uns 15 s, em vez de ficar
 *  quebrado até recarregar. Enquanto isso fica o que `reserva` devolver, ou nada. */
export function teima(img, src, reserva) {
  let vez = 0, posto = img;
  img.onload = () => {
    img.style.visibility = "";
    if (posto !== img) { posto.replaceWith(img); posto = img; }
  };
  img.onerror = () => {
    img.style.visibility = "hidden";
    if (reserva && posto === img) { posto = reserva(); img.replaceWith(posto); }
    if (vez < 5) setTimeout(() => { img.src = `${src}${src.includes("?") ? "&" : "?"}vez=${vez}`; }, 500 * 2 ** vez++);
  };
  img.src = src;
}
