export const T = 16;
export const C = {
  trim: '#1d3a31', trimDark: '#10201b', gold: '#f0b13c', white: '#f3f4e8', whiteShade: '#cad1ba', line: '#1a211d',
  carpet: '#739f86', carpetAlt: '#6c987f', seam: '#648f77', wood: '#ad6d43', woodAlt: '#a2643c', woodSeam: '#864f2d',
  tile: '#d9dfce', tileSeam: '#b9c3b0', lounge: '#8c4a37', loungeAlt: '#844433', meeting: '#2f6169', meetingAlt: '#2b5a62',
  seat: '#d9632c', seatLight: '#f08a50', case: '#e6e4d2', caseShade: '#b9b69f', teal: '#6fe3a8',
};
export const STRIPE = ['#f0b13c', '#e2702f', '#a63c26'];

export const box = (g, x, y, w, h, fill, edge = C.line) => {
  g.fillStyle = edge;
  g.fillRect(x, y, w, h);
  g.fillStyle = fill;
  g.fillRect(x + 1, y + 1, w - 2, h - 2);
};
export const px = (g, x, y, w, h, fill) => {
  g.fillStyle = fill;
  g.fillRect(x, y, w, h);
};
