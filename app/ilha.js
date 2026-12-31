const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const isl = $('#isl'), raiz = document.documentElement.style;
const TAM = { repouso: [272, 38, 17], mouse: [580, 58, 23], aberta: [620, 248, 32] };
let pagina = 'musica', digitando = null;
let st = 'repouso', janela = 'livre', dentro = false, espera;

/* ---------- estados ---------- */
function estado(s) {
  clearTimeout(espera);
  st = s;
  const [w, h0, r] = TAM[s], h = s === 'aberta' && pagina === 'redes' ? 370 : h0;
  if (s === 'aberta') raiz.setProperty('--alt', h + 'px');
  raiz.setProperty('--w', w + 'px'); raiz.setProperty('--h', h + 'px'); raiz.setProperty('--r', r + 'px');
  isl.dataset.st = s;
  const parado = s === 'repouso';
  const sumida = janela === 'telacheia', escondida = janela === 'maximizada' && parado;
  isl.classList.toggle('escondida', escondida);
  isl.classList.toggle('sumida', sumida);
  if (parado) { fecharSenha(); if (pagina === 'redes') aba('controles'); }
  // parte da janela que recebe o mouse
  ilha.area(sumida || isl.classList.contains('aquecendo') ? null : { x: (760 - w) / 2, y: 0, w, h: escondida ? 5 : h });
  vidro(!sumida && !escondida);
}
ilha.aoMouse(d => {
  dentro = d;
  clearTimeout(espera);
  if (d && st === 'repouso') espera = setTimeout(estado, 70, 'mouse');
  if (!d && st !== 'repouso' && !digitando) espera = setTimeout(estado, st === 'aberta' ? 700 : 280, 'repouso');
});
$$('[data-abrir]').forEach(b => b.onclick = () => estado('aberta'));

const PAGINAS = ['musica', 'controles', 'redes', 'tema'], ABAS = ['musica', 'controles', 'tema'];
$$('[data-ir]').forEach(b => b.onclick = () => aba(b.dataset.ir));
function aba(k) {
  if (pagina === 'redes' && k !== 'redes') fecharSenha();
  pagina = k;
  const n = PAGINAS.indexOf(k), da = k === 'redes' ? 'controles' : k;
  $$('.pg').forEach(p => {
    const i = PAGINAS.indexOf(p.dataset.pg);
    p.classList.toggle('atual', i === n); p.classList.toggle('antes', i < n);
  });
  $('.abas').style.setProperty('--aba', ABAS.indexOf(da));
  $$('.abas [data-ir]').forEach(b => b.setAttribute('aria-pressed', b.dataset.ir === da));
  if (st === 'aberta') { estado('aberta'); if (!dentro && !digitando) espera = setTimeout(estado, 1500, 'repouso'); }
  if (k === 'redes' && !isl.classList.contains('aquecendo')) procurar();
}
aba('musica');
isl.oncontextmenu = e => { e.preventDefault(); ilha.menu(); };

/* ---------- estilo ---------- */
function estilo(k) {
  isl.dataset.estilo = k;
  $$('[data-estilo-k]').forEach(b => b.setAttribute('aria-pressed', b.dataset.estiloK === k));
  estado(st);
}
$$('[data-estilo-k]').forEach(b => b.onclick = () => ilha.estilo(b.dataset.estiloK));
ilha.aoEstilo(estilo);

