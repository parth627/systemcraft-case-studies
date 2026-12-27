import { CASES } from "./cases.js";
import { evaluate, fmtUsd, fmtInt, fmtPct } from "./model.js";

const S = { caseId: location.hash.split("/")[1] || "irctc", tab: location.hash.split("/")[2] || "problem", params: {}, m: 1, fixes: {}, target: {} };
for (const c of CASES) { S.params[c.id] = Object.fromEntries(c.params.map((p) => [p.key, p.value])); S.fixes[c.id] = {}; S.target[c.id] = c.surgeTarget; }
const $ = (s, r = document) => r.querySelector(s);
const el = (h) => { const t = document.createElement("template"); t.innerHTML = h.trim(); return t.content.firstElementChild; };
const cur = () => CASES.find((c) => c.id === S.caseId) ?? CASES[0];
const fmtParam = (p, v) => (p.fmt === "lakh" ? `${(v / 1e5).toFixed(v % 1e5 ? 2 : 0).replace(/\.?0+$/, "")} lakh` : p.fmt === "%" ? `${v}%` : p.fmt === "s" ? `${v} s` : p.fmt === "min" ? `${v} min` : p.fmt === "×" ? `${v}×` : fmtInt(v));
const H = { healthy: "Healthy", warning: "Warning", critical: "Critical" };
const allFixes = (c) => Object.fromEntries(c.fixes.map((f) => [f.key, true]));

// ---------------------------------------------------------------- canvas (SVG) in SystemCraft's style
const NW = 210, NH = 86;
function canvas(design, res, { changed = new Set() } = {}) {
  const ns = res.nodes, by = Object.fromEntries(ns.map((n) => [n.id, n]));
  const xs = ns.map((n) => n.x), ys = ns.map((n) => n.y), minX = Math.min(...xs) - 30, minY = Math.min(...ys) - 30, W = Math.max(...xs) + NW + 30 - minX, Hh = Math.max(...ys) + NH + 30 - minY;
  let edges = "", dots = "";
  design.edges.forEach(([a, b, mode], i) => {
    const A = by[a], B = by[b]; if (!A || !B) return;
    const ax = A.x + NW / 2, ay = A.y + NH / 2, bx = B.x + NW / 2, by2 = B.y + NH / 2;
    const horiz = Math.abs(bx - ax) >= Math.abs(by2 - ay);
    const [sx, sy, tx, ty] = horiz ? [bx > ax ? A.x + NW : A.x, ay, bx > ax ? B.x : B.x + NW, by2] : [ax, by2 > ay ? A.y + NH : A.y, bx, by2 > ay ? B.y : B.y + NH];
    const d = horiz ? `M${sx},${sy} C${(sx + tx) / 2},${sy} ${(sx + tx) / 2},${ty} ${tx},${ty}` : `M${sx},${sy} C${sx},${(sy + ty) / 2} ${tx},${(sy + ty) / 2} ${tx},${ty}`;
    const hot = B.health === "critical";
    edges += `<path id="e${i}" class="edge ${mode === "async" ? "async" : ""} ${hot ? "hot" : ""}" d="${d}" marker-end="url(#arr)"/>`;
    const speed = Math.max(0.7, Math.min(3.2, 2.6 / (0.25 + Math.min(B.u, 2))));
    for (let k = 0; k < 3; k++) dots += `<circle class="flowdot ${B.health}"><animateMotion dur="${speed.toFixed(2)}s" begin="${(-k * speed / 3).toFixed(2)}s" repeatCount="indefinite" rotate="auto"><mpath href="#e${i}"/></animateMotion></circle>`;
  });
  const nodes = ns.map((n) => {
    const w = Math.min(1, n.u), ch = changed.has(n.id);
    return `<g class="node ${n.health}" transform="translate(${n.x},${n.y})"><title>${n.label}: ${fmtInt(n.loadM)} of ${fmtInt(n.cap)} /s</title>
      <rect class="card ${ch ? "changed" : ""}" width="${NW}" height="${NH}" rx="12"/>
      <text class="label" x="12" y="22">${n.label}</text><text class="tier" x="12" y="39">${n.tier}</text>
      <rect class="bar-bg" x="12" y="52" width="${NW - 24}" height="7" rx="3.5"/><rect class="bar" x="12" y="52" width="${(NW - 24) * w}" height="7" rx="3.5"/>
      <text class="pct" x="12" y="77">${fmtPct(n.u)}</text><text class="tier" x="${NW - 12}" y="77" text-anchor="end">${H[n.health]}${n.fixed ? " · drains" : ""}</text>
      ${ch ? `<g transform="translate(${NW - 74},-11)"><rect width="66" height="18" rx="9" fill="var(--primary)"/><text x="33" y="12.5" text-anchor="middle" fill="#fff" font-size="10" font-weight="800">CHANGED</text></g>` : ""}</g>`;
  }).join("");
  return `<svg viewBox="${minX} ${minY} ${W} ${Hh}" role="img"><defs><marker id="arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="oklch(0.7 0.01 70)"/></marker></defs>${edges}${dots}${nodes}</svg>`;
}
function statusbar(res, design) {
  const v = res.feasible ? `<span class="pill ok">✓ Feasible</span>` : `<span class="pill bad">✕ Infeasible</span>`;
  return `<div class="statusbar">${v}
    <span class="stat">Traffic <b>${fmtInt(res.target)}</b> /s</span>
    <span class="stat">Monthly cost <b>${fmtUsd(res.cost)}</b> of ${fmtUsd(design.budget)}</span>
    <span class="stat">Throughput ceiling <b>${fmtInt(res.ceiling)}</b> /s · limited by ${res.limiter?.label ?? "-"}</span>
    <span class="stat">Breaks at <b>${res.breakAt.toFixed(2)}×</b></span>
    <span class="stat">User path <b>${design.latencyMs} ms</b> base latency</span></div>`;
}
const counters = (root) => root.querySelectorAll("[data-count]").forEach((e) => { const to = +e.dataset.count, f = e.dataset.f, t0 = performance.now(); const step = (t) => { const k = Math.min(1, (t - t0) / 700), v = to * (1 - Math.pow(1 - k, 3)); e.textContent = f === "usd" ? fmtUsd(v) : f === "x" ? v.toFixed(2) + "×" : fmtInt(v); if (k < 1) requestAnimationFrame(step); }; requestAnimationFrame(step); });

