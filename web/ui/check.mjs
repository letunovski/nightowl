import puppeteer from "puppeteer-core";
const b = await puppeteer.launch({ executablePath: "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  headless: "new", args: ["--window-size=1600,1000"] });
const p = await b.newPage();
await p.setViewport({ width: 1600, height: 1000 });
const errs = [];
p.on("console", m => { if (m.type() === "error") errs.push(m.text()); });
p.on("pageerror", e => errs.push("PAGE:" + e.message));
const shot = n => p.screenshot({ path: "shots/" + n + ".png" });
const sleep = ms => new Promise(r => setTimeout(r, ms));

await p.goto("http://127.0.0.1:47820/login", { waitUntil: "networkidle0" });
await p.type("#login-user", "admin");
await p.type("#login-pass", "nightowl");
await p.click("button.accent");
await p.waitForSelector(".q-tbl", { timeout: 8000 });
await sleep(600);

// no langsw in topbar
console.log("langsw in topbar:", await p.$(".topbar .langsw") !== null);

// 1. declare incident from drawer -> auto-opens incident drawer
await p.click(".q-tbl tbody tr");
await p.waitForSelector(".dw-actions", { timeout: 5000 });
await sleep(400);
const sels = await p.$$(".dw-actions .vsel");
if (sels.length) {
  await sels[sels.length - 1].click(); await sleep(300);
  const opts = await p.$$(".sel-pop .sel-it");
  await opts[0].click(); await sleep(400);                 // declare new incident
  await shot("inc-declare");
  const btn = await p.$(".m-card .m-foot .btn.accent");
  if (btn) { await btn.click(); await sleep(1200); }       // declare + link -> auto open
}
const incTitle = await p.$eval(".dw-head .dw-title", e => e.textContent).catch(() => null);
const isIncDrawer = await p.$$eval(".dw-actions .btn", bs => bs.some(b => b.textContent === "investigating"));
console.log("incident drawer auto-opened:", isIncDrawer, "| title:", incTitle);
await shot("inc-drawer");

// 2. incidents page: row click -> drawer
await p.goto("http://127.0.0.1:47820/incidents", { waitUntil: "networkidle0" });
await sleep(700);
await shot("incidents");
const row = await p.$(".tblwrap tbody tr");
if (row) { await row.click(); await sleep(900); }
const incDrawer2 = await p.$$eval(".dw-actions .btn", bs => bs.some(b => b.textContent === "investigating")).catch(() => false);
console.log("incidents row click -> drawer:", incDrawer2, "| url:", p.url().includes("/incidents/") ? "NAVIGATED (bad)" : "stayed (good)");
await shot("inc-drawer2");
await p.keyboard.press("Escape").catch(() => {});
const xc = await p.$(".dw-head .btn"); if (xc) await xc.click();

// 3. oncall: edit plan button + day click
await p.goto("http://127.0.0.1:47820/oncall", { waitUntil: "networkidle0" });
await sleep(800);
const editPlan = await p.$$eval(".card .btn", bs => bs.map(x => x.textContent));
console.log("card buttons:", JSON.stringify(editPlan));
await shot("oncall");

// 4. language select lives in profile
await p.goto("http://127.0.0.1:47820/me", { waitUntil: "networkidle0" });
await sleep(700);
await shot("me");
const langSel = await p.$$eval(".vsel", els => els.length);
console.log("me selects:", langSel);
const ruBtn = await p.evaluate(() => {
  const sels = [...document.querySelectorAll(".vsel")];
  const lang = sels.find(s => s.textContent.includes("English"));
  if (!lang) return false;
  lang.querySelector("button").click();
  setTimeout(() => {
    const it = [...document.querySelectorAll(".sel-it")].find(o => o.textContent === "Русский");
    if (it) it.click();
  }, 200);
  return true;
});
await sleep(700);
await shot("me-ru");
console.log("RU nav sample:", JSON.stringify(await p.$$eval(".side nav a", e => e.slice(0, 3).map(x => x.textContent.trim()))));
console.log("console errors:", errs.length ? errs : "none");
await b.close();
