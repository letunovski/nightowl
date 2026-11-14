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

// 1. incident declare flow
await p.click(".q-tbl tbody tr");
await p.waitForSelector(".dw-actions", { timeout: 5000 });
await sleep(400);
const sels = await p.$$(".dw-actions .vsel");
await sels[sels.length - 1].click();           // incident select
await sleep(300);
await shot("inc-menu");
const opts = await p.$$(".sel-pop .sel-it");
await opts[0].click();                          // "+ declare new incident"
await sleep(400);
await shot("inc-modal");
const hasModal = await p.$(".m-card input.in") !== null;
if (hasModal) {
  await p.click(".m-card .m-foot .btn.accent");  // declare + link (title prefilled)
  await sleep(800);
  await shot("inc-linked");
}
const linked = await p.$eval(".dw-actions", e => e.textContent);
console.log("incident modal:", hasModal, "| after:", linked.slice(0, 90));

// 2. oncall: click a day -> override modal prefilled
await p.goto("http://127.0.0.1:47820/oncall", { waitUntil: "networkidle0" });
await sleep(800);
const cols = await p.$$(".calcol");
await cols[3].click();                          // click a day column
await sleep(400);
await shot("ovr-modal");
const ovr = await p.evaluate(() => {
  const m = document.querySelector(".m-card");
  if (!m) return null;
  const ins = [...m.querySelectorAll("input")].map(i => i.value);
  return { title: m.querySelector(".m-head b")?.textContent, vals: ins };
});
console.log("override modal:", JSON.stringify(ovr));
// pick a user + save
const osel = await p.$(".m-card .vsel");
if (osel) {
  await osel.click(); await sleep(250);
  await p.click(".sel-pop .sel-it"); await sleep(200);
  await p.click(".m-card .m-foot .btn.accent"); await sleep(900);
  await shot("ovr-saved");
  const ovrBlocks = await p.$$eval(".cal .ovrtag", els => els.map(e => e.textContent));
  console.log("override blocks:", JSON.stringify(ovrBlocks));
}

// 3. RU switch
const switched = await p.evaluate(() => {
  const btns = [...document.querySelectorAll(".langsw button")];
  const ru = btns.find(b => b.textContent === "RU");
  if (!ru) return false; ru.click(); return true;
});
await sleep(500);
await shot("ru-shell");
const nav = await p.$$eval(".side nav a", els => els.slice(0, 4).map(e => e.textContent.trim()));
console.log("RU click:", switched);
console.log("RU nav:", JSON.stringify(nav));

console.log("console errors:", errs.length ? errs : "none");
await b.close();
