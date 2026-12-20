// Several columns hold JSON as text. A damaged value must never break a page.
export function parseJson(text, fallback) {
  if (text && typeof text === "object") return text;
  try {
    const v = JSON.parse(text || "null");
    return v ?? fallback;
  } catch {
    return fallback;
  }
}

export const parseList = (text) => {
  const v = parseJson(text, []);
  return Array.isArray(v) ? v : [];
};

export const parseMap = (text) => {
  const v = parseJson(text, {});
  return v && typeof v === "object" && !Array.isArray(v) ? v : {};
};