// ---------------------------------------------------------------- sidebar + tabs
function sidebar() {
  $("#caseList").innerHTML = CASES.map((c) => {
    const d = c.build(S.params[c.id]), r = evaluate(d, c.surgeTarget), f = evaluate(c.build(S.params[c.id], allFixes(c), c.surgeTarget), c.surgeTarget);
    return `<button class="case-card ${c.id === S.caseId ? "active" : ""}" data-case="${c.id}"><div class="badge">${c.badge}</div><h3>${c.title}</h3><p>${c.tagline}</p>
      <div class="mini"><span class="pill ${r.feasible ? "ok" : "bad"}">Today at ${c.surgeTarget}×: ${r.feasible ? "holds" : "breaks"}</span><span class="pill ${f.feasible ? "ok" : "bad"}">Fixed: ${f.feasible ? "survives" : "still breaks"}</span></div></button>`;
  }).join("");
  document.querySelectorAll(".case-card").forEach((b) => (b.onclick = () => { S.caseId = b.dataset.case; S.m = 1; go(); }));
}
function tabs() {
  document.querySelectorAll(".tab").forEach((t) => { t.classList.toggle("active", t.dataset.tab === S.tab); t.onclick = () => { S.tab = t.dataset.tab; go(); }; });
  const a = $(`.tab[data-tab="${S.tab}"]`), ink = $(".tab-ink"); ink.style.left = a.offsetLeft + "px"; ink.style.width = a.offsetWidth + "px";
}
function go() { location.hash = `#/${S.caseId}/${S.tab}`; sidebar(); tabs(); render(); window.scrollTo({ top: 0, behavior: "smooth" }); }