/* ---------- vidro: desenha, desfocado, o que esta atras da ilha ---------- */
const cv = $('#vidro'), g = cv.getContext('2d', { alpha: false }), video = document.createElement('video');
let fluxo = null, querVidro = false, abrindo = false, tela, esperaVidro;
video.muted = true;
function vidro(on) {
  on = on && isl.dataset.estilo === 'vidro';
  if (on === querVidro) return;
  querVidro = on;
  clearTimeout(esperaVidro);
  // liga so depois da animacao, para nao engasgar
  if (on) esperaVidro = setTimeout(ligarVidro, 520, true); else ligarVidro(false);
}
async function ligarVidro(on) {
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
      chromeMediaSource: 'desktop', chromeMediaSourceId: tela.id, maxWidth: 640, maxHeight: 360, maxFrameRate: 12 } } });
    fluxo = f;
    if (querVidro) { video.srcObject = f; await video.play(); video.requestVideoFrameCallback(quadro); }
  } catch (e) { console.error('vidro', e.message); }
  abrindo = false;
  if (!querVidro) ligarVidro(false);
}
function quadro() {
  if (!fluxo) return;
  const k = video.videoWidth / tela.largura;
  g.filter = 'blur(3px) brightness(.72) saturate(1.4)';
  g.drawImage(video, (tela.largura - 760) / 2 * k, 0, 760 * k, 428 * k, 0, 0, cv.width, cv.height);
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
  ambiente(img);
  if (!img) { raiz.setProperty('--luz', '90 90 96'); raiz.setProperty('--capa', 'none'); raiz.setProperty('--tint', '0 0 0'); raiz.setProperty('--accent', '#fff'); return; }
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
  if (f.p < 6) { raiz.setProperty('--luz', '150 152 156'); raiz.setProperty('--tint', '14 14 16'); raiz.setProperty('--accent', '#fff'); return; } // capa em preto e branco
  const h = (Math.atan2(f.y, f.x) * 180 / Math.PI + 360) % 360, s = f.s / f.p;
  raiz.setProperty('--tint', hsl(h, Math.min(.6, s), .11).join(' '));
  raiz.setProperty('--luz', hsl(h, Math.min(.85, Math.max(.5, s)), .42).join(' '));
  raiz.setProperty('--accent', `rgb(${hsl(h, Math.min(.9, Math.max(.6, s)), .78).join(' ')})`);
}
// capa bem desfocada, desenhada uma vez so por musica
const ga = $('#amb').getContext('2d');
function ambiente(img) {
  $('#amb').classList.toggle('on', !!img);
  if (!img) return;
  ga.filter = 'blur(9px) saturate(1.5) brightness(.68)';
  ga.drawImage(img, -20, -40, 136, 124);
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
  else if (m.tipo === 'radios') radios(m);
  else if (m.tipo === 'redes') { redes = m.lista; $('#procura').hidden = !m.procurando; listar(); }
  else if (m.tipo === 'conexao') conexao(m);
  else if (m.tipo === 'volume' || m.tipo === 'brilho') nivel(m);
  else if (m.tipo === 'janela') { janela = m.estado; estado(janela === 'telacheia' ? 'repouso' : st); }
});

/* ---------- controles ---------- */
const mexeu = {}; // depois de um toque, ignora por um instante as leituras antigas
function radios(m) {
  for (const b of $$('[data-radio]')) {
    const k = b.dataset.radio, on = m[k];
    if (Date.now() < (mexeu[k] || 0)) continue;
    b.disabled = on === null;
    b.setAttribute('aria-pressed', on === true);
    b.querySelector('small').textContent = on === null ? 'Não encontrado' : !on ? 'Desligado' : k === 'wifi' ? m.rede || 'Ligado, sem conexão' : 'Ligado';
  }
}
$$('[data-radio]').forEach(b => b.onclick = () => {
  const k = b.dataset.radio, on = b.getAttribute('aria-pressed') !== 'true';
  mexeu[k] = Date.now() + 2500;
  b.setAttribute('aria-pressed', on);
  b.querySelector('small').textContent = on ? 'Ligando…' : 'Desligando…';
  ilha.comando(`${k} ${on ? 'on' : 'off'}`);
});
function nivel(m) {
  const l = $(`[data-nivel=${m.tipo}]`), r = l.querySelector('input');
  if (Date.now() < (mexeu[m.tipo] || 0)) return;
  l.hidden = m.nivel === null;
  if (l.hidden) return;
  r.value = m.nivel; pintar(l);
  if (m.tipo === 'volume') l.querySelector('use').setAttribute('href', m.mudo || !m.nivel ? '#mudo' : '#vol');
}
function pintar(l) {
  const r = l.querySelector('input');
  r.style.setProperty('--p', r.value + '%'); l.querySelector('output').textContent = r.value;
}
$$('[data-nivel]').forEach(l => {
  const k = l.dataset.nivel, r = l.querySelector('input');
  let ultimo = 0, resto;
  const mandar = () => { ultimo = Date.now(); ilha.comando(`${k} ${r.value}`); };
  r.oninput = () => {
    mexeu[k] = Date.now() + 900; pintar(l); clearTimeout(resto);
    if (Date.now() - ultimo > 60) mandar(); else resto = setTimeout(mandar, 60);
  };
  l.querySelector('button')?.addEventListener('click', () => ilha.comando('mudo'));
});

