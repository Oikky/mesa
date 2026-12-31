// Valor que anda liso ate o alvo e para: o volume, a barra da musica, o anel do tempo. Um laco so, no quadro do monitor,
// ligado apenas enquanto algo se mexe. Mudar o alvo no meio continua de onde esta.
const suave = (() => {
  const vivos = new Set(), calma = matchMedia('(prefers-reduced-motion:reduce)');
  let antes = 0;
  function passo(t) {
    const dt = Math.min(50, Math.max(0, t - antes));
    antes = t;
    for (const v of vivos) if (!v(dt)) vivos.delete(v);
    if (vivos.size) requestAnimationFrame(passo);
  }
  // pinta(x) desenha; tau e o tempo (ms) para andar quase dois tercos do caminho; perto e quando ja chegou
  return (pinta, tau, perto) => {
    let x = 0, conta = () => 0, atras = false; // atras: o alvo anda sozinho (musica tocando), entao o laco segue
    const anda = dt => {
      const alvo = conta();
      x += (alvo - x) * (1 - Math.exp(-dt / tau));
      const chegou = Math.abs(alvo - x) < perto;
      if (chegou) x = alvo;
      pinta(x);
      return atras || !chegou;
    };
    const liga = () => {
      if (calma.matches) { x = conta(); return pinta(x); } // calma: vai direto, no ritmo de quem chama
      if (!vivos.size) { antes = performance.now(); requestAnimationFrame(passo); }
      vivos.add(anda);
    };
    return {
      vai(alvo) { conta = () => alvo; atras = false; if (x !== alvo) liga(); },
      segue(f) { conta = f; atras = true; liga(); },
      pula(alvo) { vivos.delete(anda); x = alvo; pinta(x); },
      para() { vivos.delete(anda); }
    };
  };
})();
