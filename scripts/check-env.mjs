import fs from "node:fs";

if (fs.existsSync(".env")) {
  for (const line of fs.readFileSync(".env", "utf8").split(/\r?\n/)) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, "");
  }
}

const required = ["DATABASE_URL", "NEXTAUTH_SECRET"];
const missing = required.filter((k) => !process.env[k] || String(process.env[k]).includes("replace-with"));
if (process.env.NODE_ENV === "production") {
  for (const k of ["NEXTAUTH_URL", "BASE_DOMAIN", "CRON_SECRET", "KEY_ENCRYPTION_KEY"]) {
    if (!process.env[k]) missing.push(k);
  }
  if (process.env.ALLOW_MOCK_CHECKOUT === "1") {
    console.error("ALLOW_MOCK_CHECKOUT must stay off in production.");
    process.exit(1);
  }
  if (process.env.OTP_DEMO === "1") {
    console.error("OTP_DEMO must stay off in production.");
    process.exit(1);
  }
}
if (missing.length) {
  console.error("Missing required configuration:", missing.join(", "));
  process.exit(1);
}
if (!/^postgres(ql)?:\/\//.test(process.env.DATABASE_URL)) {
  console.error("DATABASE_URL must be a PostgreSQL URL.");
  process.exit(1);
}
console.log("environment ok");
