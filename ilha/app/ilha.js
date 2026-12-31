const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const isl = $('#isl'), raiz = document.documentElement.style;
const TAM = { repouso: [272, 38, 17], mouse: [460, 56, 22], aberta: [620, 232, 30], aviso: [460, 76, 26], nivel: [300, 46, 20], fim: [460, 76, 26], festa: [230, 134, 34] };
const TAM_SEM = { repouso: [184, 38, 17], mouse: [300, 46, 20] }; // sem musica ela encolhe para o que tem a mostrar
const LISTAS = { redes: '#lista-redes', bluetooth: '#lista-bt', avisos: '#lista-avisos' };
// onde pousam a capa [x, y, tamanho, canto] e a hora [x, meio, letra, ancora em %]; x conta do meio da ilha
const LUGAR = {
  repouso: { arte: [-122, 7, 24, 6], hora: [0, 19, 17, 50] },
  mouse: { arte: [-220, 9, 38, 9], hora: [100, 28, 18, 100] },
  aberta: { arte: [-290, 54, 156, 14], hora: [290, 27, 18, 100] }
};
const HORA_SEM = { repouso: [-78, 19, 17, 0], mouse: [132, 23, 18, 100] };
const calmo = matchMedia('(prefers-reduced-motion:reduce)');
const DENTRO = ['redes', 'bluetooth', 'hotspot']; // telas que abrem pela setinha dos controles
const SAIR = { mouse: 280, aberta: 700, aviso: 1500 }; // quanto espera para recolher sem o mouse; os outros estados fecham sozinhos
const ganchos = { estado: [], minuto: [] }; // quem quer saber quando a ilha muda de estado ou o minuto vira (nivel.js, tempo.js, festa.js)
let pagina = 'musica', digitando = null, avisos = [], some;
let mus = { nada: true }, base = 0, arrastando = false;
let st = 'repouso', janela = 'livre', dentro = false, espera;

/* ---------- estados ---------- */
function estado(s) {
  clearTimeout(espera);
  clearTimeout(some);
  if (s === 'aberta' && st !== s && pagina === 'avisos') listarAvisos(); // refaz o "há 5 min"
  st = s;
  if (s === 'aviso' && !dentro) some = setTimeout(estado, 6000, 'repouso');
  isl.dataset.st = s;
  if (s === 'repouso') { fecharSenha(); if (DENTRO.includes(pagina)) aba('controles'); }
  tamanho();
  tempo();
  ganchos.estado.forEach(f => f());
}
// altura da ilha aberta: a do que tem dentro
function altura() {
  if (pagina === 'musica') return mus.nada ? 134 : 232;
  if (pagina === 'controles') return 302;
  const f = LISTAS[pagina] && $(LISTAS[pagina]).children;
  if (!f?.length) return 232;
  const u = f[f.length - 1];
  return Math.min(400, Math.max(190, 94 + u.offsetTop + u.offsetHeight - f[0].offsetTop + 16));
}
function pousar() {
  const l = LUGAR[st], [ax, ay, at, ac] = (l || LUGAR.repouso).arte, [hx, hy, hl, ha] = mus.nada && HORA_SEM[st] || (l || LUGAR.repouso).hora;
  const a = $('#arte').style, t = $('#hora').style, outra = st === 'aberta' && pagina !== 'musica';
  a.transform = `translate(${ax}px,${ay}px) scale(${at / 156})`;
  a.borderRadius = ac * 156 / at + 'px';
  a.opacity = l && !mus.nada && !outra ? 1 : 0;
  a.filter = outra ? 'blur(8px)' : 'none'; // some no mesmo desfoque da pagina
  t.transform = `translate(${hx}px,${hy}px) scale(${hl / 26}) translate(-${ha}%,-50%)`;
  t.opacity = l ? 1 : 0;
}
function tamanho() {
  const s = st, [w, h0, r] = mus.nada && TAM_SEM[s] || TAM[s], h = s === 'aberta' ? altura() : h0;
  if (s === 'aberta') raiz.setProperty('--alt', h + 'px');
  raiz.setProperty('--w', w + 'px'); raiz.setProperty('--h', h + 'px'); raiz.setProperty('--r', r + 'px');
  pousar();
  const parado = s === 'repouso';
  const sumida = janela === 'telacheia', escondida = janela === 'maximizada' && parado;
  isl.classList.toggle('escondida', escondida);
  isl.classList.toggle('sumida', sumida);
  // parte da janela que recebe o mouse
  ilha.area(sumida || isl.classList.contains('aquecendo') ? null : { x: (760 - w) / 2, y: 0, w, h: escondida ? 5 : h });
  vidro(!sumida && !escondida);
  pular();
}
// barrinhas da musica: no passo de 40 ms das telas da Mesa. Animacao de CSS desenha todo quadro do monitor, o dia todo
const eq = $$('.eq i');
let batida = 0, maximo = false; // maximo: "Movimento máximo", no botao direito
function pular() {
  const vai = st === 'repouso' && mus.tocando && !isl.matches('.escondida,.sumida,.aquecendo') && !calmo.matches;
  if (!vai) { clearTimeout(batida); cancelAnimationFrame(-batida); batida = 0; if (st === 'repouso') eq.forEach(e => { e.style.transform = ''; }); return; }
  if (!batida) bater();
}
function bater() {
  const t = performance.now() / 1000;
  eq.forEach((e, i) => { e.style.transform = `scaleY(${(.6 + .24 * Math.sin(t * (5.1 + i * 1.7) + i * 2) + .15 * Math.sin(t * (8.3 - i) + i)).toFixed(3)})`; });
  batida = maximo ? -requestAnimationFrame(bater) : setTimeout(bater, 40 - Date.now() % 40); // negativo = quadro, para saber qual cancelar
}
ilha.aoMaximo(m => { maximo = m; });
ilha.aoMouse(d => {
  dentro = d;
  clearTimeout(espera);
  if (d) clearTimeout(some);
  if (d && st === 'repouso') espera = setTimeout(estado, 160, 'mouse');
  if (!d && SAIR[st] && !digitando) espera = setTimeout(estado, SAIR[st], 'repouso');
});
$$('[data-abrir]').forEach(b => b.onclick = () => estado('aberta'));

