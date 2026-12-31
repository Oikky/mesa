// Volume na ilha: mudou por fora (tecla, outro programa) ou pela roda do mouse em cima dela, aparece uma barra que some sozinha.
// Em repouso a ilha toma a forma da barra (estado "nivel"); com o mouse em cima ela nao muda de tamanho: a barra entra no lugar do que ha no alto.
// O brilho do notebook aparece do mesmo jeito.
const dentes = (e, resto) => { // roda do mouse em passos, para cima positivo; no touchpad junta os pedacinhos em resto.n
  const d = e.wheelDeltaY / 120; // 120 e um dente, seja qual for o "linhas por vez" do mouse no Windows
  if (Math.abs(d) >= .5) { resto.n = 0; return Math.sign(d) * Math.max(1, Math.round(Math.abs(d))); }
  resto.n += d;
  const n = Math.trunc(resto.n);
  resto.n -= n;
  return n;
};
(() => {
  const DURA = 1400, v = $('.v.nivel'), fio = v.querySelector('.barra i'), num = v.querySelector('b'), resto = { n: 0 };
  let lido = null, sol = null, alvo = null, minha = 0, some, px = 0, py = 0; // alvo e minha: o que a roda pediu e ate quando a leitura e so o eco disso
  const barra = suave(x => {
    fio.style.transform = `translateX(${x - 100}%)`;
    const n = String(Math.round(x));
    if (num.textContent !== n) num.textContent = n;
  }, 55, .2);
  const aVista = () => st === 'nivel' || isl.classList.contains('regula');

  function mostrar(de, para, jeito) { // jeito: '', 'calado' ou 'sol'
    v.classList.toggle('calado', jeito === 'calado' || !jeito && !para);
    v.classList.toggle('sol', jeito === 'sol');
    v.setAttribute('aria-label', jeito === 'sol' ? 'Brilho' : 'Volume');
    if (!aVista()) {
      barra.pula(de);
      const [w, h] = st === 'repouso' ? TAM.nivel : st === 'aberta' ? [300, 54] : mus.nada ? TAM_SEM.mouse : TAM.mouse;
      v.style.width = w + 'px'; v.style.height = h + 'px';
      if (st === 'repouso') estado('nivel'); else isl.classList.add('regula');
    }
    barra.vai(para);
    clearTimeout(some);
    some = setTimeout(sumir, DURA);
  }
  function sumir() {
    clearTimeout(some);
    isl.classList.remove('regula');
    if (st === 'nivel') estado(dentro ? 'mouse' : 'repouso');
  }
  ganchos.estado.push(() => isl.classList.remove('regula'));
  v.onclick = () => estado('aberta');

  ilha.aoWindows(m => {
    if (m.tipo !== 'volume' && m.tipo !== 'painel') return;
    const pode = (st === 'repouso' || aVista()) && !isl.matches('.aquecendo,.sumida');
    if (m.tipo === 'painel') {
      const a = sol;
      sol = m.nivel;
      if (a !== null && Math.abs(sol - a) > 3 && pode) mostrar(a, sol, 'sol'); // de pouquinho em pouquinho e o sensor de luz do notebook, nao a tecla
      return;
    }
    const a = lido;
    lido = m;
    // a primeira leitura e a troca de saida nao sao "mudou o volume"; nem o eco da roda e do controle da propria ilha
    if (!a || m.nivel === null || a.nivel === null || m.saida !== a.saida || m.nivel === a.nivel && m.mudo === a.mudo) return;
    if (Date.now() < Math.max(m.nivel === alvo ? minha + 3000 : minha, mexeu.volume || 0)) return;
    alvo = null;
    if (pode) mostrar(a.nivel, m.nivel, m.mudo ? 'calado' : '');
  });

  isl.addEventListener('wheel', e => {
    if (!lido || lido.nivel === null || !['repouso', 'nivel', 'mouse', 'aberta'].includes(st) || e.target.closest('.lista')) return;
    const n = dentes(e, resto), de = alvo !== null && Date.now() < minha ? alvo : lido.nivel;
    if (!n) return;
    px = e.clientX; py = e.clientY;
    const calado = lido.mudo && n < 0; // abaixar no mudo nao religa o som
    const vai = calado ? de : Math.min(100, Math.max(0, de + n * 2));
    if (!calado && (vai !== de || lido.mudo)) { alvo = vai; minha = Date.now() + 500; lido = { ...lido, mudo: false }; ilha.comando('volume ' + vai); }
    if (st !== 'aberta' || pagina !== 'controles') mostrar(de, vai, calado ? 'calado' : ''); // nos controles a barra de la ja mostra
  }, { passive: true });
  // foi buscar uma aba: ela volta na hora
  $('.cab').addEventListener('pointermove', e => { if (isl.classList.contains('regula') && Math.hypot(e.clientX - px, e.clientY - py) > 8) sumir(); });
})();
