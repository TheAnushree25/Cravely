// Reads a menu out of a spreadsheet. No database in here: the import page shows the columns of
// a file at once, and the server reads the same file by the same rules.
import { wholeNumber } from "@/modules/shared/errors";
import { cleanAddress, line, MAX, NUTRITION, sameName } from "./rules";

export const FILE = { letters: 500_000, rows: 500 };

export const COLUMNS = [
  { key: "name", label: "Name", needed: true, words: ["name", "item", "item name", "dish", "dish name", "product", "product name", "title"] },
  { key: "price", label: "Price", needed: true, words: ["price", "rate", "mrp", "amount", "cost", "selling price"] },
  { key: "category", label: "Category", words: ["category", "category name", "section", "group", "menu section", "course"] },
  { key: "desc", label: "Description", words: ["description", "desc", "details", "about"] },
  { key: "veg", label: "Veg or non-veg", words: ["veg", "vegetarian", "veg non veg", "veg or non veg", "food type"] },
  { key: "img", label: "Photo address", words: ["photo", "photo address", "image", "image url", "picture", "img"] },
  { key: "kcal", label: "Calories", words: ["kcal", "calories", "energy"] },
  { key: "caffeine", label: "Caffeine (mg)", words: ["caffeine", "caffeine mg"] },
  { key: "protein", label: "Protein (g)", words: ["protein", "protein g"] },
  { key: "sugar", label: "Sugar (g)", words: ["sugar", "sugar g"] },
];

export const SAMPLE = [
  "Name,Category,Price,Description,Veg,Photo address,Calories,Caffeine,Protein,Sugar",
  "Café Latte,Hot coffee,245,Double espresso with steamed milk,yes,,190,150,9,14",
  "Masala Chai,Tea,120,\"Assam tea, cardamom and ginger\",yes,,90,40,4,12",
  "Chicken Sandwich,Food,320,Grilled chicken on sourdough,no,,430,,24,5",
].join("\r\n");

// Cells with the row numbers a spreadsheet shows, so blank rows count as well. Commas,
// semicolons (Excel in some countries) and tabs (pasted cells) all work.
function readGrid(source) {
  const src = source.replace(/^\uFEFF/, "");
  const first = src.split(/[\r\n]+/).find((l) => l.trim()) || "";
  const comma = [",", ";", "\t"].sort((a, b) => first.split(b).length - first.split(a).length)[0];
  const grid = [];
  let cells = [], cell = "", opened = 0, row = 1;
  const endRow = () => {
    cells.push(cell);
    if (cells.some((c) => c.trim())) grid.push({ row, cells });
    cells = []; cell = ""; row++;
  };
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (opened) {
      if (ch !== '"') cell += ch;
      else if (src[i + 1] === '"') { cell += '"'; i++; }
      else opened = 0;
    } else if (ch === '"' && !cell.trim()) { opened = row; cell = ""; }
    else if (ch === comma) { cells.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") { if (ch === "\r" && src[i + 1] === "\n") i++; endRow(); }
    else cell += ch;
  }
  if (cell || cells.length) endRow();
  return { grid, open: opened };
}

const plain = (s) => sameName(s).replace(/\(.*?\)/g, " ").replace(/[^a-z0-9]+/g, " ").trim();

// Which column holds what: first by the exact word, then by a heading that contains it.
function guess(header) {
  const heads = header.map(plain), at = {};
  const free = (i) => !Object.values(at).includes(i);
  for (const c of COLUMNS) { const i = heads.findIndex((h, n) => free(n) && c.words.includes(h)); if (i >= 0) at[c.key] = i; }
  for (const c of COLUMNS) {
    if (at[c.key] !== undefined) continue;
    const i = heads.findIndex((h, n) => free(n) && ` ${h} `.includes(` ${c.words[0]} `));
    if (i >= 0) at[c.key] = i;
  }
  return at;
}

// What is in a file before anybody decides anything: { header, at, count, grid } or { problem }.
export function openFile(source) {
  const src = String(source ?? "");
  if (src.length > FILE.letters) return { problem: "This file is too big. Split it and import one part at a time." };
  const { grid, open } = readGrid(src);
  if (open) return { problem: `A quotation mark in row ${open} never closes. Fix that row and try again.` };
  if (grid.length < 2) return { problem: "The file needs a row with column names and at least one item under it." };
  if (grid.length - 1 > FILE.rows) return { problem: `This file has ${grid.length - 1} items. Import up to ${FILE.rows} at a time.` };
  const header = grid[0].cells.map((c, i) => line(c, 60) || `Column ${i + 1}`);
  return { header, at: guess(header), count: grid.length - 1, grid };
}