const PAGINAS = ['musica', 'controles', 'tempo', 'redes', 'bluetooth', 'hotspot', 'avisos', 'tema'];
$$('[data-ir]').forEach(b => b.onclick = () => aba(b.dataset.ir));
function aba(k) {
  if (pagina === 'redes' && k !== 'redes') fecharSenha();
  pagina = k;
  const n = PAGINAS.indexOf(k), da = DENTRO.includes(k) ? 'controles' : k;
  $$('.pg').forEach(p => {
    const i = PAGINAS.indexOf(p.dataset.pg);
    p.classList.toggle('atual', i === n);
  });
  $$('.abas [data-ir]').forEach(b => b.setAttribute('aria-pressed', b.dataset.ir === da));
  if (st === 'aberta') { estado('aberta'); if (!dentro && !digitando) espera = setTimeout(estado, 1500, 'repouso'); }
  if (k === 'avisos' && st === 'aberta') { isl.classList.remove('novas'); listarAvisos(); }
  if (k === 'hotspot' && !isl.classList.contains('aquecendo')) verHotspot();
  if (k === 'redes' && !isl.classList.contains('aquecendo')) procurar();
  if (k === 'bluetooth' && !isl.classList.contains('aquecendo')) verAparelhos();
}
aba('musica');
// clarao na aba clicada
isl.addEventListener('pointerdown', e => {
  const b = e.button === 0 && !calmo.matches && e.target.closest('.abas button');
  if (!b) return;
  const f = el('i', 'facho'), r = b.getBoundingClientRect();
  f.style.left = e.clientX - r.left + 'px'; f.style.top = e.clientY - r.top + 'px';
  b.append(f);
  f.animate([{ transform: 'scale(.25)', opacity: 1 }, { transform: 'scale(1.25)', opacity: 0 }], { duration: 520, easing: 'cubic-bezier(.23,1,.32,1)', fill: 'forwards' }).onfinish = () => f.remove();
});
isl.oncontextmenu = e => { e.preventDefault(); ilha.menu(); };

