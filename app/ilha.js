const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const isl = $('#isl'), raiz = document.documentElement.style;
const TAM = { repouso: [272, 38, 17], mouse: [580, 58, 23], aberta: [620, 236, 32] };
let st = 'repouso', janela = 'livre', dentro = false, espera;

/* ---------- estados ---------- */
function estado(s) {
  clearTimeout(espera);
  st = s;
  const [w, h, r] = TAM[s];
  raiz.setProperty('--w', w + 'px'); raiz.setProperty('--h', h + 'px'); raiz.setProperty('--r', r + 'px');
  isl.dataset.st = s;
  const parado = s === 'repouso';
  const sumida = janela === 'telacheia', escondida = janela === 'maximizada' && parado;
  isl.classList.toggle('escondida', escondida);
  isl.classList.toggle('sumida', sumida);
  // parte da janela que recebe o mouse
  ilha.area(sumida ? null : { x: (760 - w) / 2, y: 0, w, h: escondida ? 5 : h });
  vidro(!sumida && !escondida);
}
ilha.aoMouse(d => {
  dentro = d;
  clearTimeout(espera);
  if (d && st === 'repouso') espera = setTimeout(estado, 70, 'mouse');
  if (!d && st !== 'repouso') espera = setTimeout(estado, st === 'aberta' ? 700 : 280, 'repouso');
});
$$('[data-abrir]').forEach(b => b.onclick = () => estado('aberta'));

/* ---------- vidro: desenha, desfocado, o que esta atras da ilha ---------- */
const cv = $('#vidro'), g = cv.getContext('2d', { alpha: false }), video = document.createElement('video');
let fluxo = null, querVidro = false, abrindo = false, tela;
video.muted = true;
async function vidro(on) {
  querVidro = on;
  if (!on) {
    fluxo?.getTracks().forEach(t => t.stop());
    fluxo = null; video.srcObject = null; cv.classList.remove('on');
    return;
  }
  if (fluxo || abrindo) return;
  abrindo = true;
  try {
    tela = await ilha.tela();
    const f = await navigator.mediaDevices.getUserMedia({ audio: false, video: { mandatory: {
      chromeMediaSource: 'desktop', chromeMediaSourceId: tela.id, maxWidth: 960, maxHeight: 540, maxFrameRate: 15 } } });
    fluxo = f;
    if (querVidro) { video.srcObject = f; await video.play(); video.requestVideoFrameCallback(quadro); }
  } catch (e) { console.error('vidro', e.message); }
  abrindo = false;
  if (!querVidro) vidro(false);
}
function quadro() {
  if (!fluxo) return;
  const k = video.videoWidth / tela.largura;
  g.filter = 'blur(3px)';
  g.drawImage(video, (tela.largura - 760) / 2 * k, 0, 760 * k, 340 * k, 0, 0, cv.width, cv.height);
  cv.classList.add('on');
  video.requestVideoFrameCallback(quadro);
}

/* ---------- musica ---------- */
let mus = { nada: true }, base = 0, arrastando = false;
const mmss = x => { x = Math.max(0, Math.floor(x)); return Math.floor(x / 60) + ':' + String(x % 60).padStart(2, '0'); };
const texto = (s, t) => $$(s).forEach(e => { if (e.textContent !== t) e.textContent = t; });
const ICONE = { ant: 'M20 6v12l-8-6zM11 6v12l-8-6z', prox: 'M4 6v12l8-6zM13 6v12l8-6z', pausa: 'M6 4.5h4.2v15H6zM13.8 4.5H18v15h-4.2z', toca: 'M7 4.5v15l12-7.5z' };
const bt = (c, i, n, k = '') => `<button class="${k}" data-c="${c}" aria-label="${n}"><svg viewBox="0 0 24 24"><path d="${ICONE[i]}"/></svg></button>`;
$$('.ctr').forEach(e => e.innerHTML = bt('anterior', 'ant', 'Anterior') + bt('tocar', 'pausa', 'Tocar ou pausar', 'pl') + bt('proxima', 'prox', 'Próxima'));
$$('[data-c]').forEach(b => b.onclick = () => ilha.comando(b.dataset.c));
$('.onda path').setAttribute('d', 'M0 9' + ' q6 -8 12 0 t12 0'.repeat(28));

const barra = $('.prog input');
function tempo() {
  if (arrastando || !mus.dur) return;
  const p = Math.min(mus.dur, mus.pos + (mus.tocando ? (performance.now() - base) / 1000 : 0));
  barra.max = Math.round(mus.dur); barra.value = p; mostrar(p);
}
function mostrar(p) {
  $('.prog').style.setProperty('--pp', p / mus.dur * 100 + '%');
  $('#t1').textContent = mmss(p); $('#t2').textContent = '-' + mmss(mus.dur - p);
}
barra.oninput = () => { arrastando = true; mostrar(+barra.value); };
barra.onchange = () => { ilha.comando('ir ' + Math.round(barra.value)); mus.pos = +barra.value; base = performance.now(); setTimeout(() => arrastando = false, 1200); };

