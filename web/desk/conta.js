// Conta digitada na busca da tela de apps. Analisador próprio (descida recursiva): nada de eval.

const PEDACO = /\s*(?:(\d[\d.,]*|[.,]\d+)|(de(?![\p{L}\d])|[-+*/^()%x×÷]))/iuy;

/** "1.234,56" é milhar brasileiro; um ponto só, sem vírgula, é decimal. Torto = NaN. */
function numero(t) {
  if (/^(\d{1,3}(\.\d{3})+|\d*),\d+$/.test(t)) return Number(t.replaceAll(".", "").replace(",", "."));
  if (/^\d{1,3}(\.\d{3}){2,}$/.test(t)) return Number(t.replaceAll(".", ""));
  return /^(\d+\.?\d*|\.\d+)$/.test(t) ? Number(t) : NaN;
}

/** O valor da conta, ou null: não é conta (nome de programa, número solto), está pela metade ou não tem resultado. */
export function conta(texto) {
  const s = String(texto).trim(), pecas = [];
  if (s.length > 200) return null;
  for (PEDACO.lastIndex = 0; PEDACO.lastIndex < s.length;) {
    const m = PEDACO.exec(s);
    if (!m) return null;
    pecas.push(m[1] ? numero(m[1]) : m[2].toLowerCase());
  }
  let i = 0, contas = 0;
  const falha = () => { throw new SyntaxError("conta"); };
  const vem = (...ops) => ops.includes(pecas[i]) && pecas[i++];
  const vale = (v, pct = false) => (Number.isFinite(v) ? { v, pct } : falha());

  function soma() {
    let a = produto(), op;
    while ((op = vem("+", "-"))) {
      const b = produto(), sinal = op === "+" ? 1 : -1;
      contas++;
      // "200 + 10%" soma 10% de 200; "10% + 5%" continua sendo porcentagem
      a = vale(a.v + sinal * (b.pct && !a.pct ? a.v * b.v : b.v), a.pct && b.pct);
    }
    return a;
  }
  function produto() {
    let a = sinal(), op;
    while ((op = vem("*", "x", "×", "/", "÷", "de"))) {
      if (op === "de" && !a.pct) falha();
      const b = sinal();
      contas++;
      a = vale(op === "/" || op === "÷" ? a.v / b.v : a.v * b.v);
    }
    return a;
  }
  function sinal() {
    const op = vem("+", "-");
    if (!op) return potencia();
    const a = sinal();
    return op === "-" ? { v: -a.v, pct: a.pct } : a;
  }
  function potencia() {
    const a = porcento();
    if (!vem("^")) return a;
    contas++;
    return vale(a.v ** sinal().v);
  }
  function porcento() {
    let a;
    if (vem("(")) {
      a = soma();
      if (!vem(")")) falha();
    } else a = typeof pecas[i] === "number" ? vale(pecas[i++]) : falha();
    return vem("%") ? { v: a.v / 100, pct: true } : a;
  }

  try {
    const { v } = soma();
    return i === pecas.length && contas ? v : null;
  } catch (e) {
    if (e instanceof SyntaxError) return null;
    throw e;
  }
}

/** Em pt-BR: vírgula, sem separador de milhar, até 10 casas, sem "-0" nem 0,30000000000000004. */
export function escreve(n) {
  const limpo = Number.isInteger(n) ? n : Number(n.toPrecision(15));
  const t = limpo.toLocaleString("pt-BR", { useGrouping: false, maximumFractionDigits: 10 });
  return t === "-0" ? "0" : t;
}
