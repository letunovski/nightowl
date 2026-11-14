import puppeteer from "puppeteer-core";
import fs from "fs";
const CHROME = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const BASE = "http://127.0.0.1:47820";
const b = await puppeteer.launch({ executablePath: CHROME, headless: "new" });
const p = await b.newPage();
await p.setViewport({ width: 1440, height: 900 });
const sleep = ms => new Promise(r => setTimeout(r, ms));

await p.goto(BASE + "/login", { waitUntil: "networkidle0" });
await p.type("input", "admin");
await p.type('input[type="password"]', "nightowl");
await p.keyboard.press("Enter");
await p.waitForSelector(".side", { timeout: 15000 });

const probe = () => {
  const vis = el => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none"; };
  const box = el => { const r = el.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }; };
  const out = { url: location.pathname };

  // 1. control heights: buttons/inputs/selects grouped by their row container
  out.controls = [...document.querySelectorAll(".btn, .in, select.in, .sel-btn, .chip, .ocpill, .searchbox")]
    .filter(vis).map(el => {
      const s = getComputedStyle(el);
      const par = el.closest(".top-actions,.qhead,.tb,.frow,.form,.m-foot,.row-actions,.dw-actions,.calnav,.tgt,.dt-time,.qmeta,.stats,.login-card,.dt-twrap,.dt-quick,.dw-head,.panel,.editor-card,.side,.m-head,.pal,.m-body,#view") || el.parentElement;
      return { tag: el.tagName.toLowerCase(), cls: el.className.toString().slice(0, 40), text: (el.textContent || el.value || el.placeholder || "").trim().slice(0, 32), h: Math.round(el.getBoundingClientRect().height * 10) / 10, br: s.borderRadius, fs: s.fontSize, fw: s.fontWeight, y: Math.round(el.getBoundingClientRect().y), par: par.className ? par.className.toString().slice(0, 40) : par.tagName };
    });

  // 2. cursor:pointer on non-interactive elements
  out.pointerOdd = [...document.querySelectorAll("*")].filter(el => {
    if (!vis(el)) return false;
    if (getComputedStyle(el).cursor !== "pointer") return false;
    const ok = el.closest("a,button,input,select,label,tr.row,.chip,.calcol,.sel-it,.pal-it,.searchbox,.nav-btn,.pl-tgl,.calnav,[role=button],.step,.tl,.tlist,.blk");
    return !ok;
  }).map(el => ({ tag: el.tagName.toLowerCase(), cls: (el.className.toString() || "").slice(0, 40), text: (el.textContent || "").trim().slice(0, 40), ...box(el) })).slice(0, 15);

  // 3. mono font on long prose
  out.monoProse = [...document.querySelectorAll("#view *")].filter(el => {
    if (!vis(el) || el.children.length) return false;
    const t = (el.textContent || "").trim();
    if (t.length < 30) return false;
    const f = getComputedStyle(el).fontFamily;
    return /mono/i.test(f);
  }).map(el => ({ tag: el.tagName.toLowerCase(), cls: (el.className.toString() || "").slice(0, 30), text: el.textContent.trim().slice(0, 60), fs: getComputedStyle(el).fontSize })).slice(0, 10);

  // 4. tables: width usage + col alignment
  out.tables = [...document.querySelectorAll("table")].filter(vis).map(tb => {
    const wrap = tb.closest(".tblwrap") || tb.parentElement;
    const ths = [...tb.querySelectorAll("thead th")].map(th => Math.round(th.getBoundingClientRect().x));
    const firstRow = tb.querySelector("tbody tr");
    const tds = firstRow ? [...firstRow.querySelectorAll("td")].map(td => Math.round(td.getBoundingClientRect().x)) : [];
    const misalign = ths.filter((x, i) => tds[i] !== undefined && Math.abs(x - tds[i]) > 2).length;
    const view = document.getElementById("view");
    return { cls: tb.className, tableW: Math.round(tb.getBoundingClientRect().width), wrapW: Math.round(wrap.getBoundingClientRect().width), viewW: view ? Math.round(view.getBoundingClientRect().width) : 0, cols: ths.length, misalignedCols: misalign, rows: tb.querySelectorAll("tbody tr").length };
  });

  // 5. font-size inventory on #view text leaves
  const sizes = {};
  [...document.querySelectorAll("#view *")].forEach(el => {
    if (!vis(el) || el.children.length) return;
    const t = (el.textContent || "").trim(); if (!t) return;
    const s = getComputedStyle(el);
    const k = s.fontSize + "/" + (s.fontFamily.includes("Mono") ? "mono" : "sans");
    sizes[k] = (sizes[k] || 0) + 1;
  });
  out.fontSizes = sizes;

  // 6. overflow / scroll
  out.hscroll = [...document.querySelectorAll("#view, .tblwrap, table, .panel, .card")].filter(el => vis(el) && el.scrollWidth > el.clientWidth + 2).map(el => ({ cls: (el.className || el.tagName).toString().slice(0, 30), sw: el.scrollWidth, cw: el.clientWidth })).slice(0, 10);
  out.bodyScrollW = document.documentElement.scrollWidth;

  // 7. decorative counts: dots/tags/badges/icons
  out.decoration = {
    dots: [...document.querySelectorAll(".dot")].filter(vis).map(d => ({ cls: d.className, sibling: (d.parentElement?.textContent || "").trim().slice(0, 30) })).slice(0, 12),
    tags: [...document.querySelectorAll(".tag,.badge,.ovrtag")].filter(vis).map(d => (d.textContent || "").trim().slice(0, 30)).slice(0, 15),
    svgs: [...document.querySelectorAll("#view svg")].filter(vis).length,
    kbd: [...document.querySelectorAll("kbd")].filter(vis).map(k => k.textContent.trim()).slice(0, 10),
  };

  // 8. empty-looking regions
  out.sparse = [...document.querySelectorAll(".panel,.card,.editor-card,.steped,.tblwrap,.m-card,.drawer")].filter(vis).map(el => {
    const r = el.getBoundingClientRect();
    const txt = (el.textContent || "").trim().length;
    const area = Math.round(r.width * r.height);
    return { cls: (el.className || "").toString().slice(0, 30), w: Math.round(r.width), h: Math.round(r.height), area, txtChars: txt, density: area > 0 ? +(txt / (area / 1000)).toFixed(2) : 0 };
  }).filter(e => e.area > 40000 && e.density < 1.0).slice(0, 12);

  // 9. all visible text for copy review
  out.text = (document.getElementById("view")?.innerText || "").slice(0, 3000);
  out.topText = (document.querySelector(".topbar")?.innerText || "").slice(0, 300);
  out.sideText = (document.querySelector(".side")?.innerText || "").slice(0, 500);

  // 10. disabled + title attrs
  out.disabled = [...document.querySelectorAll("[disabled]")].filter(vis).map(el => ({ cls: el.className.toString().slice(0, 30), text: (el.textContent || "").trim().slice(0, 30) }));
  out.titleAttrs = [...document.querySelectorAll("[title]")].filter(vis).map(el => ({ cls: el.className.toString().slice(0, 20), title: el.getAttribute("title").slice(0, 50) })).slice(0, 10);

  // 11. status casing check — collect status-looking tokens
  out.statusTokens = [...document.querySelectorAll("#view *")].filter(el => vis(el) && !el.children.length)
    .map(el => (el.textContent || "").trim())
    .filter(t => /^(firing|acked|resolved|silenced|open|closed|ack|del|resolved)$/i.test(t) && t.length < 12);

  // 12. row heights vs content
  out.rowHeights = [...document.querySelectorAll("tbody tr")].filter(vis).slice(0, 8).map(tr => Math.round(tr.getBoundingClientRect().height));

  return out;
};

