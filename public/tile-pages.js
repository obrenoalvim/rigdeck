const SHAPES = { '1x1': [1, 1], '2x1': [2, 1], '2x2': [2, 2] };

export function slotCost(size, stacked) {
  if (size === '2x2') return stacked ? 4 : 2;
  if (size === '2x1') return 2;
  return 1;
}

export function packPages(sizes, cols, rows) {
  const pages = [];
  const grids = [];
  const fits = (cells, r, c, w, h) => {
    if (r + h > rows || c + w > cols) return false;
    for (let i = r; i < r + h; i++) for (let j = c; j < c + w; j++) if (cells[i][j]) return false;
    return true;
  };
  const place = (p, index, w, h) => {
    const cells = grids[p];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (!fits(cells, r, c, w, h)) continue;
        for (let i = r; i < r + h; i++) for (let j = c; j < c + w; j++) cells[i][j] = true;
        pages[p].push({ index, w, h, r, c });
        return true;
      }
    }
    return false;
  };
  sizes.forEach((size, index) => {
    const [sw, sh] = SHAPES[size] ?? SHAPES['1x1'];
    const w = Math.min(sw, cols);
    const h = Math.min(sh, rows);
    for (let p = 0; p < pages.length; p++) if (place(p, index, w, h)) return;
    grids.push(Array.from({ length: rows }, () => Array(cols).fill(false)));
    pages.push([]);
    place(pages.length - 1, index, w, h);
  });
  return pages;
}

export function usedExtent(placed) {
  let cols = 0;
  let rows = 0;
  for (const { w, h, r, c } of placed) {
    cols = Math.max(cols, c + w);
    rows = Math.max(rows, r + h);
  }
  return { cols, rows };
}
