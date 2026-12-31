// Aba "Tempo": conta para tras. Fica guardado (localStorage), entao fechar e reabrir a ilha continua de onde estava.
(() => {
  const MIN = 60000, GUARDA = 'ilha-tempo', pg = $('.crono'), vai = pg.querySelector('.vai');
  let minutos = 25, conta = null, acabou = 0, relogioT, some; // conta: { total, fim } andando ou { total, resta } pausada; acabou: quanto era, ate a pessoa ver o aviso
  const falta = () => !conta ? minutos * MIN : conta.fim ? Math.max(0, conta.fim - Date.now()) : conta.resta;
  const parte = () => conta ? falta() / conta.total : Math.min(1, minutos / 60); // parada, o anel e o mostrador: a volta inteira e uma hora
  const dura = ms => Math.round(ms / MIN) + ' min', noAlto = () => !isl.matches('.escondida,.sumida,.aquecendo');
  const aberta = () => st === 'aberta' && pagina === 'tempo';

  // anel: cada metade e meia argola girando atras de uma janelinha, entao so ha transform
  const anel = e => {
    const [d, q] = e.querySelectorAll('i'), ponta = e.querySelector('u+u');
    return p => {
      const g = p * 360;
      // 1 grau de sobra em cada metade: na borda exata da janelinha apareceria um fio
      d.style.transform = `rotate(${45 + Math.min(1, g - 180)}deg)`;
      q.style.transform = `rotate(${Math.max(179, g) - 135}deg)`;
      ponta.style.transform = `rotate(${g}deg)`;
      e.classList.toggle('vazio', g < .2);
    };
  };
  const grande = suave(anel(pg.querySelector('.anel')), 110, .0003), pequeno = anel($('.falta .anel'));

  const troca = (s, t) => { const e = pg.querySelector(s); if (e.textContent !== t) { e.textContent = t; mexe('.crono ' + s, { opacity: 0, transform: 'translateX(10px)' }, 280); } };
  function guardar() { localStorage.setItem(GUARDA, JSON.stringify({ minutos, conta })); }
  function mudou() { guardar(); pintar(); tique(); }
  function pintar() {
    const andando = !!conta?.fim, faz = !conta ? 'Começar' : andando ? 'Pausar' : 'Continuar';
    isl.classList.toggle('contando', andando);
    pg.classList.toggle('conta', !!conta);
    vai.classList.toggle('sim', !andando);
    if (vai.textContent !== faz) { vai.firstChild.textContent = faz; mexe('.vai b', { opacity: 0, filter: 'blur(5px)' }, 260); }
    const fim = andando && new Date(conta.fim);
    troca('.tt b', !conta ? 'Escolha o tempo' : andando ? `Acaba ${fim.getHours() === 1 ? 'à' : 'às'} ${fim.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}` : 'Pausado');
    troca('.tt span', conta ? dura(conta.total) + ' no total' : 'A roda do mouse também ajusta');
    pg.querySelectorAll('[data-min]').forEach(b => b.setAttribute('aria-pressed', +b.dataset.min === minutos));
  }
  // so ha relogio batendo com o numero a vista: um passo por segundo. Escondido, fica so o alarme do fim
  function tique() {
    clearTimeout(relogioT);
    const r = falta(), ve = aberta(), canto = st === 'repouso' && noAlto();
    if (conta?.fim && !r) return acabar();
    if (ve) {
      texto('.crono .clock', mmss(Math.ceil(r / 1000)));
      pg.classList.toggle('longo', r > 5999e3); // "100:00" encostaria no anel
      if (conta?.fim) grande.segue(parte); else grande.vai(parte());
    } else grande.para();
    if (!conta?.fim) return;
    if (canto) { texto('.falta b', mmss(Math.ceil(r / 1000))); pequeno(parte()); }
    relogioT = setTimeout(tique, ve || canto ? r % 1000 + 5 : r);
  }

  function comecar(total) { conta = { total, fim: Date.now() + total }; mudou(); }
  vai.onclick = () => {
    if (!conta) return comecar(minutos * MIN);
    const r = falta();
    conta = conta.fim ? { total: conta.total, resta: r } : { total: conta.total, fim: Date.now() + r };
    mudou();
  };
  const [mais, cancelar] = pg.querySelectorAll('.correndo button');
  mais.onclick = () => { if (!conta) return; conta.total += 5 * MIN; if (conta.fim) conta.fim += 5 * MIN; else conta.resta += 5 * MIN; mudou(); };
  cancelar.onclick = () => { conta = null; mudou(); };
  pg.querySelectorAll('[data-min]').forEach(b => b.onclick = () => { minutos = +b.dataset.min; mudou(); });
  const resto = { n: 0 };
  pg.addEventListener('wheel', e => {
    if (conta) return; // contando, a roda volta a ser o volume
    e.stopPropagation();
    for (let n = dentes(e, resto); n; n -= Math.sign(n)) minutos += Math.sign(n) * (minutos + Math.min(0, Math.sign(n)) < 60 ? 1 : 5); // acima de uma hora, de 5 em 5
    minutos = Math.min(180, Math.max(1, minutos));
    mudou();
  }, { passive: true });

  /* ---------- acabou ---------- */
  const aviso = $('.v.fim'), [outra, ok] = aviso.querySelectorAll('button');
  function acabar() {
    acabou = conta.total; conta = null;
    if (!silencio) som.play().catch(() => {});
    mudou(); avisar();
  }
  // o aviso espera a pessoa sair da tela cheia, da festa ou do que estava fazendo na ilha
  function avisar() {
    if (!acabou || st === 'fim' || st === 'festa' || digitando || janela === 'telacheia' || isl.classList.contains('aquecendo') || st === 'aberta' && pagina !== 'tempo') return;
    aviso.querySelector('.tt span').textContent = dura(acabou);
    estado('fim');
    if (!calmo.matches) aviso.querySelector('.clarao').animate([{ opacity: 0, transform: 'scale(.5)' }, { opacity: 1, offset: .3 }, { opacity: 0, transform: 'scale(1.5)' }], { duration: 1900, easing: 'cubic-bezier(.23,1,.32,1)' });
    some = setTimeout(visto, 60000);
  }
  function visto() { acabou = 0; if (st === 'fim') estado(dentro ? 'mouse' : 'repouso'); }
  ok.onclick = visto;
  outra.onclick = () => { comecar(5 * MIN); visto(); };
  // tres notas baixinhas, montadas ao abrir como um arquivo de som: um AudioContext, ou a conta feita na hora, travaria a tela bem quando a ilha cresce
  const som = new Audio((() => {
    const taxa = 22050, n = taxa * 1.7 | 0, b = new DataView(new ArrayBuffer(44 + n * 2));
    ['RIFF', 36 + n * 2, 'WAVE', 'fmt ', 16, 0x10001, taxa, taxa * 2, 0x100002, 'data', n * 2].forEach((x, i) => typeof x === 'string' ? [...x].forEach((c, k) => b.setUint8(i * 4 + k, c.charCodeAt())) : b.setUint32(i * 4, x, true));
    for (let i = 0; i < n; i++) {
      let s = 0;
      [659.3, 880, 1108.7].forEach((nota, k) => { const q = i / taxa - .05 - k * .17; if (q > 0) s += Math.sin(6.2832 * nota * q) * Math.min(1, q / .012) * Math.exp(-4.6 * q); });
      b.setInt16(44 + i * 2, s * 2300, true);
    }
    return URL.createObjectURL(new Blob([b], { type: 'audio/wav' }));
  })());

  ganchos.estado.push(() => { if (st !== 'fim') clearTimeout(some); tique(); avisar(); });
  ilha.aoWindows(m => { if (m.tipo === 'janela') { tique(); avisar(); } });

  try {
    const g = JSON.parse(localStorage.getItem(GUARDA));
    if (g?.minutos) minutos = g.minutos;
    if (g?.conta?.fim < Date.now()) { if (Date.now() - g.conta.fim < 5 * MIN) acabou = g.conta.total; guardar(); } // acabou com a ilha fechada: so avisa se foi agora ha pouco
    else conta = g?.conta || null;
  } catch {}
  pintar();
})();
