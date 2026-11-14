import puppeteer from "puppeteer-core";
const CHROME = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const BASE = "http://127.0.0.1:47820";
const b = await puppeteer.launch({ executablePath: CHROME, headless: "new" });
const p = await b.newPage();
await p.setViewport({ width: 900, height: 900 });
const sleep = ms => new Promise(r => setTimeout(r, ms));
await p.goto(BASE + "/login", { waitUntil: "networkidle0" });
await p.type("input", "admin");
await p.type('input[type="password"]', "nightowl");
await p.keyboard.press("Enter");
await p.waitForSelector(".side", { timeout: 15000 });
const probe = () => ({
  url: location.pathname,
  hscroll: [...document.querySelectorAll("#view, .tblwrap, .cal, .cards, .qhead")].map(el => ({ cls: el.className || el.tagName, sw: el.scrollWidth, cw: el.clientWidth })).filter(e => e.sw > e.cw + 2),
  wrapped: [...document.querySelectorAll(".top-actions > *, .qhead > *, .tb > *")].map(el => Math.round(el.getBoundingClientRect().y)),
  calcolH: Math.round(document.querySelector(".calcol")?.getBoundingClientRect().height || 0),
  navW: Math.round(document.querySelector(".side")?.getBoundingClientRect().width || 0),
  searchboxW: Math.round(document.querySelector(".searchbox")?.getBoundingClientRect().width || 0),
  crumbsTxt: document.querySelector(".crumbs")?.textContent?.trim(),
});
for (const pg of ["queue", "incidents", "oncall", "schedules", "users", "reports", "deliveries", "me"]) {
  await p.goto(BASE + "/" + pg, { waitUntil: "networkidle0" });
  await sleep(500);
  console.log(pg, JSON.stringify(await p.evaluate(probe)));
}
// login page at 1440 for control check
await p.setViewport({ width: 1440, height: 900 });
await p.goto(BASE + "/login", { waitUntil: "networkidle0" });
await sleep(400);
const login = await p.evaluate(() => {
  const els = [...document.querySelectorAll(".login-card .in, .login-card .btn, .login-card .pass-eye, .login-card label, .login-meta *")];
  return els.map(el => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return { cls: el.className.slice(0, 24), tag: el.tagName.toLowerCase(), h: Math.round(r.height * 10) / 10, w: Math.round(r.width), fs: s.fontSize, text: (el.textContent || el.placeholder || "").trim().slice(0, 30) }; });
});
console.log("LOGIN:", JSON.stringify(login));
await b.close();