/* ---------- estilo ---------- */
function estilo(k) {
  isl.dataset.estilo = k;
  $$('[data-estilo-k]').forEach(b => b.setAttribute('aria-pressed', b.dataset.estiloK === k));
  tamanho();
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
const mmss = x => { x = Math.max(0, Math.floor(x)); return Math.floor(x / 60) + ':' + String(x % 60).padStart(2, '0'); };
const texto = (s, t) => $$(s).forEach(e => { if (e.textContent !== t) e.textContent = t; });
const ICONE = { ant: 'M20 6v12l-8-6zM11 6v12l-8-6z', prox: 'M4 6v12l8-6zM13 6v12l8-6z', pausa: 'M6 4.5h4.2v15H6zM13.8 4.5H18v15h-4.2z', toca: 'M7 4.5v15l12-7.5z' };
const des = (i, k = '') => `<svg class="${k}" viewBox="0 0 24 24"><path d="${ICONE[i]}"/></svg>`;
const bt = (c, d, n, k = '') => `<button class="${k}" data-c="${c}" aria-label="${n}">${d}</button>`;
$$('.ctr').forEach(e => e.innerHTML = bt('anterior', des('ant'), 'Anterior') + bt('tocar', `<span class="ic">${des('toca', 'toca')}${des('pausa', 'pausa')}</span>`, 'Tocar ou pausar', 'pl') + bt('proxima', des('prox'), 'Próxima'));
$$('[data-c]').forEach(b => b.onclick = () => ilha.comando(b.dataset.c));
$('.onda path').setAttribute('d', 'M0 9' + ' q6 -8 12 0 t12 0'.repeat(28));

const barra = $('.prog input'), risco = $$('.trilho i,.prog u');
const andamento = suave(x => risco.forEach(e => { e.style.transform = `translateX(${(x - 1) * 100}%)`; }), 90, .0004);
const onde = () => Math.min(mus.dur, mus.pos + (mus.tocando ? (performance.now() - base) / 1000 : 0)), parte = () => onde() / mus.dur;
let aVista = false;
function tempo() {
  if (!mus.dur || st !== 'aberta' || pagina !== 'musica') { aVista = false; andamento.para(); return; }
  if (arrastando) return;
  barra.max = Math.round(mus.dur); barra.value = onde(); mostrar(onde());
  if (!aVista) andamento.pula(parte()); // acabou de abrir: ja no lugar
  aVista = true;
  if (mus.tocando) andamento.segue(parte); else andamento.vai(parte());
}
function mostrar(p) { texto('#t1', mmss(p)); texto('#t2', '-' + mmss(mus.dur - p)); }
barra.oninput = () => { arrastando = true; mostrar(+barra.value); andamento.vai(barra.value / mus.dur); };
barra.onchange = () => { ilha.comando('ir ' + Math.round(barra.value)); mus.pos = +barra.value; base = performance.now(); if (mus.tocando) andamento.segue(parte); setTimeout(() => arrastando = false, 1200); };

const mexe = (s, de, ms) => { if (!calmo.matches) $$(s).forEach(e => e.animate([de, {}], { duration: ms, easing: 'cubic-bezier(.23,1,.32,1)' })); };
function musica(m) {
  const outra = m.titulo !== mus.titulo;
  mus = m; base = performance.now();
  isl.classList.toggle('sem', !!m.nada);
  isl.classList.toggle('semtempo', !m.dur);
  isl.classList.toggle('parada', !m.tocando);
  texto('.titulo', m.nada ? 'Nada tocando' : m.titulo || 'Sem título');
  texto('.artista', m.nada ? 'Abra uma música ou vídeo' : m.artista || '');
  if (outra) mexe('.faixa .tt,.musica .tt', { opacity: 0, transform: 'translateX(10px)' }, 280);
  if (m.nada) cores(null);
  tamanho(); tempo();
}

/* ---------- cores da capa ---------- */
function cores(img) {
  ambiente(img);
  if (!img) { raiz.setProperty('--luz', 'rgb(90 90 96)'); raiz.setProperty('--capa', 'none'); raiz.setProperty('--tint', '0 0 0'); raiz.setProperty('--accent', '#fff'); return; }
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
  if (f.p < 6) { raiz.setProperty('--luz', 'rgb(150 152 156)'); raiz.setProperty('--tint', '14 14 16'); raiz.setProperty('--accent', '#fff'); return; } // capa em preto e branco
  const h = (Math.atan2(f.y, f.x) * 180 / Math.PI + 360) % 360, s = f.s / f.p;
  raiz.setProperty('--tint', hsl(h, Math.min(.6, s), .11).join(' '));
  raiz.setProperty('--luz', `rgb(${hsl(h, Math.min(.85, Math.max(.5, s)), .42).join(' ')})`);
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
  if (!b64) { setTimeout(() => { if (n !== pedido) return; cores(null); $$('#arte i').forEach(i => i.classList.remove('on')); }, 1500); return; } // evita piscar ao trocar de faixa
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
  const [a, b] = $$('#arte i'), nova = a.classList.contains('on') ? b : a; // a capa nova aparece por cima da velha
  nova.style.backgroundImage = `url("${url}")`;
  a.classList.toggle('on', nova === a); b.classList.toggle('on', nova === b);
  cores(img);
}
ilha.aoWindows(m => {
  if (m.tipo === 'musica') musica(m);
  else if (m.tipo === 'capa') capa(m.dados, m.app);
  else if (m.tipo === 'radios') { radios(m); if (pagina === 'bluetooth') listarBt(); }
  else if (m.tipo === 'redes') { redes = m.lista; $('#procura').hidden = !m.procurando; listar(); }
  else if (m.tipo === 'hotspot') hotspot(m);
  else if (m.tipo === 'aparelhos') { aparelhos = m.lista; listarBt(); }
  else if (m.tipo === 'novos') { novos = m.lista; buscandoBt = m.procurando; buscouBt = true; listarBt(); }
  else if (m.tipo === 'aparelho') { mexendoBt = null; recadoBt = { [m.id]: RECADO[m.resultado] }; if (m.resultado === 'ok') novos = novos.filter(a => a.id !== m.id); listarBt(); }
  else if (m.tipo === 'botoes') botoes(m);
  else if (m.tipo === 'avisos') { avisos = m.lista; listarAvisos(); }
  else if (m.tipo === 'icone') { icones[m.app] = m.dados; listarAvisos(); }
  else if (m.tipo === 'chegou') chegou(m.lista);
  else if (m.tipo === 'conexao') conexao(m);
  else if (m.tipo === 'volume' || m.tipo === 'brilho') nivel(m);
  else if (m.tipo === 'janela') { janela = m.estado; if (janela === 'telacheia') estado('repouso'); else tamanho(); } // estado(st) cancelava o fechar pendente
});

/* ---------- controles ---------- */
const mexeu = {}; // depois de um toque, ignora por um instante as leituras antigas
// o ajudante nao repete leitura igual: a que chegou nesse instante e guardada e vale quando o prazo vence
let lidoRadios, lidoVolume, repoeVolume;
function radios(m) {
  lidoRadios = m;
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
  setTimeout(() => { if (!lidoRadios) return; radios(lidoRadios); if (pagina === 'bluetooth') listarBt(); }, 2600);
});
function nivel(m) {
  const l = $(`[data-nivel=${m.tipo}]`), r = l.querySelector('input');
  if (m.tipo === 'volume') lidoVolume = m;
  if (Date.now() < (mexeu[m.tipo] || 0)) return;
  l.hidden = m.nivel === null;
  if (l.hidden) return;
  andar(l, m.nivel);
  if (m.tipo === 'volume') l.querySelector('use').setAttribute('href', m.mudo || !m.nivel ? '#mudo' : '#vol');
}
// mudou por fora (tecla, outro programa): a barra anda ate la
const andando = {};
function andar(l, para) {
  const r = l.querySelector('input'), k = l.dataset.nivel, de = +r.value, t0 = performance.now();
  cancelAnimationFrame(andando[k]);
  const passo = t => {
    const p = st !== 'aberta' || calmo.matches ? 1 : Math.min(1, Math.max(0, t - t0) / 200);
    r.value = Math.round(de + (para - de) * (1 - (1 - p) ** 3)); pintar(l);
    if (p < 1) andando[k] = requestAnimationFrame(passo);
  };
  passo(t0);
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
    cancelAnimationFrame(andando[k]); mexeu[k] = Date.now() + 900; pintar(l); clearTimeout(resto);
    // so o volume: o brilho e lido uma vez, ao abrir, e voltaria ao valor velho
    if (k === 'volume') { clearTimeout(repoeVolume); repoeVolume = setTimeout(() => { if (lidoVolume) nivel(lidoVolume); }, 950); }
    if (Date.now() - ultimo > 60) mandar(); else resto = setTimeout(mandar, 60);
  };
  l.querySelector('button')?.addEventListener('click', () => ilha.comando('mudo'));
});

