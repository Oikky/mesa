// A foto de bloqueio do Windows: a cada meia hora desenha o céu da hora (web/desk/bloqueio.html?foto), escondido, e guarda
// em config/bloqueio/. Quem põe no Windows é o server/bloqueio.py. Liga com config/bloqueio.on.
const { BrowserWindow, screen } = require("electron");
const fs = require("node:fs");
const path = require("node:path");

const CONFIG = path.join(__dirname, "..", "config"), PASTA = path.join(CONFIG, "bloqueio"), LIGADA = path.join(CONFIG, "bloqueio.on");
const CADA = 30 * 60000;
let feita = 0, fazendo = false;

async function tira() {
  const d = screen.getPrimaryDisplay(), k = d.scaleFactor;
  const win = new BrowserWindow({ show: false, width: d.bounds.width, height: d.bounds.height, useContentSize: true, frame: false, webPreferences: { offscreen: true, partition: "sobre" } });
  try {
    await win.loadURL("http://127.0.0.1:8070/desk/bloqueio.html?foto");
    for (let i = 0; i < 40 && win.getTitle() !== "pronta"; i++) await new Promise((ok) => setTimeout(ok, 200));
    if (win.getTitle() !== "pronta") throw new Error("o céu não ficou pronto");
    const img = await win.webContents.capturePage(), w = Math.round(d.bounds.width * k);
    fs.mkdirSync(PASTA, { recursive: true });
    // nome novo e depois troca: o servidor nunca pega pela metade
    const parte = path.join(PASTA, "ceu.parte");
    fs.writeFileSync(parte, (img.getSize().width === w ? img : img.resize({ width: w, quality: "best" })).toJPEG(93));
    fs.renameSync(parte, path.join(PASTA, "ceu.jpg"));
    feita = Date.now();
  } finally {
    win.destroy();
  }
}

module.exports = function ceu() {
  const tick = async () => {
    if (fazendo || !fs.existsSync(LIGADA) || Date.now() - feita < CADA) return;
    fazendo = true;
    try { await tira(); } catch (e) { console.log(new Date().toISOString(), "[bloqueio]", e.message); }
    fazendo = false;
  };
  setTimeout(tick, 15000);  // no login as telas vêm primeiro
  setInterval(tick, 60000);
};
