import puppeteer from "puppeteer-core";
import fs from "fs";

const CHROME = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const BASE = "http://127.0.0.1:47820";
const OUT = "C:/Users/alpaca/nightowl/web/ui/shots";
const PAGES = ["queue", "incidents", "oncall", "schedules", "policies", "users",
  "teams", "silences", "integrations", "deliveries", "reports", "import", "me"];
const LANGS = ["zh", "de", "es", "ru"];

const sleep = ms => new Promise(r => setTimeout(r, ms));

// in-page collector: visible texts, raw-key candidates, overflow/clipped
const collect = () => {
  const texts = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let n;
  while ((n = walker.nextNode())) {
    const s = n.nodeValue.replace(/\s+/g, " ").trim();
    if (!s) continue;
    const el = n.parentElement;
    if (!el || el.closest("script,style,noscript,svg")) continue;
    const r = el.getBoundingClientRect();
    if (!r.width && !r.height) continue;
    texts.push({
      s: s.slice(0, 140),
      tag: el.tagName.toLowerCase(),
      cls: String(el.className || "").slice(0, 70),
    });
  }
  document.querySelectorAll("[placeholder]").forEach(e => {
    if (e.placeholder) texts.push({ s: "PH:" + e.placeholder, tag: e.tagName.toLowerCase(), cls: String(e.className || "").slice(0, 60) });
  });
  document.querySelectorAll("[title]").forEach(e => {
    const v = e.getAttribute("title");
    if (v) texts.push({ s: "TITLE:" + v, tag: e.tagName.toLowerCase(), cls: String(e.className || "").slice(0, 60) });
  });
  // overflow / clipped
  const ov = [];
  document.querySelectorAll("button,.btn,a,td,th,.chip,.tab,label,.side a,.side .sec,.vsel,.vsel .vsel-cur,h1,h2,h3,h4,.card h3,.stat .n,.k").forEach(el => {
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) return;
    if (el.scrollWidth > el.clientWidth + 3 || el.scrollHeight > el.clientHeight + 6) {
      ov.push({
        tag: el.tagName.toLowerCase(), cls: String(el.className || "").slice(0, 60),
        txt: (el.textContent || "").replace(/\s+/g, " ").trim().slice(0, 70),
        sw: el.scrollWidth, cw: Math.round(el.clientWidth), sh: el.scrollHeight, ch: Math.round(el.clientHeight),
      });
    }
  });
  // elements poking past viewport right edge
  const past = [];
  document.querySelectorAll(".side *, .main *, .top *, table, .card").forEach(el => {
    const r = el.getBoundingClientRect();
    if (r.width && r.right > innerWidth + 4) past.push({ tag: el.tagName.toLowerCase(), cls: String(el.className || "").slice(0, 60), right: Math.round(r.right) });
  });
  return { texts, ov, past: past.slice(0, 15) };
};

const shot = (p, name) => p.screenshot({ path: `${OUT}/audit-i18n-${name}.png` });

const b = await puppeteer.launch({ executablePath: CHROME, headless: "new" });
const p = await b.newPage();
await p.setViewport({ width: 1400, height: 900 });
const errs = [];
p.on("console", m => { if (m.type() === "error") errs.push(m.text().slice(0, 300)); });
p.on("pageerror", e => errs.push("PAGEERR: " + String(e).slice(0, 300)));

const dump = {}; // dump[lang][page] = collector result

// ---- login ----
await p.goto(BASE + "/login", { waitUntil: "networkidle0" });
await p.type("input", "admin");
await p.type('input[type="password"]', "nightowl");
await p.click('button[type="submit"], .btn.accent');
await p.waitForSelector(".side", { timeout: 8000 });
await sleep(400);

const goCollect = async (lang, page) => {
  const c = await p.evaluate(collect);
  (dump[lang] ??= {})[page] = c;
};