const results = {};
for (const pg of ["queue", "incidents", "oncall", "schedules", "policies", "users", "teams", "silences", "integrations", "deliveries", "reports", "import", "me"]) {
  await p.goto(BASE + "/" + pg, { waitUntil: "networkidle0" });
  await sleep(700);
  results[pg] = await p.evaluate(probe);
}

// editors
await p.goto(BASE + "/schedules", { waitUntil: "networkidle0" });
const sched = await p.evaluate(() => [...document.querySelectorAll('a[href^="/schedules/"]')].map(a => a.getAttribute("href")).find(h => h !== "/schedules/new"));
if (sched) { await p.goto(BASE + sched, { waitUntil: "networkidle0" }); await sleep(700); results["sched-edit"] = await p.evaluate(probe); }
await p.goto(BASE + "/policies", { waitUntil: "networkidle0" });
const pols = await p.evaluate(() => [...document.querySelectorAll('a[href^="/policies/"]')].map(a => a.getAttribute("href")).filter(h => h !== "/policies/new"));
if (pols.length) { await p.goto(BASE + pols[pols.length - 1], { waitUntil: "networkidle0" }); await sleep(700); results["policy-edit"] = await p.evaluate(probe); }

// drawers
await p.goto(BASE + "/queue", { waitUntil: "networkidle0" });
await sleep(500);
await p.evaluate(() => document.querySelector("tr.row[data-id]")?.click());
await sleep(900);
results["queue-drawer"] = await p.evaluate(probe);
await p.goto(BASE + "/incidents", { waitUntil: "networkidle0" });
await sleep(500);
await p.evaluate(() => document.querySelector("tr.row[data-id]")?.click());
await sleep(900);
results["incident-drawer"] = await p.evaluate(probe);

fs.writeFileSync("shots/audit-slop-dom.json", JSON.stringify(results, null, 1));
console.log("done", Object.keys(results).join(","));
await b.close();
