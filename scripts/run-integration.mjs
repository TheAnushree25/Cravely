import { spawn } from "node:child_process";

const url = process.env.TEST_DATABASE_URL || "postgresql://postgres:postgres@127.0.0.1:54340/atlas_test";
const child = spawn(process.platform === "win32" ? "npx.cmd" : "npx", ["vitest", "run", "tests/integration"], {
  stdio: "inherit",
  env: { ...process.env, DATABASE_URL: url, TEST_DATABASE_URL: url },
  shell: process.platform === "win32",
});
child.on("exit", (code) => process.exit(code ?? 1));