// The person's own choice of columns over our guess. `null` = this is not in the file.
function chosen(mapping, file) {
  if (!mapping || typeof mapping !== "object") return file.at;
  const at = {};
  for (const { key } of COLUMNS) {
    const column = Object.hasOwn(mapping, key) ? wholeNumber(mapping[key] ?? "", { max: file.header.length - 1 }) : file.at[key];
    if (column !== null && column !== undefined) at[key] = column;
  }
  return at;
}

const PRICE = /^(?:₹|rs\.?|inr)?\s*(\d[\d,]*)(?:\.0{1,2})?\s*(?:\/-)?$/i;
const YES = ["y", "yes", "true", "1", "v", "veg", "vegetarian", "pure veg", "green"];
const NO = ["n", "no", "false", "0", "nv", "non veg", "nonveg", "non vegetarian", "egg", "red", "brown"];
const MEAT = /\b(chicken|mutton|lamb|beef|pork|bacon|ham|fish|prawns?|shrimps?|tuna|salmon|crab|meat|keema|pepperoni|salami|sausages?|turkey|eggs?|omelettes?|omelets?)\b/i;

// What a new item gets when the file doesn't say: veg, unless its own words name meat, fish or egg.
export const looksVeg = (row) => !MEAT.test(`${row.name} ${row.desc || ""}`);

export const dishKey = (category, name) => `${sameName(category)}|${sameName(name)}`;

// One row. Only what the row really has is set, so an update never empties the rest.
export function readRow(get) {
  const wrong = [], item = { name: line(get("name"), 200), category: line(get("category"), 200) || "Menu" };
  if (!item.name) wrong.push("Add a name.");
  if (item.name.length > MAX.name) wrong.push(`Shorten the name to ${MAX.name} letters.`);
  if (item.category.length > MAX.category) wrong.push(`Shorten the category to ${MAX.category} letters.`);

  const price = line(get("price"), 40);
  item.price = wholeNumber(PRICE.exec(price)?.[1].replace(/,/g, ""), { min: 1, max: MAX.price });
  if (item.price === null) wrong.push(price ? `“${price}” is not a price in whole rupees.` : "Add a price.");

  const desc = String(get("desc") ?? "").trim(), veg = plain(get("veg") ?? ""), img = line(get("img"), 1000);
  if (desc.length > MAX.desc) wrong.push(`Shorten the description to ${MAX.desc} letters.`);
  else if (desc) item.desc = desc;
  if (veg) {
    if (YES.includes(veg) || NO.includes(veg)) item.veg = YES.includes(veg);
    else wrong.push(`“${line(get("veg"), 30)}” doesn't say veg or non-veg. Write yes or no.`);
  }
  if (img) { item.img = cleanAddress(img); if (!item.img) wrong.push("The photo needs an address that starts with https://."); }
  for (const [key, label, max] of NUTRITION) {
    const typed = line(get(key), 20);
    if (!typed) continue;
    item[key] = wholeNumber(Math.round(Number(typed.replace(/\s*(kcal|mg|g)$/i, ""))), { max });
    if (item[key] === null) wrong.push(`${label} has to be a number from 0 to ${max}.`);
  }
  return { item, wrong };
}

// The whole file: good rows, and what is wrong with the others. Row 0 = the file itself.
export function readMenuRows(source, mapping) {
  const file = openFile(source);
  const none = (message) => ({ rows: [], problems: [{ row: 0, text: message }] });
  if (file.problem) return none(file.problem);
  const at = chosen(mapping, file);
  const missing = COLUMNS.filter((c) => c.needed && at[c.key] === undefined).map((c) => c.label.toLowerCase());
  if (missing.length) return none(`Choose the column with the ${missing.join(" and the ")}.`);

  const rows = [], problems = [], seen = new Map();
  for (const { row, cells } of file.grid.slice(1)) {
    const { item, wrong } = readRow((key) => (at[key] === undefined ? "" : cells[at[key]]));
    const key = dishKey(item.category, item.name);
    if (!wrong.length && seen.has(key)) wrong.push(`This is the same item as row ${seen.get(key)}.`);
    if (wrong.length) problems.push({ row, text: wrong.join(" ") });
    else { seen.set(key, row); rows.push({ row, ...item }); }
  }
  return { rows, problems };
}