/* ---------- botoes da central do Windows ---------- */
const FOCO = ['Desligado', 'Só prioridade', 'Só alarmes'], botao = {};
let mexiBotao = 0;
function botoes(m) {
  if (m.pronto) mexiBotao = 0;
  if (Date.now() < mexiBotao) return; // espera o Windows terminar a mudanca
  for (const b of $$('[data-botao]')) {
    const k = b.dataset.botao, v = botao[k] = m[k];
    b.disabled = v === null;
    b.setAttribute('aria-pressed', v > 0);
    b.querySelector('small').textContent = v === null ? 'Indisponível' : k === 'foco' ? FOCO[v] : v ? 'Ligado' : 'Desligado';
  }
  // PC sem bateria mostra o atalho de som no lugar
  $('[data-atalho=bateria]').hidden = m.bateria === null; $('[data-atalho=som]').hidden = m.bateria !== null;
  $('[data-atalho=bateria]').lastChild.textContent = m.bateria + '%';
}
$$('[data-botao]').forEach(b => b.onclick = () => {
  const k = b.dataset.botao, v = k === 'foco' ? (botao.foco + 1) % 3 : 1 - botao[k];
  const agora = { ...botao, bateria: $('[data-atalho=bateria]').hidden ? null : parseInt($('[data-atalho=bateria]').textContent), [k]: v };
  mexiBotao = 0; botoes(agora);
  mexiBotao = Date.now() + (k === 'hotspot' ? 20000 : 3000);
  if (k === 'hotspot') b.querySelector('small').textContent = 'Aguarde…';
  ilha.comando(`botao ${k} ${v}`);
});
// a ilha termina de recolher antes de abrir a janela: as duas se mexendo juntas podem fazer o monitor piscar
$$('[data-atalho]').forEach(b => b.onclick = () => { estado('repouso'); setTimeout(ilha.abrir, 550, b.dataset.atalho); });

