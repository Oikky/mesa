// Virada do ano: nos ultimos 10 segundos a ilha abre contando; a meia-noite, "Feliz 2027!" com fogos por 20 s. No resto do ano so olha a hora uma vez por minuto.
(() => {
  const CONTA = [230, 134, 34], FESTA = [620, 264, 36], DURA = 20000, L = FESTA[0], A = FESTA[1];
  const v = $('.v.festa'), cv = v.querySelector('canvas'), dois = v.querySelectorAll('b'), legenda = v.querySelector('span'), clarao = v.querySelector('.clarao');
  let desvio = 0, passo, quadro = 0, meia = 0, fechada = 0, vez = 0; // meia: a meia-noite, no relogio de verdade; fechada: ano que a pessoa ja dispensou
  const agora = () => new Date(Date.now() + desvio), acabou = () => !!fogos && agora().getMonth() === 0;

  function confere() {
    clearTimeout(passo);
    const d = agora(), ano = d.getFullYear(), falta = new Date(ano + 1, 0, 1) - d, foi = d - new Date(ano, 0, 1), contando = falta <= 10000, novo = contando ? ano + 1 : ano;
    if (isl.classList.contains('aquecendo')) { passo = setTimeout(confere, 500); return; }
    if (!contando && foi >= DURA) {
      if (st === 'festa') sair();
      if (falta < 120000) { if (falta > 13000) ensaiar(); passo = setTimeout(confere, falta - 10000); }
      return;
    }
    if (fechada === novo) return;
    if (janela === 'telacheia' || digitando) { passo = setTimeout(confere, 500); return; } // saiu a tempo: entra no meio
    abrir(contando ? CONTA : FESTA);
    if (contando) {
      legenda.textContent = 'para ' + novo;
      escrever(String(Math.ceil(falta / 1000)));
      passo = setTimeout(confere, falta % 1000 + 3);
    } else {
      escrever(`Feliz ${novo}!`, true);
      meia = Date.now() - foi;
      preparar();
      if (!quadro && fogos) { tingir(); quadro = requestAnimationFrame(desenhar); }
      passo = setTimeout(confere, DURA - foi);
    }
  }
  function abrir(t) { if (st === 'festa' && TAM.festa === t) return; TAM.festa = t; estado('festa'); }
  function sair() { estado(dentro ? 'mouse' : 'repouso'); }
  v.onclick = () => { fechada = new Date(+agora() + 60000).getFullYear(); sair(); };

  // o que estava escrito desmancha enquanto o novo entra em foco
  function escrever(t, feliz) {
    const velho = dois[vez], b = dois[1 - vez];
    if (velho.textContent === t) return;
    vez = 1 - vez;
    b.textContent = t; b.classList.toggle('feliz', !!feliz);
    v.classList.toggle('virou', !!feliz);
    const o = { duration: calmo.matches ? 1 : feliz ? 760 : 460, easing: 'cubic-bezier(.23,1,.32,1)', fill: 'forwards' };
    velho.animate([{}, { opacity: 0, transform: 'scale(1.35)', filter: 'blur(12px)' }], { ...o, duration: Math.min(260, o.duration) });
    b.animate([{ opacity: 0, transform: `scale(${feliz ? .8 : .55})`, filter: 'blur(12px)' }, { opacity: 1, transform: 'none', filter: 'none' }], o);
    if (!feliz && !calmo.matches) clarao.animate([{ opacity: 0, transform: 'scale(.4)' }, { opacity: .7, offset: .22 }, { opacity: 0, transform: 'scale(1.15)' }], { duration: 950, easing: 'cubic-bezier(.23,1,.32,1)' });
  }

  /* ---------- fogos ---------- */
  // cada faisca tem o caminho calculado pela idade (freio do ar e gravidade), entao entrar no meio da festa da no mesmo ponto
  const N = 63, SOBE = 640, M = 4, D = new Float32Array(M + 1), Q = new Float32Array(M + 1), X = new Float32Array(M + 1), Y = new Float32Array(M + 1), E = new Float32Array(M + 1), F = new Float32Array(M + 1); // M: pedacos do rastro
  const LUZES = [[60, .75, .32], [180, .16, .7]], FITAS = [[1, 1.7, .4], [.42, 2.3, .9]]; // clarao e a luz dele na ilha: raio, forca, duracao; fitas: quanto do rastro, largura, forca
  let fogos = null, tons, brilhos, g;
  function preparar() {
    if (fogos || calmo.matches) return;
    const px = devicePixelRatio, solto = (a, b) => a + Math.random() * (b - a);
    cv.width = L * px; cv.height = A * px;
    g = cv.getContext('2d'); g.scale(px, px); g.globalCompositeOperation = 'lighter';
    // a festa inteira nasce aqui: durante ela nada e criado. t e a hora em que estoura
    fogos = [];
    const fogo = (t, x, y, tom, forca = 1, chora = false) => { // chora: cai em fios compridos, como salgueiro
      const v = new Float32Array(N * 2), gira = solto(0, 6);
      for (let i = 0; i < N; i++) {
        const a = gira + i * 2.39996, r = (chora ? 178 : 226) * forca * (i % 3 ? solto(.84, 1.04) : solto(.4, .62));
        v[i * 2] = Math.cos(a) * r; v[i * 2 + 1] = Math.sin(a) * r;
      }
      fogos.push({ t, x, y, v, tom, fase: solto(0, 6), de: x + solto(-40, 40), k: chora ? 1.7 : 2.4, peso: chora ? 58 : 40, vida: chora ? 2.6 : solto(1.5, 1.9), cauda: chora ? .55 : .3 });
    };
    fogo(0, 310, 88, 0, 1.25, true); fogo(330, 128, 104, 1); fogo(470, 492, 98, 2);
    let lado = 1, n = 0;
    for (let t = 1450; t < 15300; t += solto(400, 760)) { lado = -lado; n++; fogo(t, 310 + lado * solto(50, 250), solto(66, 142), n % 3, solto(.75, 1.1), n % 5 === 0); }
    for (let i = 0; i < 6; i++) fogo(16000 + i * 110, 70 + i * 96, i % 2 ? 72 : 112, 1 + i % 2, .95);
    fogo(17000, 310, 92, 0, 1.35, true);
  }
  // dourado, branco e a cor da capa. A parte do resto: a musica pode trocar entre o ensaio e a meia-noite
  function tingir() {
    const capa = raiz.getPropertyValue('--accent').trim();
    tons = ['#ffd27d', '#fff3dc', capa && capa !== '#fff' ? capa : '#ffb869'];
    brilhos = tons.map(c => {
      const o = new OffscreenCanvas(128, 128), b = o.getContext('2d'), r = b.createRadialGradient(64, 64, 0, 64, 64, 64);
      for (let i = 0; i <= 8; i++) r.addColorStop(i / 8, `rgb(from ${c} r g b/${((1 - i / 8) ** 2.4).toFixed(3)})`);
      b.fillStyle = r; b.fillRect(0, 0, 128, 128);
      return o;
    });
  }
  // nos dois ultimos minutos, transparente: a primeira vez que a placa de video desenha cada coisa custa uns quadros, e nao pode ser na hora
  async function ensaiar() {
    if (fogos || calmo.matches || st === 'festa' || janela === 'telacheia') return;
    preparar(); tingir();
    v.classList.add('ensaio');
    for (let i = 0; i < 36 && st !== 'festa'; i++) {
      if (i % 6 === 0) escrever(['10', '98', '76', '54', '32', `Feliz ${agora().getFullYear() + 1}!`][i / 6], i === 30); // todos os algarismos: cada letra nova tambem custa
      pintar(i * 480);
      await new Promise(ok => setTimeout(ok, 80));
    }
    if (st !== 'festa') { // apaga antes de tirar a classe: ela e que deixa transparente
      g.clearRect(0, 0, L, A);
      dois.forEach(b => { b.getAnimations().forEach(a => a.cancel()); b.textContent = ''; });
      v.classList.remove('virou');
    }
    v.classList.remove('ensaio');
  }
  function desenhar() {
    const t = Date.now() - meia;
    pintar(t);
    quadro = t < DURA && st === 'festa' ? requestAnimationFrame(desenhar) : 0;
  }
  function pintar(t) {
    g.clearRect(0, 0, L, A);
    for (const f of fogos) {
      const a = (t - f.t) / 1000;
      if (a >= 0 && a < f.vida) estouro(f, a); else if (a < 0 && a > -SOBE / 1000) subida(f, 1 + a * 1000 / SOBE);
    }
  }
  const luzinha = (f, x, y, r, luz) => { g.globalAlpha = luz; g.drawImage(brilhos[f.tom], x - r, y - r, r * 2, r * 2); };
  function subida(f, p) {
    for (let q = 0; q <= M; q++) { const a = Math.max(0, p - q * .035); X[q] = f.de + (f.x - f.de) * a; Y[q] = A + 6 + (f.y - A - 6) * (1 - (1 - a) ** 2); }
    const luz = 1 - p ** 6;
    g.fillStyle = tons[f.tom]; g.globalAlpha = .7 * luz; g.beginPath(); fita(2.2); g.fill();
    luzinha(f, X[0], Y[0], 10, .8 * luz);
  }
  function estouro(f, a) {
    const luz = 1 - a / f.vida, { v, k } = f;
    for (const [r, forte, some] of LUZES) if (a < some) luzinha(f, f.x, f.y, r + a * 130, forte * (1 - a / some) ** 2);
    // em tres turmas, cada uma cintilando no seu tempo quando comeca a apagar; o rastro sao duas fitas, a curta por cima da comprida
    for (let j = 0; j < 3; j++) {
      const forte = luz ** .75 * (luz > .5 ? 1 : .62 + .38 * Math.sin(a * 26 + j * 2.1 + f.fase));
      for (const [parte, larga, l] of FITAS) {
        for (let q = 0; q <= M; q++) { const b = Math.max(0, a - f.cauda * parte * q / M); D[q] = (1 - Math.exp(-k * b)) / k; Q[q] = f.y + f.peso * b * b / 2; }
        g.fillStyle = tons[f.tom]; g.globalAlpha = l * forte; g.beginPath();
        for (let i = j * 2; i < N * 2; i += 6) { for (let q = 0; q <= M; q++) { X[q] = f.x + v[i] * D[q]; Y[q] = Q[q] + v[i + 1] * D[q]; } fita(larga); }
        g.fill();
        if (parte < 1 && a < .5) { g.fillStyle = '#fff'; g.globalAlpha = 1 - a * 2; g.fill(); } // nasce branca de tao quente
      }
      for (let i = j * 2; i < N * 2; i += 6) luzinha(f, f.x + v[i] * D[0], Q[0] + v[i + 1] * D[0], 7, .6 * forte);
    }
  }
  // do ponto 0 (a ponta) ao M, afinando ate sumir
  function fita(larga) {
    for (let q = 0; q < M; q++) {
      const x = X[q] - X[q + 1], y = Y[q] - Y[q + 1], c = Math.hypot(x, y) || 1, w = larga / 2 * (1 - q / M);
      E[q] = x / c * w; F[q] = y / c * w;
    }
    g.moveTo(X[0] + E[0], Y[0] + F[0]);
    for (let q = 0; q < M; q++) g.lineTo(X[q] - F[q], Y[q] + E[q]);
    g.lineTo(X[M], Y[M]);
    for (let q = M - 1; q >= 0; q--) g.lineTo(X[q] + F[q], Y[q] - E[q]);
  }

  // saiu da festa, por qualquer motivo: para tudo; o desenho fica parado enquanto a ilha recolhe
  ganchos.estado.push(() => {
    if (st === 'festa' || !quadro && !acabou()) return;
    cancelAnimationFrame(quadro); quadro = 0;
    setTimeout(() => { if (st !== 'festa' && acabou()) { cv.width = cv.height = 0; fogos = null; } }, 400);
  });
  ganchos.minuto.push(confere);
  ilha.aoWindows(m => { if (m.tipo === 'janela') confere(); });
  ilha.escolhas().then(e => { desvio = e.agora && new Date(e.agora) - Date.now() || 0; confere(); });
})();
