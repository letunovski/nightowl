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
for (const l of ["zh", "de", "es"]) {
  await p.evaluate(lang => { localStorage.setItem("lang", lang); }, l);
  for (const [pg, name] of [["/queue","queue"],["/oncall","oncall"],["/users","users"],["/schedules","sched"]]) {
    await p.goto("http://127.0.0.1:47820" + pg, { waitUntil: "networkidle0" });
    await new Promise(r => setTimeout(r, 700));
    const raw = await p.evaluate(() => {
      const side = document.querySelector(".side");
      const overflow = side && side.scrollWidth > side.clientWidth + 2;
      const untranslated = document.body.innerText.match(/[a-z]{12,}/gi)?.slice(0,4);
      return { overflow, untranslated };
    });
    console.log(l, name, JSON.stringify(raw));
    await p.screenshot({ path: `shots/${l}-${name}.png` });
  }
}
console.log("errors:", errs.length ? errs : "none");
await b.close();
