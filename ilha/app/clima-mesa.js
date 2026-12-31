// O clima vem da Mesa, neste PC mesmo: pergunta ao abrir, insistindo ate ela responder, e depois a cada 10 minutos.
module.exports = async mandar => {
  for (;;) {
    let espera = 5000; // no login a ilha abre antes do servidor da Mesa
    try {
      const r = await fetch('http://127.0.0.1:8070/ilha/estado', { signal: AbortSignal.timeout(4000) });
      const c = r.ok ? (await r.json()).clima : null;
      mandar({ tipo: 'clima', graus: Number.isFinite(c?.graus) ? Math.round(c.graus) : null });
      espera = !r.ok || c ? 600000 : 60000; // respondeu sem clima: ela ainda esta buscando
    } catch {}
    await new Promise(ok => setTimeout(ok, espera));
  }
};
