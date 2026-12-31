// Graus ao lado da data, quando a Mesa responde (clima-mesa.js).
ilha.aoWindows(m => {
  if (m.tipo !== 'clima') return;
  const tem = m.graus !== null;
  texto('.clima', tem ? ` · ${m.graus}°` : '');
  isl.classList.toggle('comclima', tem);
  TAM_SEM.mouse[0] = tem ? 340 : 300; HORA_SEM.mouse[0] = TAM_SEM.mouse[0] / 2 - 18; // a data por extenso com os graus pede mais lugar
  tamanho();
});
