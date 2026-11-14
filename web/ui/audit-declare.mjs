import puppeteer from "puppeteer-core";
const b = await puppeteer.launch({ executablePath: "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", headless: "new" });
const p = await b.newPage();
await p.setViewport({ width: 1440, height: 900 });
const errs = []; p.on("console", m => { if (m.type() === "error") errs.push(m.text()); });
const ok = (n, c) => console.log((c ? "PASS" : "FAIL") + " " + n);

await p.goto("http://127.0.0.1:47820/login", { waitUntil: "networkidle0" });
await p.type("input", "admin"); await p.type("input[type=password]", "nightowl");
await p.click("button[type=submit], .btn.accent");
await new Promise(r => setTimeout(r, 1200));

await p.goto("http://127.0.0.1:47820/incidents", { waitUntil: "networkidle0" });
await new Promise(r => setTimeout(r, 700));
await p.evaluate(() => [...document.querySelectorAll("button")].find(x => /declare|объяв/i.test(x.textContent)).click());
await new Promise(r => setTimeout(r, 500));

ok("drawer opened", await p.$(".edit-dw") !== null);
ok("autofocus on title", await p.evaluate(() => document.activeElement?.classList?.contains("in")));

// type letters — focus must stay
await p.keyboard.type("cache stampede drill");
await new Promise(r => setTimeout(r, 300));
const focused = await p.evaluate(() => document.activeElement?.value === "cache stampede drill");
ok("focus stays after typing", focused);

// Enter submits
await p.keyboard.press("Enter");
await new Promise(r => setTimeout(r, 1200));
ok("enter declared + deep link", /incidents\/inc_/.test(p.url()));
ok("drawer closed after declare", await p.$(".edit-dw") === null);
ok("incident drawer opened", await p.$(".drawer") !== null);

console.log("console errors:", errs.length ? errs : 0);
await b.close();