// ---------------------------------------------------------------- PROBLEM
function problem(c) {
  const p = S.params[c.id];
  const v = el(`<div class="view">
    <div class="hero">
      <div class="card story"><div class="clock"><span class="big">${c.clock}</span><span class="sub">${c.clockSub}</span></div><h1>${c.title}</h1><p class="tag">${c.tagline}</p>${c.story.map((s) => `<p>${s}</p>`).join("")}</div>
      <div class="card est"><h2>Our guesstimate <small>move the sliders</small></h2><div id="sliders"></div><div class="derived" id="derived"></div></div>
    </div>
    <div class="anchors">${c.anchors.map((a) => `<div class="anchor"><div class="n">${a.k}</div><div class="t">${a.v}</div><a href="${a.src}" target="_blank" rel="noopener">${a.srcLabel} ↗</a></div>`).join("")}</div>
    <div class="section card"><h2>Today's architecture under the rush <small>sized for a normal day, then the crowd multiplies</small></h2>
      <div class="toolbar"><div class="seg" id="mseg">${[1, 1.2, 2, 3, 5].map((m) => `<button data-m="${m}">${m}×</button>`).join("")}</div>
        <input class="surge-range" id="mrange" type="range" min="1" max="5" step="0.05"><span class="mval" id="mval"></span><button class="btn primary" id="play">▶ Play the rush</button></div>
      <div id="sb"></div><div class="canvas-wrap" id="cv"></div><div id="banner"></div><div class="breaks" id="breaks"></div></div>
  </div>`);
  $("#main").replaceChildren(v);
  $("#sliders", v).innerHTML = c.params.map((q) => `<div class="slider"><label>${q.label}<span id="pv-${q.key}">${fmtParam(q, p[q.key])}</span></label><input type="range" min="${q.min}" max="${q.max}" step="${q.step}" value="${p[q.key]}" data-k="${q.key}"><div class="hint">${q.hint}</div></div>`).join("");
  const upd = () => {
    const d = c.build(p), r = evaluate(d, S.m);
    $("#derived", v).innerHTML = c.id === "irctc"
      ? `<div class="kpi"><div class="k">Requests a second</div><div class="v">${fmtInt(d.rps)}</div></div><div class="kpi"><div class="k">Booking writes a second</div><div class="v">${fmtInt(d.writes)}</div></div><div class="kpi"><div class="k">Attempts a minute</div><div class="v">${fmtInt(d.writes * 60)}</div></div><div class="kpi"><div class="k">vs record tickets/min</div><div class="v">31,814</div></div>`
      : `<div class="kpi"><div class="k">Deadline-night requests/s</div><div class="v">${fmtInt(d.deadlineRps)}</div></div><div class="kpi"><div class="k">Normal July evening</div><div class="v">${fmtInt(d.rps)}</div></div><div class="kpi"><div class="k">Returns submitted a second</div><div class="v">${fmtInt(d.submits * 3)}</div></div><div class="kpi"><div class="k">OTPs a second (deadline)</div><div class="v">${fmtInt(d.otp * 3)}</div></div>`;
    $("#mval", v).textContent = S.m.toFixed(2) + "×"; $("#mrange", v).value = S.m;
    v.querySelectorAll("#mseg button").forEach((b) => b.classList.toggle("on", Math.abs(+b.dataset.m - S.m) < 0.01));
    $("#sb", v).innerHTML = statusbar(r, d); $("#cv", v).innerHTML = canvas(d, r);
    const crit = r.nodes.filter((n) => n.health === "critical");
    $("#banner", v).innerHTML = crit.length ? `<div class="banner bad">✕ At ${S.m.toFixed(2)}× ${crit.length} component${crit.length > 1 ? "s are" : " is"} critical. It first breaks at ${r.breakAt.toFixed(2)}×: ${r.nodes.reduce((a, b) => (b.u > a.u ? b : a)).label} goes first.</div>` : `<div class="banner ok">✓ At ${S.m.toFixed(2)}× everything holds. Push the slider: it first breaks at ${r.breakAt.toFixed(2)}×.</div>`;
    $("#breaks", v).innerHTML = [...r.nodes].sort((a, b) => b.u - a.u).map((n) => `<div class="break"><span>${n.label}</span><span class="pill ${n.health}">${fmtPct(n.u)}</span></div>`).join("");
  };
  v.querySelectorAll("#sliders input").forEach((i) => (i.oninput = () => { p[i.dataset.k] = +i.value; $(`#pv-${i.dataset.k}`, v).textContent = fmtParam(c.params.find((q) => q.key === i.dataset.k), +i.value); upd(); sidebar(); }));
  v.querySelectorAll("#mseg button").forEach((b) => (b.onclick = () => { S.m = +b.dataset.m; upd(); }));
  $("#mrange", v).oninput = (e) => { S.m = +e.target.value; upd(); };
  $("#play", v).onclick = () => { const t0 = performance.now(), from = 1, to = c.surgeTarget; const tick = (t) => { const k = Math.min(1, (t - t0) / 4500); S.m = from + (to - from) * k; upd(); if (k < 1) requestAnimationFrame(tick); }; requestAnimationFrame(tick); };
  upd();
}