function musica(m) {
  mus = m; base = performance.now();
  isl.classList.toggle('sem', !!m.nada);
  isl.classList.toggle('semtempo', !m.dur);
  isl.classList.toggle('parada', !m.tocando);
  texto('.titulo', m.nada ? 'Nada tocando' : m.titulo || 'Sem título');
  texto('.artista', m.nada ? 'Abra uma música ou vídeo' : m.artista || '');
  $$('.pl path').forEach(p => p.setAttribute('d', ICONE[m.tocando ? 'pausa' : 'toca']));
  if (m.nada) cores(null);
  tempo();
}

/* ---------- cores da capa ---------- */
function cores(img) {
  if (!img) { raiz.setProperty('--capa', 'none'); raiz.setProperty('--tint', '0 0 0'); raiz.setProperty('--accent', '#fff'); return; }
  const n = 24, c = new OffscreenCanvas(n, n).getContext('2d', { willReadFrequently: true });
  c.drawImage(img, 0, 0, n, n);
  const d = c.getImageData(0, 0, n, n).data, faixas = Array.from({ length: 12 }, () => ({ p: 0, x: 0, y: 0, s: 0 }));
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i] / 255, v = d[i + 1] / 255, b = d[i + 2] / 255, mx = Math.max(r, v, b), mn = Math.min(r, v, b), dl = mx - mn;
    if (dl < .08) continue;
    const h = (mx === r ? (v - b) / dl + 6 : mx === v ? (b - r) / dl + 2 : (r - v) / dl + 4) % 6 * 60;
    const f = faixas[Math.floor(h / 30) % 12], a = h * Math.PI / 180;
    f.p += dl; f.x += Math.cos(a) * dl; f.y += Math.sin(a) * dl; f.s += dl * dl / mx;
  }
  const f = faixas.reduce((a, b) => b.p > a.p ? b : a);
  if (f.p < 6) { raiz.setProperty('--tint', '14 14 16'); raiz.setProperty('--accent', '#fff'); return; } // capa em preto e branco
  const h = (Math.atan2(f.y, f.x) * 180 / Math.PI + 360) % 360, s = f.s / f.p;
  raiz.setProperty('--tint', hsl(h, Math.min(.6, s), .11).join(' '));
  raiz.setProperty('--accent', `rgb(${hsl(h, Math.min(.9, Math.max(.6, s)), .78).join(' ')})`);
}
function hsl(h, s, l) {
  const q = n => { const k = (n + h / 30) % 12; return Math.round(255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); };
  return [q(0), q(8), q(4)];
}
let pedido = 0;
async function capa(b64, app) {
  const n = ++pedido;
  if (!b64) { setTimeout(() => { if (n === pedido) cores(null); }, 1500); return; } // evita piscar ao trocar de faixa
  const tipo = b64.startsWith('iVBOR') ? 'png' : b64.startsWith('UklGR') ? 'webp' : 'jpeg', img = new Image();
  img.src = `data:image/${tipo};base64,${b64}`;
  try { await img.decode(); } catch { return; }
  if (n !== pedido) return;
  let url = img.src;
  if (/spotify/i.test(app) && img.width === 300 && img.height === 300) { // tira a moldura que o Spotify coloca
    const c = document.createElement('canvas'); c.width = c.height = 234;
    c.getContext('2d').drawImage(img, 33, 0, 234, 234, 0, 0, 234, 234);
    url = c.toDataURL('image/png');
    img.src = url; await img.decode();
    if (n !== pedido) return;
  }
  raiz.setProperty('--capa', `url("${url}")`);
  cores(img);
}
ilha.aoWindows(m => {
  if (m.tipo === 'musica') musica(m);
  else if (m.tipo === 'capa') capa(m.dados, m.app);
  else if (m.tipo === 'janela') { janela = m.estado; estado(janela === 'telacheia' ? 'repouso' : st); }
});

/* ---------- relogio ---------- */
function relogio() {
  const d = new Date(), f = o => d.toLocaleString('pt-BR', o);
  texto('.hora', f({ hour: '2-digit', minute: '2-digit' }));
  texto('.data', f({ weekday: 'short' }).replace('.', '') + ', ' + d.getDate() + ' ' + f({ month: 'short' }).replace('.', ''));
  texto('.data-longa', f({ weekday: 'long', day: 'numeric', month: 'long' }));
  tempo();
}
setInterval(relogio, 500);
relogio(); musica({ nada: true }); estado('repouso');
