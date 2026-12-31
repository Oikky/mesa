// Notas: um papel só, igual em todas as telas. Salva sozinho; o que outra tela mudou entra sem tirar o cursor do lugar.
import { $ } from "./ui.js";

const TETO = 20_000, ESPERA = 600, DENOVO = 3000;

/** O que mudou de `a` pra `b`: [começo, fim em a, o que entrou no lugar]. Nunca corta um emoji, que são duas "letras". */
export function mudanca(a, b) {
  const n = Math.min(a.length, b.length);
  let i = 0, j = 0;
  while (i < n && a[i] === b[i]) i++;
  while (j < n - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j++;
  if (i && /[\ud800-\udbff]/.test(a[i - 1])) i--;
  if (j && /[\udc00-\udfff]/.test(a[a.length - j])) j--;
  return [i, a.length - j, b.slice(i, b.length - j)];
}
export const aplica = (t, [i, fim, s]) => t.slice(0, i) + s + t.slice(fim);

/** Duas listas de mudanças feitas ao mesmo tempo no mesmo texto, as minhas e as de fora: como fica cada uma pra valer depois
 *  da outra. No mesmo lugar ficam os dois textos, o de fora antes: nada some nem dobra. */
export function cruza(ms, fs) {
  if (!ms.length || !fs.length) return [ms, fs];
  if (ms.length + fs.length > 2) {  // aos pedaços, até sobrar uma de cada
    const minhas = ms.length > 1, l = minhas ? ms : fs, n = l.length >> 1, a = l.slice(0, n), b = l.slice(n);
    const [m1, f1] = minhas ? cruza(a, fs) : cruza(ms, a), [m2, f2] = minhas ? cruza(b, f1) : cruza(m1, b);
    return minhas ? [[...m1, ...m2], f2] : [m2, [...f1, ...f2]];
  }
  const [[mi, ma, m]] = ms, [[fi, fa, f]] = fs, dm = m.length - ma + mi, df = f.length - fa + fi;
  if (ma <= fi && mi < fa) return [ms, [[fi + dm, fa + dm, f]]];
  if (fa <= mi && fi < ma) return [[[mi + df, ma + df, m]], fs];
  const de = Math.min(mi, fi), vao = m && f && !/\s$/.test(f) && !/^\s/.test(m) ? "\n" : "", p = de + f.length, q = p + vao.length + m.length;
  const vale = ([i, fim, s]) => s || fim > i;
  return [
    [[de, fi, ""], [p, p + Math.max(0, ma - fa), vao + m]].filter(vale),
    [[de, mi, f + vao], [q, q + Math.max(0, fa - ma), ""]].filter(vale),
  ];
}

export default {
  nome: "Notas",
  mount(el, ctx) {
    el.innerHTML = `<header>Notas</header><textarea data-no-drag maxlength="${TETO}" spellcheck="false" autocomplete="off" aria-label="Notas" placeholder="Escreva aqui. Salva sozinho."></textarea>`;
    const campo = $(el, "textarea"), previa = Boolean(el.closest("[inert]")), chave = `mesa.notas.${ctx.tela}`;
    // base e v: o texto do servidor e a versão dele. minhas: o que mudei desde então, em ordem. saindo: o que já mandei e
    // ainda não voltou ({ texto, n: quantas das minhas foram nele })
    let base = "", v = null, visto = "", minhas = [], saindo = null, timer = 0, compondo = false;
    const guardadas = [];

    const anota = () => {
      if (campo.value === visto) return;
      const m = mudanca(visto, campo.value), u = minhas.length > (saindo?.n || 0) && minhas.at(-1);
      visto = campo.value;
      // seguiu no mesmo lugar: é a mesma mudança, maior
      if (u && m[0] >= u[0] && m[1] <= u[0] + u[2].length) u[2] = aplica(u[2], [m[0] - u[0], m[1] - u[0], m[2]]);
      else minhas.push(m);
    };
    // troca só o pedaço que mudou: o cursor, a seleção e a rolagem ficam
    const poe = ([i, fim, s]) => {
      const { selectionStart, selectionEnd, selectionDirection, scrollTop } = campo;
      const vai = (p) => (p <= i ? p : p >= fim ? p + s.length - fim + i : Math.min(p, i + s.length));
      campo.setRangeText(s, i, fim);
      campo.setSelectionRange(vai(selectionStart), vai(selectionEnd), selectionDirection);
      campo.scrollTop = scrollTop;
      visto = campo.value;
    };
    // um de cada vez, e sem resposta (a Mesa reiniciando) insiste no mesmo: assim dá pra reconhecer quando ele voltar
    const manda = () => {
      clearTimeout(timer);
      if (v === null || !minhas.length) return;
      saindo ??= { texto: campo.value, n: minhas.length };
      ctx.send({ t: "notas", texto: saindo.texto, v });
      timer = setTimeout(manda, DENOVO);
    };
    const salva = () => { if (!saindo) manda(); };

    el.chega = (d) => {
      if (compondo) { guardadas.push(d); return; }
      // digitou e apagou antes de salvar: o meu volta com a mesma versão, e sem reconhecer ele nada mais seria salvo
      if (d.v === v && d.texto !== saindo?.texto) return;
      anota();
      if (d.texto === saindo?.texto) {  // é o meu voltando: o campo pode já estar na frente
        minhas.splice(0, saindo.n);
        saindo = null;
      } else if (d.texto !== base) {
        let fora = [mudanca(base, d.texto)];
        [minhas, fora] = cruza(minhas, fora);
        fora.forEach(poe);
        if (visto.length > TETO) poe([TETO, visto.length, ""]);
        saindo = null;
      }
      ({ texto: base, v } = d);
      clearTimeout(timer);
      if (minhas.length) timer = setTimeout(manda, ESPERA);
    };
    if (previa) return;

    // recarregou com texto ainda não salvo: continua de onde estava
    try {
      const r = JSON.parse(localStorage.getItem(chave));
      if (r) { ({ base, minhas, saindo } = r); campo.value = visto = r.texto; }
    } catch { /* rascunho estragado não vale nada */ }
    localStorage.removeItem(chave);
    campo.addEventListener("input", () => {
      anota();
      if (saindo) return;  // a resposta chama o próximo
      clearTimeout(timer);
      timer = setTimeout(manda, ESPERA);
    });
    campo.addEventListener("blur", salva);
    campo.addEventListener("keydown", (e) => { if (e.key === "Escape") campo.blur(); });
    // no meio de um caractere composto (painel de emoji, acento), mexer no texto cancelaria ele
    campo.addEventListener("compositionstart", () => { compondo = true; });
    campo.addEventListener("compositionend", () => { compondo = false; for (const d of guardadas.splice(0)) el.chega(d); });
    document.addEventListener("visibilitychange", () => { if (document.hidden && el.isConnected) salva(); });
    addEventListener("pagehide", () => {
      if (!el.isConnected || !minhas.length) return;
      salva();
      localStorage.setItem(chave, JSON.stringify({ base, texto: campo.value, minhas, saindo }));
    });
  },
  on: { notas: (d, el) => el.chega(d) },
};