// ---------------------------------------------------------------- SOLUTION
function solution(c) {
  const p = S.params[c.id], fx = S.fixes[c.id];
  const v = el(`<div class="view"><div class="sol">
    <div><div class="card"><h2 style="margin:0 0 4px;font-size:16px">The redesign, one move at a time</h2><p class="note" style="margin:0 0 12px">Switch each change on and watch the engine rules re-run.</p><div id="fixes"></div>
      <div class="toolbar" style="margin-top:6px"><button class="btn primary" id="all">Apply all changes</button><button class="btn" id="none">Reset</button></div></div></div>
    <div><div class="toolbar"><b style="font-size:13px">Test it at</b><div class="seg" id="tseg">${[1, 2, 3, 5].map((m) => `<button data-m="${m}">${m}×</button>`).join("")}</div><span class="note">the ${c.id === "irctc" ? "festival rush" : "deadline night"} is ${c.surgeTarget}×</span></div>
      <div class="compare" id="cmp"></div><div id="sb"></div><div id="banner"></div></div>
  </div><div class="canvas-wrap" id="cv" style="margin-top:14px"></div></div>`);
  $("#main").replaceChildren(v);
  const upd = () => {
    const m = S.target[c.id], d0 = c.build(p, {}, m), r0 = evaluate(d0, m), d1 = c.build(p, fx, m), r1 = evaluate(d1, m);
    $("#fixes", v).innerHTML = c.fixes.map((f, i) => `<div class="fix ${fx[f.key] ? "on" : ""}" data-k="${f.key}"><div class="num">${i + 1}</div><div><h4>${f.title}</h4><p>${f.why}</p></div><div class="switch"></div></div>`).join("");
    v.querySelectorAll(".fix").forEach((e) => (e.onclick = () => { fx[e.dataset.k] = !fx[e.dataset.k]; upd(); sidebar(); }));
    v.querySelectorAll("#tseg button").forEach((b) => b.classList.toggle("on", +b.dataset.m === m));
    const crit = (r) => r.nodes.filter((n) => n.health === "critical").length;
    $("#cmp", v).innerHTML = [
      ["Verdict", r0.feasible ? "Feasible" : "Infeasible", r1.feasible ? "Feasible" : "Infeasible", null],
      ["Monthly cost", fmtUsd(r0.cost), null, ["usd", r1.cost]],
      ["Throughput ceiling /s", fmtInt(r0.ceiling), null, ["n", r1.ceiling]],
      ["Critical components", String(crit(r0)), String(crit(r1)), null],
    ].map(([k, b, a, cnt]) => `<div class="cmp"><div class="k">${k}</div><div class="row"><span class="before">${b}</span><span class="after" ${cnt ? `data-count="${cnt[1]}" data-f="${cnt[0]}"` : ""}>${a ?? ""}</span></div></div>`).join("");
    counters($("#cmp", v));
    const changed = new Set(d1.nodes.filter((n) => { const o = d0.nodes.find((x) => x.id === n.id); return !o || o.tier !== n.tier || o.label !== n.label || o.cap !== n.cap; }).map((n) => n.id));
    $("#sb", v).innerHTML = statusbar(r1, d1); $("#cv", v).innerHTML = canvas(d1, r1, { changed });
    $("#banner", v).innerHTML = r1.feasible ? `<div class="banner ok">✓ Survives ${m}× at ${fmtUsd(r1.cost)} a month, inside the ${fmtUsd(d1.budget)} budget. Every component stays under 95%.</div>` : `<div class="banner bad">✕ Still breaks at ${m}×: ${r1.limiter?.label} limits the ceiling to ${fmtInt(r1.ceiling)} /s. Switch on more changes.</div>`;
  };
  v.querySelectorAll("#tseg button").forEach((b) => (b.onclick = () => { S.target[c.id] = +b.dataset.m; upd(); }));
  $("#all", v).onclick = () => { Object.assign(fx, allFixes(c)); upd(); sidebar(); };
  $("#none", v).onclick = () => { for (const k in fx) delete fx[k]; upd(); sidebar(); };
  upd();
}

