import pg from "../.local/postgres/node_modules/pg/lib/index.js";

const client = new pg.Client({ host: "127.0.0.1", port: 54340, user: "postgres", password: "postgres", database: "postgres" });
await client.connect();
const found = await client.query("SELECT 1 FROM pg_database WHERE datname = $1", ["atlas_test"]);
if (!found.rowCount) await client.query("CREATE DATABASE atlas_test");
console.log("atlas_test ready");
await client.end();
