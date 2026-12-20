// Table names, for the server and the screen alike.
export const MOST_TABLES = 40; // in one go
export const MOST_SEATS = 30;

export const normalizeLabel = (label) => String(label ?? "").trim().replace(/\s+/g, " ").slice(0, 30);

// "t 7" and "T 7" are the same table for anybody who reads them aloud.
export const sameLabel = (a, b) => normalizeLabel(a).toLowerCase() === normalizeLabel(b).toLowerCase();

// The next free names: T1, T2 and so on, leaving out those in use.
export function nextLabels(taken, count) {
  const used = new Set(taken.map((t) => normalizeLabel(t).toLowerCase()));
  const labels = [];
  for (let n = 1; labels.length < count; n++) if (!used.has(`t${n}`)) labels.push(`T${n}`);
  return labels;
}

// T2 comes before T10.
export const byLabel = (a, b) => a.sort - b.sort || a.label.localeCompare(b.label, "en", { numeric: true });
