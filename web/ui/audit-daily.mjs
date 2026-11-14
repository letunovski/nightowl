import puppeteer from "puppeteer-core";
const CHROME = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const BASE = "http://127.0.0.1:47820";
const SHOT = n => `shots/audit-daily-${n}.png`;

const b = await puppeteer.launch({ executablePath: CHROME, headless: "new" });
const p = await b.newPage();
await p.setViewport({ width: 1400, height: 900 });
const errs = [];
p.on("console", m => { if (m.type() === "error") errs.push(m.text()); });
p.on("pageerror", e => errs.push("PAGEERROR: " + e.message));

const sleep = ms => new Promise(r => setTimeout(r, ms));
const shot = n => p.screenshot({ path: SHOT(n) });
const log = (...a) => console.log(...a);

const goto = async path => { await p.goto(BASE + path, { waitUntil: "domcontentloaded" }); await p.waitForSelector("#view", { timeout: 8000 }); };
const clickText = (sel, text) => p.evaluate((sel, text) => {
  const el = [...document.querySelectorAll(sel)].find(e => e.textContent.trim().toLowerCase().includes(text.toLowerCase()));
  if (!el) return false;
  el.click(); return true;
}, sel, text);
const pickSel = text => p.evaluate(text => {
  const el = [...document.querySelectorAll(".sel-pop .sel-it")].find(e => e.textContent.trim().toLowerCase() === text.toLowerCase()
    || e.querySelector(".sel-it-l")?.textContent.trim().toLowerCase() === text.toLowerCase());
  if (!el) return false;
  el.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
  return true;
}, text);
const setVal = (sel, val, idx = 0) => p.evaluate((sel, val, idx) => {
  const el = [...document.querySelectorAll(sel)][idx];
  if (!el) return false;
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
  setter.call(el, val);
  el.dispatchEvent(new Event("input", { bubbles: true }));
  return true;
}, sel, val, idx);
const txt = sel => p.evaluate(sel => document.querySelector(sel)?.innerText ?? null, sel);
const allTxt = sel => p.evaluate(sel => [...document.querySelectorAll(sel)].map(e => e.innerText.trim()), sel);
const url = () => p.url();

// ---- login ----
await p.goto(BASE + "/login", { waitUntil: "domcontentloaded" });
await p.waitForSelector("input");
await p.type("input", "admin");
await p.type('input[type="password"]', "nightowl");
await p.click('button[type="submit"], .btn.accent');
await p.waitForSelector(".side", { timeout: 8000 });
await sleep(400);

// ================= STEP 1b: fix rule -> telegram (real mousedown pick) =================
log("\n=== STEP 1b: set rule channel=telegram ===");
await goto("/me");
await sleep(700);
log("rules on load:", JSON.stringify(await allTxt(".uchip")));
// open channel select on first rule
await p.evaluate(() => document.querySelector(".uchip .vsel .sel-btn")?.click());
await sleep(300);
log("picked:", await pickSel("telegram"));
await sleep(400);
await shot("02-rule-telegram");
log("uchip now:", JSON.stringify(await allTxt(".uchip")));
await clickText(".btn.accent", "save profile");
await sleep(800);
await shot("03-saved");
await goto("/me");
await sleep(700);
await shot("04-reloaded");
const ruleAfter = await p.evaluate(() => [...document.querySelectorAll(".uchip")].map(u => ({
  text: u.innerText.replace(/\n/g, " | "),
  delay: u.querySelector("input[type=number]")?.value,
  chan: u.querySelector(".sel-val")?.textContent,
  target: u.querySelector("input:not([type=number])")?.value,
})));
log("rules after reload:", JSON.stringify(ruleAfter, null, 1));
const shifts = await p.evaluate(() => {
  const sp = [...document.querySelectorAll(".panel")].find(x => x.innerText.toLowerCase().includes("shift"));
  return sp ? sp.innerText : null;
});
log("shifts panel:", JSON.stringify(shifts));

// ================= STEP 4: deliveries =================
log("\n=== STEP 4: /deliveries ===");
await goto("/deliveries");
await sleep(1200);
await shot("10-deliveries");
const dl = await p.evaluate(() => {
  const rows = [...document.querySelectorAll("tbody tr")];
  return {
    count: rows.length,
    head: [...document.querySelectorAll("thead th")].map(h => h.innerText),
    first3: rows.slice(0, 3).map(r => [...r.querySelectorAll("td")].map(td => td.innerText.slice(0, 70))),
  };
});
log(JSON.stringify(dl, null, 1));
await p.evaluate(() => document.querySelector("tbody tr")?.click());
await sleep(1000);
await shot("11-delivery-drawer");
const drawerOpen = await p.evaluate(() => !!document.querySelector(".drawer"));
log("drawer opened on row click?", drawerOpen);
if (drawerOpen) { await p.evaluate(() => document.querySelector(".dw-head .btn")?.click()); await sleep(400); }

