type Cell = string | number;

export function toCsv(rows: Cell[][]) {
  return rows.map((r) => r.map((cell) => {
    if (typeof cell === 'number') return String(cell);
    // A leading = + - @ would run as a formula in Excel or Sheets.
    const safe = /^[=+\-@\t\r]/.test(cell) ? "'" + cell : cell;
    return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  }).join(',')).join('\r\n');
}

export function downloadCsv(filename: string, rows: Cell[][]) {
  // The byte order mark makes Excel read the file as UTF-8.
  const url = URL.createObjectURL(new Blob(['﻿' + toCsv(rows)], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