// ---------------------------------------------------------------- JUSTIFICATION
function justification(c) {
  const p = S.params[c.id], m = S.target[c.id], d0 = c.build(p, {}, m), r0 = evaluate(d0, m), fxAll = allFixes(c), d1 = c.build(p, fxAll, m), r1 = evaluate(d1, m);
  const colors = ["#a4532c", "#c9734a", "#e09b74", "#2f7d5b", "#5c9a7f", "#8bb8a2", "#6b5fa8", "#998fcb", "#c2b8e6", "#d4a62a"];
  const solo = c.fixes.filter((f) => f.key !== "size").map((f) => { const r = evaluate(c.build(p, { [f.key]: true, size: true }, m), m); return { f, r }; });
  const rows = d1.nodes.map((n) => { const a = r1.nodes.find((x) => x.id === n.id), b = r0.nodes.find((x) => x.id === n.id); return { n: a, b }; });
  const bar = (u, h) => `<div class="mbar"><i style="width:${Math.min(100, u * 100)}%;background:var(--${h === "critical" ? "bad" : h === "warning" ? "warn" : "ok"}-fg)"></i></div>`;
  const backlog = c.id === "itd" ? (() => { const sub = d1.submits * m, drain = d1.nodes.find((n) => n.id === "cpc").cap; const grow = Math.max(0, sub - drain); return `<div class="banner ok" style="font-weight:500">Queue maths: ${fmtInt(sub)} returns/s arrive, ${fmtInt(drain)}/s are processed. The backlog grows by ${fmtInt(grow * 3600)} an hour at the peak and clears in about ${(grow * 3600 / Math.max(1, drain) / 3600).toFixed(1)} h after it, while every filer already holds an acknowledgement number.</div>`; })() : "";
  const v = el(`<div class="view">
    <div class="grid2">
      <div class="card section"><h2>1 · Show the maths <small>from your slider values</small></h2><table><tr><th>Step</th><th>Calculation</th><th>Why</th></tr>${c.maths(p).map(([a, b, w]) => `<tr><td><b>${a}</b></td><td class="mono">${b}</td><td class="note">${w}</td></tr>`).join("")}</table></div>
      <div class="card section"><h2>2 · The rules <small>the same ones SystemCraft's engine uses</small></h2>
        <table><tr><td><b>Utilisation</b></td><td class="mono">load ÷ (capacity per replica × replicas)</td></tr>
        <tr><td><b>Health</b></td><td>Healthy under 70%, warning from 70%, critical from 95%</td></tr>
        <tr><td><b>Ceiling</b></td><td>The traffic at which the first component reaches 100%</td></tr>
        <tr><td><b>Survive sizing</b></td><td class="mono">replicas = ⌈ load at the surge ÷ (capacity × 0.95) ⌉</td></tr>
        <tr><td><b>Cost</b></td><td class="mono">replicas × monthly price, + usage × price per million</td></tr>
        <tr><td><b>Prices</b></td><td>Organiser's AWS price chart (chart-2026-12): compute.large $144.16, lb.large $133.225, cache.large $127.90, sql.large $246.01 a month; NoSQL $0.625 per million writes</td></tr></table></div>
    </div>
    <div class="card section"><h2>3 · Component by component at ${m}× <small>today's design → the redesign</small></h2>
      <table><tr><th>Component</th><th>Redesign</th><th class="num">Load /s</th><th class="num">Capacity /s</th><th>Today</th><th>Redesign</th></tr>
      ${rows.map(({ n, b }) => `<tr><td><b>${n.label}</b></td><td class="note">${n.tier}</td><td class="num">${fmtInt(n.loadM)}</td><td class="num">${fmtInt(n.cap)}</td><td>${b ? `<span class="pill ${b.health}">${fmtPct(b.u)}</span>` : `<span class="pill neutral">new</span>`}</td><td><div style="display:flex;gap:8px;align-items:center">${bar(n.u, n.health)}<span class="pill ${n.health}">${fmtPct(n.u)}</span></div></td></tr>`).join("")}</table>${backlog}</div>
    <div class="grid2">
      <div class="card section"><h2>4 · What each change buys <small>alone, with the tiers sized for ${m}×</small></h2><div class="why">
        ${solo.map(({ f, r }, i) => `<div class="w"><div class="num">${i + 1}</div><div><b>${f.title}</b><div class="note">ceiling ${fmtInt(r.ceiling)} /s · limited by ${r.limiter?.label}</div></div><span class="pill ${r.feasible ? "ok" : "bad"}">${r.feasible ? "enough" : "not enough"}</span></div>`).join("")}
        <div class="w"><div class="num">✓</div><div><b>All changes together</b><div class="note">ceiling ${fmtInt(r1.ceiling)} /s · ${fmtUsd(r1.cost)} a month</div></div><span class="pill ${r1.feasible ? "ok" : "bad"}">${r1.feasible ? "survives" : "breaks"}</span></div></div>
        <p class="note">${solo.filter((x) => x.r.feasible).length === 0 ? "No single change is enough: the design fails in several places at once. That is why adding servers alone never fixes a surge." : `Change ${solo.findIndex((x) => x.r.feasible) + 1} plus sizing is the minimum that survives; the other changes buy shorter waits for users, lower cost or headroom.`}</p></div>
      <div class="card section"><h2>5 · Where the money goes <small>redesign, ${fmtUsd(r1.cost)} a month</small></h2>
        <div class="stack">${d1.costLines.map((l, i) => `<i title="${l.label}: ${fmtUsd(l.usd)}" style="width:${(100 * l.usd) / r1.cost}%;background:${colors[i % colors.length]}"></i>`).join("")}</div>
        <table>${d1.costLines.map((l, i) => `<tr><td><span class="dot" style="background:${colors[i % colors.length]}"></span>${l.label}</td><td class="mono note">${l.f}</td><td class="num"><b>${fmtUsd(l.usd)}</b></td></tr>`).join("")}<tr><td><b>Total</b></td><td></td><td class="num"><b>${fmtUsd(r1.cost)}</b></td></tr></table>
        <p class="note">Usage lines are priced at the normal-day rate; capacity is sized for the surge, as SystemCraft's engine does.</p></div>
    </div>
    <div class="card section"><h2>6 · Sources and honest limits</h2><div class="grid2"><div>${c.anchors.map((a) => `<p class="note">• <b>${a.k}</b> ${a.v}: <a href="${a.src}" target="_blank" rel="noopener">${a.srcLabel}</a></p>`).join("")}</div>
      <div><p class="note">• Traffic figures are our guesstimates for ${c.short}, anchored on the public numbers on the left. Move the sliders to test your own.</p>
      <p class="note">• This page is a teaching calculator of SystemCraft's rules: same capacities, thresholds and chart prices, simplified to one load per component. In the product, the deterministic engine computes every number and the AI only explains them.</p>
      <p class="note">• Not modelled: bots and captchas, login storms, region failures, seat-level contention, the real vendors' contracts.</p></div></div></div>
  </div>`);
  $("#main").replaceChildren(v);
}

function render() { const c = cur(); ({ problem, solution, justification })[S.tab](c); }
window.addEventListener("resize", tabs);
go();