// ================= STEP 5: reports =================
log("\n=== STEP 5: /reports ===");
await goto("/reports");
await sleep(1500);
await shot("12-reports");
const rep = await p.evaluate(() => ({
  metrics: [...document.querySelectorAll(".metric .m")].map(m => m.innerText.replace(/\n/g, " = ")),
  svcRows: [...document.querySelectorAll(".bar-row")].map(r => r.innerText.replace(/\n/g, " ")),
  perDay: document.querySelector(".spark")?.parentElement?.innerText?.replace(/\n/g, " "),
}));
log(JSON.stringify(rep, null, 1));

// ================= STEP 6: silences =================
log("\n=== STEP 6: /silences ===");
await goto("/silences");
await sleep(900);
await shot("13-silences");
log("existing rows:", JSON.stringify(await allTxt("tbody tr")));
await setVal(".form input", "service=checkout", 0);
await setVal(".form input", "deploy freeze", 1);
await sleep(200);
await p.evaluate(() => document.querySelector(".form .vsel .sel-btn")?.click());
await sleep(300);
await shot("14-silence-form");
log("picked 2h:", await pickSel("2h"));
await sleep(300);
await clickText(".form .btn.accent", "create");
await sleep(1000);
await shot("15-silence-created");
const silRows = await allTxt("tbody tr");
log("silence rows after create:", JSON.stringify(silRows));
log("service=checkout silence active?", silRows.some(r => /service=checkout/.test(r) && /active/i.test(r)));

// ================= STEP 7: incidents =================
log("\n=== STEP 7: /incidents ===");
await goto("/incidents");
await sleep(1000);
await shot("16-incidents");
log("incident table:", JSON.stringify(await p.evaluate(() => ({
  head: [...document.querySelectorAll("thead th")].map(h => h.innerText),
  rows: [...document.querySelectorAll("tbody tr")].map(r => [...r.querySelectorAll("td")].map(td => td.innerText)),
}))));
await p.evaluate(() => document.querySelector("tbody tr")?.click());
await sleep(1100);
await shot("17-incident-drawer");
const incDrawer = await p.evaluate(() => {
  const d = document.querySelector(".drawer");
  if (!d) return null;
  return {
    head: d.querySelector(".dw-head")?.innerText.replace(/\n/g, " | "),
    sections: [...d.querySelectorAll(".dw-sec h4")].map(h => h.innerText),
    updates: [...d.querySelectorAll(".tl")].map(u => u.innerText.replace(/\n/g, " | ")),
    detail: [...d.querySelectorAll(".dw-sec .kv")].map(k => k.innerText.replace(/\n/g, " ")),
  };
});
log("incident drawer:", JSON.stringify(incDrawer, null, 1));

// ================= STEP 8: palette =================
log("\n=== STEP 8: palette ===");
await p.evaluate(() => document.querySelector(".dw-head .btn")?.click());
await sleep(300);
await p.keyboard.down("Control"); await p.keyboard.press("k"); await p.keyboard.up("Control");
await sleep(400);
await shot("18-palette-open");
log("palette items:", JSON.stringify(await p.evaluate(() => [...document.querySelectorAll(".pal-it")].map(i => i.innerText.replace(/\n/g, " ")))));
await p.keyboard.type("schedules");
await sleep(300);
await shot("19-palette-schedules");
log("filtered:", JSON.stringify(await p.evaluate(() => [...document.querySelectorAll(".pal-it")].map(i => i.innerText.replace(/\n/g, " ")))));
await p.keyboard.press("Enter");
await sleep(900);
log("after Enter url:", url());
await shot("20-palette-result");
await p.keyboard.down("Control"); await p.keyboard.press("k"); await p.keyboard.up("Control");
await sleep(400);
await p.keyboard.type("new schedule");
await sleep(300);
log("action search:", JSON.stringify(await p.evaluate(() => [...document.querySelectorAll(".pal-it")].map(i => i.innerText.replace(/\n/g, " ")))));
await p.keyboard.press("Enter");
await sleep(900);
log("after action url:", url());
await shot("21-palette-action");

log("\nconsole errors:", errs.length ? JSON.stringify(errs, null, 1) : "none");
await b.close();
