// What the last "order again" couldn't add, kept for this tab until the guest has seen it.
const KEY = "cravely.missed";

export function keepMissed(missed) {
  try { sessionStorage.setItem(KEY, JSON.stringify(missed)); } catch { /* private window */ }
}

export function readMissed({ clear } = {}) {
  try {
    if (clear) sessionStorage.removeItem(KEY);
    return JSON.parse(sessionStorage.getItem(KEY) || "[]");
  } catch { return []; }
}