/* ---------- nome e senha do hotspot ---------- */
let repetirHs, vistoHs;
function verHotspot() {
  clearInterval(repetirHs);
  repetirHs = setInterval(() => {
    if (pagina === 'hotspot' && st === 'aberta') return ilha.comando('hotspot');
    clearInterval(repetirHs); vistoHs = ''; $('#hs-dados').replaceChildren(); // fechou: nao deixa a senha guardada na tela
  }, 3000);
  ilha.comando('hotspot');
}
function hotspot(m) {
  if (pagina !== 'hotspot') return;
  $('#hs-estado').textContent = !m.nome ? '' : !m.ligado ? 'Desligado' : m.aparelhos === 1 ? 'Ligado, 1 aparelho' : `Ligado, ${m.aparelhos} aparelhos`;
  if (vistoHs === m.nome + '|' + m.senha) return; // nada mudou: nao mexe no "Copiado"
  vistoHs = m.nome + '|' + m.senha;
  $('#hs-dados').replaceChildren(...!m.nome ? [el('div', 'vazio', 'Conecte o PC à internet para usar o hotspot.')] : [['Nome', m.nome], ['Senha', m.senha]].map(([t, v]) => {
    const d = el('div', 'dado'), b = el('button', 'pilula', 'Copiar');
    b.setAttribute('aria-label', 'Copiar ' + t.toLowerCase());
    b.onclick = () => { ilha.copiar(v); b.textContent = 'Copiado'; setTimeout(() => { b.textContent = 'Copiar'; }, 1600); };
    d.append(el('small', '', t), el('b', '', v), b);
    return d;
  }));
}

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
  const l = $('#lista-redes'), campo = $('.senha input');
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
  coube();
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

