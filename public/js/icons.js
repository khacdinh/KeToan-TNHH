// Stroke icons (24x24 viewBox). Paths are from the design handoff or simple geometric equivalents.
const P = {
  home: 'M3 11l9-8 9 8 M5 10v10h14V10',
  cash: 'M3 7h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z M3 7l2-3h12 M16 13h3',
  buy: 'M3 4h2l2.4 10.5a1 1 0 0 0 1 .8h8.2a1 1 0 0 0 1-.8L19 8H6 M9 20h.01 M17 20h.01',
  sell: 'M6 3h12v18l-3-2-3 2-3-2-3 2z M9 8h6 M9 12h6',
  stock: 'M3 8l9-5 9 5v8l-9 5-9-5z M3 8l9 5 9-5 M12 13v8',
  asset: 'M4 21V8l8-5 8 5v13 M9 21v-6h6v6',
  cost: 'M6 3h12v18H6z M9 7h6 M9 12h.01 M12 12h.01 M15 12h.01 M9 16h.01 M12 16h.01 M15 16h.01',
  gl: 'M12 3l9 5-9 5-9-5z M3 12.5l9 5 9-5 M3 17l9 5 9-5',
  rep: 'M4 20V10 M10 20V4 M16 20v-7 M22 20H2',
  open: 'M12 7v5l3 2 M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z',
  cat: 'M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z M5 17a3 3 0 0 1 3-3h11',
  sys: 'M4 7h10 M18 7h2 M4 17h2 M10 17h10 M14 5v4 M6 15v4',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14z M21 21l-4.5-4.5',
  chev: 'M9 6l6 6-6 6', down: 'M6 9l6 6 6-6',
  x: 'M6 6l12 12 M18 6L6 18',
  trash: 'M4 7h16 M9 7V4h6v3 M6 7l1 13h10l1-13 M10 11v6 M14 11v6',
  bell: 'M6 17V11a6 6 0 0 1 12 0v6l2 2H4z M10 21h4',
  doc: 'M6 3h9l4 4v14H6z M14 3v5h5 M9 13h6 M9 17h6',
  copy: 'M9 9h11v11H9z M5 15H4V4h11v1',
  edit: 'M12 20h9M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z',
  clock: 'M12 7v5l3 2 M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z',
  warn: 'M12 3l10 18H2z M12 10v5 M12 18h.01',
  check: 'M5 12l5 5 10-10',
  print: 'M7 9V3h10v6 M6 17H4v-6h16v6h-2 M7 14h10v7H7z',
  download: 'M12 4v12 M7 11l5 5 5-5 M5 20h14',
  upload: 'M12 16V4 M7 9l5-5 5 5 M5 20h14',
  save: 'M5 4h12l3 3v13H5z M8 4v5h8V4 M8 20v-6h8v6',
  plus: 'M12 5v14 M5 12h14',
  swap: 'M7 4L3 8l4 4 M3 8h14 M17 20l4-4-4-4 M21 16H7',
  bolt: 'M13 3L4 14h7l-1 7 9-11h-7z',
  table: 'M4 5h16v14H4z M4 10h16 M10 5v14',
  lock: 'M6 11h12v9H6z M8 11V8a4 4 0 0 1 8 0v3',
  dollar: 'M12 3v18 M16 7.5a4 3 0 0 0-4-2.5 3.5 3 0 0 0 0 6 3.5 3 0 0 1 0 6 4 3 0 0 1-4-2.5',
  menu: 'M4 6h16 M4 12h16 M4 18h16',
  moon: 'M20 14A8 8 0 1 1 10 4a6.5 6.5 0 0 0 10 10z',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M4 21a8 8 0 0 1 16 0',
};
const NS = 'http://www.w3.org/2000/svg';
export function icon(name, size = 18, stroke = 1.8) {
  const svg = document.createElementNS(NS, 'svg');
  for (const [k, v] of Object.entries({ width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': stroke, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' })) svg.setAttribute(k, v);
  const path = document.createElementNS(NS, 'path');
  path.setAttribute('d', P[name] || P.doc);
  svg.append(path);
  return svg;
}