// ---- sweep ----
for (const lang of LANGS) {
  await p.evaluate(l => localStorage.setItem("lang", l), lang);
  for (const page of PAGES) {
    await p.goto(`${BASE}/${page}`, { waitUntil: "networkidle0" }).catch(e => errs.push(`NAV ${lang}/${page}: ${e.message}`));
    await sleep(750);
    await shot(p, `${lang}-${page}`);
    await goCollect(lang, page);
  }
  // schedule editor: click first real schedule link
  await p.goto(`${BASE}/schedules`, { waitUntil: "networkidle0" });
  await sleep(600);
  const schedClicked = await p.evaluate(() => {
    const a = [...document.querySelectorAll('a[href^="/schedules/"]')].find(a => !a.href.endsWith("/new"));
    if (a) { a.click(); return a.href; } return null;
  });
  if (schedClicked) {
    await sleep(800);
    await shot(p, `${lang}-sched-edit`);
    await goCollect(lang, "sched-edit");
    await p.evaluate(() => history.back());
  } else errs.push(`${lang}: no schedule link found`);

  await p.goto(`${BASE}/policies`, { waitUntil: "networkidle0" });
  await sleep(600);
  const polClicked = await p.evaluate(() => {
    const a = [...document.querySelectorAll('a[href^="/policies/"]')].find(a => !a.href.endsWith("/new"));
    if (a) { a.click(); return a.href; } return null;
  });
  if (polClicked) {
    await sleep(800);
    await shot(p, `${lang}-policy-edit`);
    await goCollect(lang, "policy-edit");
  } else errs.push(`${lang}: no policy link found`);
}

// ---- zh: queue alert drawer + incident drawer ----
await p.evaluate(() => localStorage.setItem("lang", "zh"));
await p.goto(BASE + "/queue", { waitUntil: "networkidle0" });
await sleep(800);
const rowOk = await p.evaluate(() => {
  const tr = document.querySelector("tr.row");
  if (tr) { tr.click(); return tr.dataset.id; } return null;
});
await sleep(900);
if (rowOk) {
  await shot(p, "zh-queue-drawer");
  await goCollect("zh", "queue-drawer");
} else errs.push("zh: no queue row for drawer");

// also grab de queue drawer (long-word check)
await p.evaluate(() => localStorage.setItem("lang", "de"));
await p.goto(BASE + "/queue", { waitUntil: "networkidle0" });
await sleep(800);
await p.evaluate(() => { const tr = document.querySelector("tr.row"); if (tr) tr.click(); });
await sleep(900);
await shot(p, "de-queue-drawer");
await goCollect("de", "queue-drawer");

// zh incident drawer
await p.evaluate(() => localStorage.setItem("lang", "zh"));
await p.goto(BASE + "/incidents", { waitUntil: "networkidle0" });
await sleep(800);
const incOk = await p.evaluate(() => {
  const tr = document.querySelector("tr.row");
  if (tr) { tr.click(); return tr.dataset.id; } return null;
});
await sleep(900);
if (incOk) {
  await shot(p, "zh-incident-drawer");
  await goCollect("zh", "incident-drawer");
} else errs.push("zh: no incident row for drawer");

// toast check on /me in de — click save profile (harmless, saves same data)
await p.evaluate(() => localStorage.setItem("lang", "de"));
await p.goto(BASE + "/me", { waitUntil: "networkidle0" });
await sleep(700);
await p.evaluate(() => {
  const btns = [...document.querySelectorAll("button")];
  const sv = btns.find(x => /speichern|save|guardar|сохран|保存/i.test(x.textContent));
  if (sv) sv.click();
});
await sleep(700);
await shot(p, "de-me-toast");
await goCollect("de", "me-toast");

// ---- /login EN/RU ----
await p.evaluate(async () => { await fetch("/api/v0/logout", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }); });
await p.evaluate(() => localStorage.setItem("lang", "en"));
await p.goto(BASE + "/login", { waitUntil: "networkidle0" });
await sleep(600);
await shot(p, "login-en");
await goCollect("login", "en");
// check for a switcher element on the page
const loginSw = await p.evaluate(() => {
  const sels = [...document.querySelectorAll(".vsel,select,[class*=lang]")].map(e => ({ cls: String(e.className).slice(0, 60), txt: (e.textContent || "").trim().slice(0, 60) }));
  return sels;
});
console.log("LOGIN-SWITCHER:", JSON.stringify(loginSw));
await p.evaluate(() => localStorage.setItem("lang", "ru"));
await p.goto(BASE + "/login", { waitUntil: "networkidle0" });
await sleep(600);
await shot(p, "login-ru");
await goCollect("login", "ru");

fs.writeFileSync(`${OUT}/audit-i18n-dump.json`, JSON.stringify(dump, null, 1));
console.log("errors:", errs.length ? JSON.stringify(errs, null, 1) : "none");
await b.close();
