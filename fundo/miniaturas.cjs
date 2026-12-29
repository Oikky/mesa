// Miniaturas ao vivo de várias janelas (o próprio Windows desenha, por cima da página): o Alt+Tab e as prévias da barra.
const koffi = require("koffi");

const dwm = koffi.load("dwmapi.dll");
const MR = koffi.struct("MiniRect", { l: "int", t: "int", r: "int", b: "int" });
const MS = koffi.struct("MiniSize", { cx: "int", cy: "int" });
// os structs do DWM são empacotados de 1 em 1 byte
koffi.pack("MiniProps", { dwFlags: "uint32", rcDestination: MR, rcSource: MR, opacity: "uint8", fVisible: "int", fSourceClientAreaOnly: "int" });
const Registrar = dwm.func("int DwmRegisterThumbnail(intptr_t, intptr_t, _Out_ intptr_t *)");
const Soltar = dwm.func("int DwmUnregisterThumbnail(intptr_t)");
const Tamanho = dwm.func("int DwmQueryThumbnailSourceSize(intptr_t, _Out_ MiniSize *)");
const Atualizar = dwm.func("int DwmUpdateThumbnailProperties(intptr_t, MiniProps *)");
const zero = { l: 0, t: 0, r: 0, b: 0 };

/** `dona()`: a nossa janela, onde elas aparecem. Devolve { poe(lista), solta() }. */
module.exports = function miniaturas(dona) {
  const minis = new Map();  // janela -> { id, cx, cy, desde }
  const solta = () => {
    for (const m of minis.values()) if (m.id) Soltar(m.id);
    minis.clear();
  };
  /** Uma por janela, cada uma dentro da `area` dela (px de verdade, relativos à nossa janela), sem distorcer e surgindo
   *  de leve. A página manda de novo a cada quadro enquanto elas andam. */
  const poe = (lista) => {
    const nossa = dona();
    if (!nossa) return;
    for (const [h, m] of minis) if (!lista.some((j) => j.h === h)) { if (m.id) Soltar(m.id); minis.delete(h); }
    for (const { h, x, y, w, a } of lista) {
      let m = minis.get(h);
      if (!m) {
        const alca = [0], s = {};
        m = { id: 0, desde: Date.now() };
        minis.set(h, m);
        if (Registrar(nossa, h, alca) !== 0) continue;  // janela que sumiu: fica o ícone da página
        Tamanho(alca[0], s);
        if (s.cx && s.cy) Object.assign(m, { id: alca[0], cx: s.cx, cy: s.cy }); else Soltar(alca[0]);
      }
      if (!m.id) continue;
      const escala = Math.min(w / m.cx, a / m.cy), lw = Math.round(m.cx * escala), la = Math.round(m.cy * escala);
      const l = Math.round(x + (w - lw) / 2), topo = Math.round(y + (a - la) / 2);
      const opacity = Math.min(255, Math.round((Date.now() - m.desde) * 1.6));
      Atualizar(m.id, { dwFlags: 0x0d, rcDestination: { l, t: topo, r: l + lw, b: topo + la }, rcSource: zero, opacity, fVisible: 1, fSourceClientAreaOnly: 0 });
    }
  };
  return { poe, solta };
};