/* ---------- aparelhos Bluetooth ---------- */
const RECADO = { ligue: 'Ligue o aparelho: ele se conecta sozinho', codigo: 'Pede um código. Clique para parear pelo Windows', falhou: 'Não deu certo. Veja se ele está ligado e por perto' };
let aparelhos = [], novos = [], buscandoBt = false, buscouBt = false, mexendoBt = null, recadoBt = {}, repetirBt;
function verAparelhos() {
  clearInterval(repetirBt);
  recadoBt = {}; novos = []; buscouBt = buscandoBt;
  repetirBt = setInterval(() => { if (pagina !== 'bluetooth' || st !== 'aberta') return clearInterval(repetirBt); if (!mexendoBt) ilha.comando('aparelhos'); }, 4000);
  ilha.comando('aparelhos'); listarBt();
}
$('#bt-novos').onclick = () => { buscandoBt = buscouBt = true; ilha.comando('procurar'); listarBt(); };
function mexerBt(acao, a) { recadoBt = {}; mexendoBt = { id: a.id, acao }; ilha.comando(`aparelho ${acao} ${b64(a.id)}`); listarBt(); }
function listarBt() {
  const l = $('#lista-bt'), ligado = $('[data-radio=bluetooth]').getAttribute('aria-pressed') === 'true', b = $('#bt-novos');
  b.hidden = !ligado; b.disabled = buscandoBt; b.textContent = buscandoBt ? 'Procurando…' : 'Procurar novos';
  if (!ligado || !aparelhos) return l.replaceChildren(el('div', 'vazio', ligado ? 'O Windows não respondeu. Tente de novo.' : 'Ligue o Bluetooth para ver os aparelhos.'));
  const topo = l.scrollTop, linha = (a, novo) => {
    const e = el('button', 'rede' + (a.conectado ? ' on' : '')), t = el('span'), mexe = mexendoBt?.id === a.id && { conectar: 'Conectando…', desconectar: 'Desconectando…', parear: 'Pareando…' }[mexendoBt.acao];
    t.append(el('b', '', a.nome), el('small', '', mexe || recadoBt[a.id] || (novo ? 'Clique para parear' : a.conectado ? 'Conectado. Clique para desconectar' : a.som ? 'Clique para conectar' : 'Conecta quando você liga ele')));
    e.append(icone('bt'), t, a.conectado ? icone('certo') : el('i'));
    e.disabled = !!mexendoBt;
    e.onclick = () => {
      if (recadoBt[a.id] === RECADO.codigo) { estado('repouso'); return setTimeout(ilha.abrir, 550, 'bluetooth'); }
      mexerBt(novo ? 'parear' : a.conectado ? 'desconectar' : 'conectar', a);
    };
    return e;
  };
  const achados = novos.filter(n => !aparelhos.some(a => a.id === n.id));
  l.replaceChildren(...aparelhos.map(a => linha(a)),
    ...!aparelhos.length && !buscouBt ? [el('div', 'vazio', 'Nenhum aparelho pareado. Clique em Procurar novos.')] : [],
    ...buscouBt ? [el('div', 'parte', achados.length ? 'Por perto' : buscandoBt ? 'Procurando. Deixe o aparelho novo no modo de parear.' : 'Nenhum aparelho novo por perto.')] : [], ...achados.map(a => linha(a, true)));
  l.scrollTop = topo;
  coube();
}

