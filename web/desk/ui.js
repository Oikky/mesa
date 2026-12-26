export const icon = (name) =>
  `<svg class="ic" aria-hidden="true"><use href="/icons/sprite.svg#i-${String(name).replace(/[^\w-]/g, "")}"/></svg>`;
export const $ = (el, sel) => el.querySelector(sel);
export const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const norm = (s) => String(s || "").toLowerCase().replace(/^\(\d+\)\s*/, "").trim();
/**
 * Capas do que toca, da melhor pra pior. A miniatura que o Windows entrega do YouTube tem 150 px:
 * sendo o mesmo vídeo que a extensão vê, vai a grande.
 */
export function coverUrls(media, video) {
  const a = norm(media?.title), b = norm(video?.title);
  const same = a && b && (a.includes(b) || b.includes(a));
  const big = same ? ["maxresdefault", "hqdefault"].map((n) => `https://i.ytimg.com/vi/${encodeURIComponent(video.id)}/${n}.jpg`) : [];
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
/** Elemento com texto (nunca HTML: títulos e nomes vêm de fora). */
export function h(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}
