// Prévia de estilos das telas do lado (?estilo=a|b|c). Sai quando o dono escolher.
const box = (list) => list.map(([id, x, y, w, h]) => ({ id, x, y, w, h }));
export const LAYOUTS = {
  c: {  // o mesmo desenho da tela do meio: um cartão grande em cima, uma fileira embaixo
    direita: box([["mixer", 2, 1, 16, 8], ["fila", 18, 1, 9, 4], ["call", 18, 5, 9, 4], ["vinil", 2, 9, 6, 6],
      ["saidas", 8, 9, 13, 3], ["eq", 8, 12, 13, 3], ["pads", 21, 9, 6, 6]]),
    note: box([["pc", 1, 0, 9, 4], ["rede", 10, 0, 6, 4], ["clima", 1, 4, 4, 4], ["tarefas", 5, 4, 7, 4], ["energia", 12, 4, 4, 4]]),
  },
};
