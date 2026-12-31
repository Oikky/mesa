// Microfone e camera em uso, como no iPhone: um pontinho ao lado da data (verde = camera, laranja = microfone) e, com a ilha aberta, o nome do programa.
ilha.aoWindows(m => {
  if (m.tipo !== 'uso') return;
  const nomes = [...new Set([...m.camera, ...m.microfone])];
  isl.classList.toggle('usando', nomes.length > 0);
  $('.lado').title = [m.camera.length && 'Câmera: ' + m.camera.join(', '), m.microfone.length && 'Microfone: ' + m.microfone.join(', ')].filter(Boolean).join('\n');
  if (!nomes.length) return; // apaga com o nome e a cor ainda no lugar
  isl.classList.toggle('camera', m.camera.length > 0);
  $('.lado small').textContent = nomes.join(', ');
});
