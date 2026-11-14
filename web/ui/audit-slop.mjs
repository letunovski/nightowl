import puppeteer from "puppeteer-core";
const CHROME = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const BASE = "http://127.0.0.1:47820";
const b = await puppeteer.launch({ executablePath: CHROME, headless: "new" });
const p = await b.newPage();
await p.setViewport({ width: 1440, height: 900 });
const errs = [];
p.on("console", m => { if (m.type() === "error") errs.push(m.text().slice(0, 200)); });
p.on("pageerror", e => errs.push("PAGEERROR: " + String(e).slice(0, 200)));

const sleep = ms => new Promise(r => setTimeout(r, ms));
const shot = async name => { await sleep(650); await p.screenshot({ path: `shots/audit-slop-${name}.png` }); };
const go = async path => { await p.goto(BASE + path, { waitUntil: "networkidle0" }); };

// login page shot
await go("/login");
await shot("login");
await p.type("input", "admin");
await p.type('input[type="password"]', "nightowl");
await p.click('button[type="submit"], .btn.accent');
await p.waitForSelector(".side", { timeout: 8000 });

const pages = ["queue", "incidents", "oncall", "schedules", "policies", "users", "teams", "silences", "integrations", "deliveries", "reports", "import", "me"];
for (const pg of pages) { await go("/" + pg); await shot(pg); }

// schedule editor (first real one, not /new)
await go("/schedules");
const sched = await p.evaluate(() => [...document.querySelectorAll('a[href^="/schedules/"]')].map(a => a.getAttribute("href")).find(h => h !== "/schedules/new"));
if (sched) { await go(sched); await shot("sched-edit"); }

// policy editor
await go("/policies");
const pol = await p.evaluate(() => [...document.querySelectorAll('a[href^="/policies/"]')].map(a => a.getAttribute("href")).find(h => h !== "/policies/new"));
if (pol) { await go(pol); await shot("policy-edit"); }

// alert drawer on queue
await go("/queue");
await sleep(500);
await p.evaluate(() => document.querySelector("tr.row[data-id]")?.click());
await shot("queue-drawer");
// close drawer via Esc or close btn
await p.keyboard.press("Escape");
await p.evaluate(() => document.querySelector(".dw-head .btn, .drawer .btn.ghost")?.click());
await sleep(300);

// incident drawer
await go("/incidents");
await sleep(500);
await p.evaluate(() => document.querySelector("tr.row[data-id]")?.click());
await shot("incident-drawer");

// narrow viewport 900px
await p.setViewport({ width: 900, height: 900 });
await p.evaluate(() => document.querySelector(".drawer")?.remove());
for (const pg of ["queue", "incidents", "oncall", "schedules", "users", "reports"]) { await go("/" + pg); await shot(pg + "-900"); }

console.log("errors:", errs.length ? JSON.stringify(errs, null, 1) : "none");
await b.close();
