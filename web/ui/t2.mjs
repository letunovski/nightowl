import puppeteer from "puppeteer-core";
const CHROME = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const b = await puppeteer.launch({ executablePath: CHROME, headless: "new" });
const p = await b.newPage();
await p.setViewport({ width: 1400, height: 900 });
const errs = [];
p.on("console", m => { if (m.type() === "error") errs.push(m.text()); });
await p.goto("http://127.0.0.1:47820/login", { waitUntil: "networkidle0" });
await p.type("input", "admin");
await p.type('input[type="password"]', "nightowl");
await p.click('button[type="submit"], .btn.accent');
await p.waitForSelector(".side", { timeout: 8000 });
for (const l of ["zh", "ru"]) {
  await p.evaluate(lang => { localStorage.setItem("lang", lang); }, l);
  await p.goto("http://127.0.0.1:47820/queue", { waitUntil: "networkidle0" });
  await new Promise(r => setTimeout(r, 800));
  const nav = await p.evaluate(() => [...document.querySelectorAll(".side a")].map(a => a.textContent.trim()).filter(Boolean).slice(0, 6));
  console.log(l, "→", JSON.stringify(nav));
}
console.log("errors:", errs.length ? errs : "none");
await b.close();
