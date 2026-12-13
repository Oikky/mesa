export const icon = (name) =>
  `<svg class="ic" aria-hidden="true"><use href="/icons/sprite.svg#i-${String(name).replace(/[^\w-]/g, "")}"/></svg>`;
export const $ = (el, sel) => el.querySelector(sel);
export const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
/** Elemento com texto (nunca HTML: títulos e nomes vêm de fora). */
export function h(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}