/* ---------- redes Wi-Fi ---------- */
let redes = [], conectando = null, erro = {}, repetir;
const b64 = t => btoa(String.fromCharCode(...new TextEncoder().encode(t)));
const icone = n => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), u = document.createElementNS('http://www.w3.org/2000/svg', 'use'); u.setAttribute('href', '#' + n); s.append(u); return s; };
const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x) e.textContent = x; return e; };
function procurar() {
  clearInterval(repetir);
  repetir = setInterval(() => { if (pagina !== 'redes' || st !== 'aberta') return clearInterval(repetir); if (!conectando) ilha.comando('redes'); }, 12000);
  $('#procura').hidden = false;
  ilha.comando('redes');
}
function conectar(nome, senha) {
  erro = {}; conectando = nome;
  fecharSenha();
  ilha.comando(`conectar ${b64(nome)} ${senha ? b64(senha) : '-'}`);
  listar();
}
function conexao(m) {
  conectando = null;
  erro = m.resultado === 'ok' ? {} : { [m.rede]: { senha: 'Não conectou. Confira a senha.', sumiu: 'Essa rede não está mais no alcance.', falhou: 'Não conectou. Tente pela lista do Windows.' }[m.resultado] };
  if (m.resultado === 'senha' && pagina === 'redes' && st === 'aberta') digitando = m.rede;
  listar();
  if (digitando) focar();
}
function fecharSenha() { if (digitando === null) return; digitando = null; ilha.foco(false); listar(); }
function focar() { ilha.foco(true); setTimeout(() => $('.senha input')?.focus(), 60); }
function listar() {
  const l = $('.lista'), campo = $('.senha input');
  if (digitando && campo && campo.dataset.rede === digitando && redes?.some(r => r.nome === digitando)) return; // nao apaga o que esta sendo digitado
  if (!redes?.length) {
    const v = el('div', 'vazio', redes ? 'Procurando redes por perto…' : 'Ligue o Wi-Fi para ver as redes.'), b = el('button', '', 'Abrir a lista do Windows');
    b.onclick = () => ilha.redesWindows(); v.append(b);
    return l.replaceChildren(v);
  }
  const topo = l.scrollTop;
  l.replaceChildren(...redes.flatMap(r => {
    const aqui = conectando === r.nome;
    const e = el('button', 'rede' + (r.conectada ? ' on' : '') + (r.sinal < 40 ? ' fraca' : '')), t = el('span');
    t.append(el('b', '', r.nome), el('small', '', aqui ? 'Conectando…' : erro[r.nome] || (r.conectada ? 'Conectada' : r.salva ? 'Salva' : r.acesso === 'aberta' ? 'Aberta, sem senha' : r.acesso === 'senha' ? 'Pede senha' : 'Abre pelo Windows')));
    e.append(icone('wifi'), t, r.conectada ? icone('certo') : r.acesso === 'aberta' ? el('i') : icone('cadeado'));
    e.disabled = !!conectando;
    e.onclick = () => {
      if (r.conectada) return;
      if (r.salva || r.acesso === 'aberta') return conectar(r.nome);
      if (r.acesso === 'outra') return ilha.redesWindows();
      digitando = r.nome; listar(); focar();
    };
    return digitando === r.nome ? [e, formulario(r)] : [e];
  }));
  l.scrollTop = topo;
}
function formulario(r) {
  const f = el('form', 'senha'), i = el('input'), ok = el('button', 'ir', 'Conectar'), nao = el('button', '', 'Cancelar');
  i.type = 'password'; i.placeholder = 'Senha da rede'; i.maxLength = 63; i.autocomplete = 'off'; i.dataset.rede = r.nome; i.setAttribute('aria-label', 'Senha da rede ' + r.nome);
  nao.type = 'button'; nao.onclick = fecharSenha;
  f.onsubmit = e => { e.preventDefault(); if (i.value.length < 8) { i.value = ''; i.placeholder = 'A senha tem 8 letras ou mais'; return; } conectar(r.nome, i.value); };
  i.onkeydown = e => { if (e.key === 'Escape') fecharSenha(); };
  f.append(i, nao, ok);
  return f;
}
// clicou em outro programa enquanto digitava a senha: cancela
addEventListener('blur', () => { if (digitando === null) return; fecharSenha(); if (!dentro) espera = setTimeout(estado, 700, 'repouso'); });

/* ---------- relogio ---------- */
function relogio() {
  const d = new Date(), f = o => d.toLocaleString('pt-BR', o);
  texto('.hora', f({ hour: '2-digit', minute: '2-digit' }));
  texto('.data', f({ weekday: 'short' }).replace('.', '') + ', ' + d.getDate() + ' ' + f({ month: 'short' }).replace('.', ''));
  texto('.data-longa', f({ weekday: 'long', day: 'numeric', month: 'long' }));
  tempo();
}
setInterval(relogio, 500);
relogio(); musica({ nada: true });

// aquece: passa por todas as telas uma vez, invisivel, para a placa de video preparar tudo antes do primeiro uso
(async () => {
  const z = ms => new Promise(r => setTimeout(r, ms));
  estilo(await ilha.qualEstilo());
  await document.fonts.ready;
  for (let i = 0; i < 2; i++) for (const [s, a] of [['mouse', 'musica'], ['aberta', 'musica'], ['aberta', 'controles'], ['aberta', 'redes'], ['aberta', 'tema'], ['repouso', 'musica']]) { aba(a); estado(s); await z(i ? 60 : 160); }
  isl.classList.remove('aquecendo');
  estado('repouso');
})();