/* ---------- notificacoes ---------- */
const icones = {};
let silencio = false;
const pintarIcone = (e, dono) => { e.style.backgroundImage = icones[dono] ? `url("data:image/png;base64,${icones[dono]}")` : ''; e.replaceChildren(...icones[dono] ? [] : [icone('sino')]); };
function quando(ms) {
  const d = new Date(ms), h = new Date(), min = Math.round((h - d) / 60000);
  if (min < 1) return 'agora';
  if (min < 60) return `há ${min} min`;
  return d.toDateString() === h.toDateString() ? d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : d.toLocaleDateString('pt-BR', { day: 'numeric', month: 'short' }).replace('.', '');
}
function listarAvisos() {
  const l = $('#lista-avisos');
  $('#limpar').hidden = !avisos?.length;
  if (!avisos?.length) {
    isl.classList.remove('novas');
    const v = el('div', 'vazio', avisos ? 'Nenhuma notificação por aqui.' : 'O Windows não liberou a leitura das notificações.');
    if (!avisos) { const b = el('button', '', 'Abrir as configurações'); b.onclick = () => ilha.avisosWindows(); v.append(b); }
    l.replaceChildren(v);
  } else {
    const topo = l.scrollTop;
    l.replaceChildren(...avisos.map(a => {
      const e = el('div', 'av'), c = el('button', 'corpo'), i = el('span', 'ico'), t = el('span', 'tt'), x = el('button', 'fora');
      pintarIcone(i, a.dono);
      t.append(el('small', '', `${a.app}, ${quando(a.hora)}`), el('b', '', a.titulo || a.app), el('span', '', a.texto));
      c.append(i, t); c.title = 'Abrir ' + a.app; c.onclick = () => ilha.comando('aviso abrir ' + a.id);
      x.append(icone('xis')); x.setAttribute('aria-label', 'Tirar'); x.onclick = () => ilha.comando('aviso tirar ' + a.id);
      e.append(c, x);
      return e;
    }));
    l.scrollTop = topo;
  }
  coube();
}
function coube() { if (st === 'aberta' && LISTAS[pagina]) tamanho(); } // a lista mudou: a ilha acompanha
function chegou(lista) {
  if (st === 'aberta' && pagina === 'avisos') return; // ja esta vendo
  isl.classList.add('novas');
  if (silencio || ['aberta', 'fim', 'festa'].includes(st) || janela === 'telacheia') return;
  const a = lista[0], v = $('.chegou');
  pintarIcone(v.querySelector('.ico'), a.dono);
  v.querySelector('small').textContent = a.app + (lista.length > 1 ? `, e mais ${lista.length - 1}` : '');
  v.querySelector('b').textContent = a.titulo || a.app;
  v.querySelector('.tt span').textContent = a.texto;
  estado('aviso');
}
$('.chegou').onclick = () => { estado('aberta'); aba('avisos'); };
$('#limpar').onclick = () => { if (avisos?.length) ilha.comando('aviso limpar ' + avisos.map(a => a.id).join(',')); };
function calar(s) {
  silencio = s;
  const b = $('.topo .calar');
  b.setAttribute('aria-pressed', s);
  b.querySelector('span').textContent = s ? 'Silenciadas' : 'Silenciar';
  $$('.topo .calar use, [data-ir=avisos] use').forEach(u => u.setAttribute('href', s ? '#quieto' : '#sino'));
  if (s && st === 'aviso') estado(dentro ? 'mouse' : 'repouso');
}
$$('.calar').forEach(b => b.onclick = () => ilha.silencio(!silencio));
ilha.aoSilencio(calar);

/* ---------- relogio ---------- */
let minuto = 0;
function relogio() {
  tempo();
  const d = new Date(), m = Math.floor(d / 60000);
  if (m === minuto) return;
  minuto = m;
  const f = o => d.toLocaleString('pt-BR', o);
  texto('.hora', f({ hour: '2-digit', minute: '2-digit' }));
  texto('.data', f({ weekday: 'short' }).replace('.', '') + ', ' + d.getDate() + ' ' + f({ month: 'short' }).replace('.', ''));
  texto('.data-longa', f({ weekday: 'long', day: 'numeric', month: 'long' }));
  ganchos.minuto.forEach(f => f());
}
setInterval(relogio, 500);
relogio(); musica({ nada: true });

// aquece: passa por todas as telas uma vez, invisivel, para a placa de video preparar tudo antes do primeiro uso
(async () => {
  const z = ms => new Promise(r => setTimeout(r, ms));
  const e = await ilha.escolhas();
  calar(e.silencio); estilo(e.estilo); maximo = e.maximo === true; listarAvisos();
  await document.fonts.ready;
  for (let i = 0; i < 2; i++) for (const [s, a] of [['mouse', 'musica'], ['aberta', 'musica'], ['aberta', 'controles'], ['aberta', 'tempo'], ['aberta', 'redes'], ['aberta', 'bluetooth'], ['aberta', 'hotspot'], ['aberta', 'avisos'], ['aberta', 'tema'], ['aviso', 'musica'], ['nivel', 'musica'], ['fim', 'musica'], ['festa', 'musica'], ['repouso', 'musica']]) { aba(a); estado(s); await z(i ? 60 : 160); }
  isl.classList.remove('aquecendo');
  estado('repouso');
})();

