// The app's clock. Asks the running app to do whatever is due: messages waiting to go out,
// unpaid orders to release, scheduled announcements, health checks.
//
//   node scripts/run-jobs.mjs          keeps going, every 30 seconds (run it as a service)
//   node scripts/run-jobs.mjs --once   one round, for trying it out
//
// Needs CRON_SECRET, the same one as the app. APP_URL defaults to this computer, port 3000.
const url = `${(process.env.APP_URL || `http://127.0.0.1:${process.env.PORT || 3000}`).replace(/\/$/, "")}/api/cron/tick`;
const once = process.argv.includes("--once");
const secret = process.env.CRON_SECRET;
if (!secret) { console.error("Set CRON_SECRET to the same value as the app."); process.exit(1); }

let stopping = false, quiet = 0, wake = () => {};
for (const signal of ["SIGTERM", "SIGINT"]) process.on(signal, () => { stopping = true; wake(); });

async function round() {
  try {
    const res = await fetch(url, { method: "POST", headers: { "x-cron-key": secret }, signal: AbortSignal.timeout(90_000) });
    if (!res.ok) throw new Error(`the app answered ${res.status}`);
    const { ran } = await res.json();
    const news = Object.entries(ran).filter(([, what]) => what !== "ok");
    if (news.length || once) console.log(new Date().toISOString(), JSON.stringify(Object.fromEntries(news)));
    quiet = 0;
    return !Object.values(ran).includes("failed");
  } catch (e) {
    if (quiet++ % 20 === 0) console.error(new Date().toISOString(), "jobs did not run:", e.message);
    return false;
  }
}

if (once) process.exit((await round()) ? 0 : 1);
while (!stopping) {
  await round();
  if (!stopping) await new Promise((done) => { const t = setTimeout(done, 30_000); wake = () => { clearTimeout(t); done(); }; });
}
