import puppeteer from "puppeteer-core";
const CHROME = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const BASE = "http://127.0.0.1:47820";
const b = await puppeteer.launch({ executablePath: CHROME, headless: "new" });
const p = await b.newPage();
await p.setViewport({ width: 1440, height: 900 });
p.on("response", r => { if (r.status() >= 400) console.log("HTTP", r.status(), r.url()); });
p.on("pageerror", e => console.log("PAGEERROR @", p.url(), "→", String(e).slice(0, 200)));
const sleep = ms => new Promise(r => setTimeout(r, ms));
await p.goto(BASE + "/login", { waitUntil: "networkidle0" });
await p.type("input", "admin");
await p.type('input[type="password"]', "nightowl");
await p.keyboard.press("Enter");
await p.waitForSelector(".side", { timeout: 15000 });

// schedule editor
await p.goto(BASE + "/schedules", { waitUntil: "networkidle0" });
const sched = await p.evaluate(() => [...document.querySelectorAll('a[href^="/schedules/"]')].map(a => a.getAttribute("href")).find(h => h !== "/schedules/new"));
console.log("sched link:", sched);
if (sched) { await p.goto(BASE + sched, { waitUntil: "networkidle0" }); await sleep(800); console.log("sched title:", await p.evaluate(() => document.title + " | " + (document.querySelector(".crumbs")?.textContent || "no-crumbs"))); }

// policy editor
await p.goto(BASE + "/policies", { waitUntil: "networkidle0" });
const pol = await p.evaluate(() => [...document.querySelectorAll('a[href^="/policies/"]')].map(a => a.getAttribute("href")).find(h => h !== "/policies/new"));
console.log("pol link:", pol);
if (pol) { await p.goto(BASE + pol, { waitUntil: "networkidle0" }); await sleep(800); }

// queue drawer
await p.goto(BASE + "/queue", { waitUntil: "networkidle0" });
await sleep(500);
await p.evaluate(() => document.querySelector("tr.row[data-id]")?.click());
await sleep(1200);

// incident drawer
await p.goto(BASE + "/incidents", { waitUntil: "networkidle0" });
await sleep(500);
await p.evaluate(() => document.querySelector("tr.row[data-id]")?.click());
await sleep(1200);
await b.close();
