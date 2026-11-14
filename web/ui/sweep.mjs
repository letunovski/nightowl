import p from "puppeteer-core";

const B = await p.launch({ executablePath: "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", headless: "new" });
const pg = await B.newPage();
await pg.setViewport({ width: 1600, height: 1000 });
const errs = [];
pg.on("console", m => { if (m.type() === "error") errs.push(m.text().slice(0, 160)); });
pg.on("pageerror", e => errs.push(String(e).slice(0, 160)));

await pg.goto("http://127.0.0.1:47820/login", { waitUntil: "domcontentloaded" });
await pg.type("#login-user", "admin");
await pg.type("#login-pass", "nightowl");
await pg.click('button[type="submit"]');
await new Promise(r => setTimeout(r, 2400));

const shot = async (path, name, wait = 1600) => {
  await pg.goto("http://127.0.0.1:47820" + path, { waitUntil: "domcontentloaded" });
  await new Promise(r => setTimeout(r, wait));
  await pg.screenshot({ path: "shots/" + name + ".png" });
  console.log("shot", name);
};

await shot("/queue", "q");
// drawer + silence popover
const row = await pg.$("tr.row");
if (row) { await row.click(); await new Promise(r => setTimeout(r, 1400)); }
const sels = await pg.$$(".dw-actions .sel-btn");
if (sels[0]) { await sels[0].click(); await new Promise(r => setTimeout(r, 350)); }
await pg.screenshot({ path: "shots/q-drawer-sel.png" });
console.log("shot q-drawer-sel");
// timeline rail
await pg.keyboard.press("Escape");
await pg.evaluate(() => { const t = document.querySelector(".dw"); if (t) t.scrollTop = t.scrollHeight; });
await new Promise(r => setTimeout(r, 300));
await pg.screenshot({ path: "shots/q-drawer-tl.png" });
console.log("shot q-drawer-tl");
await pg.keyboard.press("Escape");

await shot("/incidents", "incidents");
// declare an incident to inspect detail + updates flow
const first = await pg.$("tr.row td");
if (first) { await first.click(); await new Promise(r => setTimeout(r, 1600)); await pg.screenshot({ path: "shots/incident-det.png" }); console.log("shot incident-det"); }

await shot("/oncall", "oncall");
await shot("/schedules", "schedules");
// open an editor to audit the form
const sched = await pg.$("tr.row td");
if (sched) { await sched.click(); await new Promise(r => setTimeout(r, 1500)); await pg.screenshot({ path: "shots/schedule-edit.png" }); console.log("shot schedule-edit"); }
await shot("/policies", "policies");
const pol = await pg.$("tr.row td");
if (pol) { await pol.click(); await new Promise(r => setTimeout(r, 1500)); await pg.screenshot({ path: "shots/policy-edit.png" }); console.log("shot policy-edit"); }
await shot("/users", "users");
await shot("/teams", "teams");
await shot("/silences", "silences");
await shot("/integrations", "integrations");
await shot("/deliveries", "deliveries");
await shot("/reports", "reports");
await shot("/import", "import");
await shot("/me", "me");

console.log("errors:", errs.length ? errs : "none");
await B.close();
process.exit(0);
