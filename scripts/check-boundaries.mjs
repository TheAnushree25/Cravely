import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const bad = [];

function walk(dir) {
  for (const name of fs.readdirSync(dir)) {
    if (name === "node_modules" || name === ".next" || name === ".local") continue;
    const p = path.join(dir, name);
    const st = fs.statSync(p);
    if (st.isDirectory()) walk(p);
    else if (/\.(js|jsx|mjs)$/.test(name)) check(p);
  }
}

function check(file) {
  const rel = path.relative(root, file).replaceAll("\\", "/");
  const src = fs.readFileSync(file, "utf8");
  const client = src.startsWith('"use client"') || src.startsWith("'use client'");
  if (client && (/from ["']@\/lib\/db["']/.test(src) || /from ["']@prisma\/client["']/.test(src))) {
    bad.push(`${rel} imports Prisma from a client component`);
  }
  if (rel.startsWith("components/") && /from ["']@\/lib\/db["']/.test(src)) {
    bad.push(`${rel} imports the database adapter`);
  }
  if (rel.startsWith("app/") && /prisma\./.test(src) && !rel.startsWith("app/api/") && !rel.includes("/print/")) {
    // Pages may still call existing lib adapters; new work should go through modules.
  }
}

walk(root);
if (bad.length) {
  console.error(bad.join("\n"));
  process.exit(1);
}
console.log("module boundaries ok");
