import { TIERS, USAGE, SEC_PER_MONTH, surviveReplicas } from "./model.js";
const T = TIERS;
const node = (o) => ({ fixed: false, ...o });
const perM = (rps) => (rps * SEC_PER_MONTH) / 1e6;

// =====================================================================================================================
// IRCTC Tatkal at 10 AM
// =====================================================================================================================
const irctc = {
  id: "irctc", short: "IRCTC Tatkal", title: "IRCTC Tatkal at 10:00 AM", badge: "Railways",
  clock: "10:00", clockSub: "AM · AC Tatkal opens",
  tagline: "Lakhs of people press refresh in the same second. Can one booking system take it?",
  story: [
    "Every morning at 10:00, AC Tatkal booking opens for tomorrow's trains. The quota is small, the demand is huge, and almost everyone arrives in the same few seconds.",
    "Most of them are not booking yet: they are refreshing seat availability. A small share reach the booking step, and every booking needs a payment from a bank.",
    "On a festival day the crowd is a multiple of a normal morning. The question every architect should answer before 10:00, not after: where does the design break, and what would it cost to survive?",
  ],
  params: [
    { key: "users", label: "People on the site at 10:00", min: 100000, max: 1500000, step: 50000, value: 500000, fmt: "lakh", hint: "our guesstimate: 5 lakh" },
    { key: "refresh", label: "Seconds between refreshes", min: 1, max: 10, step: 0.5, value: 3, fmt: "s", hint: "people refresh every 2 to 5 s" },
    { key: "read", label: "Share that only reads", min: 90, max: 99.8, step: 0.1, value: 98.5, fmt: "%", hint: "availability checks, not bookings" },
  ],
  budget: 120000, surgeTarget: 3,
  anchors: [
    { k: "31,814", v: "tickets booked in one minute, IRCTC's record (22 May 2025)", src: "https://pib.gov.in/PressReleasePage.aspx?PRID=2133796", srcLabel: "PIB, Ministry of Railways" },
    { k: "13 lakh", v: "tickets booked on a typical day", src: "https://www.newslaundry.com/2016/01/20/from-29-tickets-booked-in-a-day-to-13-lakh-tickets-a-day-irctc-has-come-a-long-way", srcLabel: "Newslaundry" },
    { k: "62%", v: "of AC Tatkal tickets gone in the first 10 minutes", src: "https://www.freepressjournal.in/mumbai/irctc-tatkal-booking-trends-62-ac-tickets-sold-in-10-minutes-aadhaar-verification-to-be-mandatory-soon", srcLabel: "Free Press Journal" },
    { k: "3 lakh", v: "concurrent connections the platform was upgraded to handle (2015)", src: "https://www.businessinsider.in/getting-tatkal-tickets-on-irctc-would-no-longer-be-a-tough-fight-this-summer-heres-why/amp_articleshow/47555632.cms", srcLabel: "Business Insider" },
  ],
  fixes: [
    { key: "nosql", title: "Seat inventory on a NoSQL table built for writes", why: "One relational primary takes about 3,000 writes a second. Bookings are writes, and read replicas cannot add write capacity." },
    { key: "async", title: "Payment after the booking queue", why: "The bank's 350 ms leaves the user's path, so a slow bank cannot stall the website; retries wait in the queue." },
    { key: "paylimit", title: "Payment gateway limit 5,000 → 10,000 a second", why: "Agree a higher limit with the payment aggregator, or add a second one. Every booking needs one payment." },
    { key: "size", title: "Size every tier for the festival rush", why: "SystemCraft's survive rule: the fewest replicas that keep each component at or under 95% at the target surge." },
  ],
  build(p, fx = {}, m = 1) {
    const rps = p.users / p.refresh, readShare = p.read / 100, reads = rps * readShare, writes = rps - reads, missReads = reads * 0.03;
    const R = (base, load, cap) => (fx.size ? surviveReplicas(load * m, cap) : base);
    const lbR = R(10, rps, 20000), webR = R(230, rps, 1000), cacheR = R(4, rps, 60000), bookR = R(6, writes, 1000), wkR = R(8, writes, 500);
    const broker = fx.size && writes * m > 0.95 * 10000 ? "broker.large" : "broker.medium";
    const payCap = fx.paylimit ? 10000 : 5000;
    const nodes = [
      node({ id: "lb", label: "Edge load balancers", kind: "lb", tier: `${lbR} × lb.large`, cap: lbR * 20000, load: rps, x: 70, y: 150 }),
      node({ id: "web", label: "Browse and seat-check", kind: "compute", tier: `${webR} × compute.large`, cap: webR * 1000, load: rps, x: 300, y: 150 }),
      node({ id: "cache", label: "Train and seat cache", kind: "cache", tier: `${cacheR} × cache.large · 97% hits`, cap: cacheR * 60000, load: rps, x: 530, y: 60 }),
      node({ id: "book", label: "Booking service", kind: "compute", tier: `${bookR} × compute.large`, cap: bookR * 1000, load: writes, x: 300, y: 330 }),
      node({ id: "q", label: "Booking queue", kind: "broker", tier: `1 × ${broker}`, cap: T[broker].cap, load: writes, x: 530, y: 330 }),
      node({ id: "worker", label: "Booking worker", kind: "worker", tier: `${wkR} × worker`, cap: wkR * 500, load: writes, x: 760, y: 330 }),
      fx.nosql
        ? node({ id: "db", label: "Seat inventory (NoSQL)", kind: "nosql", tier: "on-demand · 40,000 writes/s", cap: 40000, load: writes, x: 760, y: 150 })
        : node({ id: "db", label: "Bookings database", kind: "sql", tier: "sql.large + 6 read replicas", cap: 3000, load: writes, x: 760, y: 150 }),
      node({ id: "pay", label: "Payment gateway (bank)", kind: "external", tier: `limit ${payCap.toLocaleString("en-IN")}/s · 350 ms`, cap: payCap, load: writes, x: fx.async ? 990 : 530, y: fx.async ? 330 : 480 }),
    ];
    const edges = [["lb", "web"], ["web", "cache"], ["web", "db"], ["web", "book"], ["book", "q", "async"], ["q", "worker", "async"], ["worker", "db"], fx.async ? ["worker", "pay"] : ["book", "pay"]];
    const costLines = [
      { label: "Load balancers", usd: lbR * 133.225, f: `${lbR} × $133.225` },
      { label: "Web servers", usd: webR * 144.16, f: `${webR} × $144.16` },
      { label: "Cache", usd: cacheR * 127.9, f: `${cacheR} × $127.90` },
      { label: "Booking service", usd: bookR * 144.16, f: `${bookR} × $144.16` },
      { label: "Booking queue", usd: T[broker].usd, f: `1 × $${T[broker].usd}` },
      { label: "Booking workers", usd: wkR * 72.08, f: `${wkR} × $72.08` },
      ...(fx.nosql
        ? [{ label: "NoSQL writes", usd: perM(writes) * USAGE.nosqlWritePerM, f: `${Math.round(perM(writes)).toLocaleString("en-US")}M writes × $0.625` },
           { label: "NoSQL reads (cache misses)", usd: perM(missReads) * USAGE.nosqlReadPerM, f: `${Math.round(perM(missReads)).toLocaleString("en-US")}M reads × $0.125` },
           { label: "NoSQL storage", usd: 2000 * USAGE.nosqlStorageGB, f: "2,000 GB × $0.25" }]
        : [{ label: "Database (primary + 6 replicas)", usd: 246.01 + 6 * 122.64, f: "$246.01 + 6 × $122.64" },
           { label: "Database storage", usd: 2000 * USAGE.sqlStorageGB * 7, f: "2,000 GB × $0.115 × 7 copies" }]),
    ];
    const latency = 1 + 20 + 1 + 5 + (fx.async ? 0 : 20 + 350);
    return { rps, reads, writes, budget: this.budget, nodes, edges, costLines, latencyMs: latency, unit: "requests/s" };
  },
  maths(p) {
    const rps = p.users / p.refresh, w = rps * (1 - p.read / 100);
    return [
      ["People refreshing", `${(p.users / 1e5).toFixed(1)} lakh`, "our guesstimate for 10:00 AM"],
      ["Requests a second", `${(p.users / 1e5).toFixed(1)} lakh ÷ ${p.refresh} s = ${Math.round(rps).toLocaleString("en-IN")}`, "everyone refreshes once per interval"],
      ["Booking writes a second", `${Math.round(rps).toLocaleString("en-IN")} × ${(100 - p.read).toFixed(1)}% = ${Math.round(w).toLocaleString("en-IN")}`, "seat holds, bookings, payment calls"],
      ["Reality check", `${Math.round(w).toLocaleString("en-IN")}/s ≈ ${Math.round(w * 60).toLocaleString("en-IN")} attempts a minute`, "vs 31,814 tickets in IRCTC's record minute: most attempts fail or retry"],
      ["One SQL primary", "≈ 3,000 writes/s (sql.large)", `${Math.round(w).toLocaleString("en-IN")} ÷ 3,000 = ${(w / 3000 * 100).toFixed(0)}% busy on a normal morning`],
    ];
  },
};

// =====================================================================================================================
// Income Tax e-filing, the last night before the deadline
// =====================================================================================================================
const itd = {
  id: "itd", short: "Income Tax e-filing", title: "Income Tax e-filing on 31 July", badge: "Income Tax Department",
  clock: "23:00", clockSub: "31 July · the last hour to file",
  tagline: "Crores of returns, one deadline, and everyone files in the last few hours.",
  story: [
    "Every year crores of people file income-tax returns, and a large share wait for the last day. On 31 July 2024 alone, 69.92 lakh returns were filed; the busiest hour on the portal has crossed 5 lakh returns.",
    "Filing is not one request. A filer logs in with an OTP, pulls pre-filled data (salary, interest, TDS), edits schedules that autosave, validates, submits and e-verifies with another OTP.",
    "The architecture must survive the last evening, when the crowd is a multiple of a normal July evening, and stay affordable on every other day of the year.",
  ],
  params: [
    { key: "filings", label: "Returns filed in the peak hour", min: 100000, max: 900000, step: 10000, value: 517000, fmt: "lakh", hint: "record: 5.17 lakh (31 July 2022)" },
    { key: "calls", label: "Requests per filing session", min: 50, max: 300, step: 10, value: 150, fmt: "", hint: "login, prefill, autosave, validate, submit, e-verify" },
    { key: "minutes", label: "Minutes per filing session", min: 10, max: 60, step: 1, value: 25, fmt: "min", hint: "a salaried ITR-1 takes 15 to 30 min" },
    { key: "others", label: "Other visitors per filer", min: 0, max: 3, step: 0.1, value: 1, fmt: "×", hint: "status checks, AIS downloads, refunds" },
  ],
  budget: 60000, surgeTarget: 3,
  anchors: [
    { k: "5.17 lakh", v: "returns filed in the busiest hour (31 July 2022, the portal's record hour)", src: "https://www.business-standard.com/article/pf/58-3-mn-income-tax-returns-filed-for-fy22-7-2-mn-on-last-day-i-t-dept-122080101214_1.html", srcLabel: "Business Standard / CBDT" },
    { k: "69.92 lakh", v: "returns filed on 31 July 2024, a single-day record at the time", src: "https://pib.gov.in/PressReleasePage.aspx?PRID=2040669", srcLabel: "PIB, Ministry of Finance" },
    { k: "7.28 crore", v: "returns filed for AY 2024-25 by the 31 July deadline", src: "https://www.businesstoday.in/personal-finance/tax/story/itr-2024-over-728-crore-tax-returns-filed-till-july-31-527-crore-opted-for-new-tax-regime-439896-2024-08-02", srcLabel: "Business Today" },
    { k: "30 days", v: "to e-verify a return after filing: OTP load need not peak at midnight", src: "https://www.incometax.gov.in/iec/foportal/help/how-to-e-verify-return", srcLabel: "Income Tax e-filing portal" },
  ],
  fixes: [
    { key: "nosql", title: "Draft autosaves on a key-value store", why: "Every schedule edit autosaves. Drafts are per-PAN documents: a NoSQL table takes 40,000 writes/s, a relational primary about 3,000." },
    { key: "cache", title: "Pre-filled data computed the night before", why: "Salary, TDS and interest change rarely. Precompute each PAN's prefill into a cache: 90% of prefill reads never reach the data warehouse." },
    { key: "async", title: "Submit → acknowledgement now, processing via a queue", why: "Issue the acknowledgement number at once; validation and processing drain from a queue overnight instead of blocking the filer." },
    { key: "otp", title: "Second SMS provider + 'e-verify within 30 days' nudge", why: "OTP limit 1,000 → 2,000 a second, and fewer people e-verify in the same minute they submit." },
    { key: "size", title: "Size every tier for the deadline night", why: "SystemCraft's survive rule: the fewest replicas that keep each component at or under 95% at the target surge." },
  ],
  build(p, fx = {}, m = 1) {
    const filersPerSec = p.filings / 3600, concurrent = filersPerSec * p.minutes * 60;
    const perFilerRps = p.calls / (p.minutes * 60), rps = concurrent * perFilerRps * (1 + p.others), base = rps / 3; // a normal July evening = a third of the deadline peak
    const R = (b, load, cap) => (fx.size ? surviveReplicas(load * m, cap) : b);
    const writes = base * 0.15, prefill = base * 0.3, submits = filersPerSec / 3, otp = base * 0.015;
    const prefillMiss = prefill * (fx.cache ? 0.1 : 1);
    const lbR = R(2, base, 20000), webR = R(24, base, 1000), preR = R(8, prefill, 1000), cacheR = fx.cache ? R(2, prefill, 60000) : 0;
    const aisCap = 3000 * 5; // primary + 4 read replicas serving prefill reads
    const cpcPer = 10; // returns validated per second per compute.large (heavy schema + rule checks)
    const cpcR = fx.async ? 6 : R(6, submits, cpcPer);
    const otpCap = fx.otp ? 2000 : 1000;
    const nodes = [
      node({ id: "lb", label: "Edge load balancers", kind: "lb", tier: `${lbR} × lb.large`, cap: lbR * 20000, load: base, x: 70, y: 170 }),
      node({ id: "web", label: "e-Filing web and API", kind: "compute", tier: `${webR} × compute.large`, cap: webR * 1000, load: base, x: 300, y: 170 }),
      node({ id: "otp", label: "OTP via SMS (telecom)", kind: "external", tier: `limit ${otpCap.toLocaleString("en-IN")}/s`, cap: otpCap, load: otp, x: 300, y: 20 }),
      node({ id: "prefill", label: "Prefill service", kind: "compute", tier: `${preR} × compute.large`, cap: preR * 1000, load: prefill, x: 530, y: 40 }),
      ...(fx.cache ? [node({ id: "pcache", label: "Prefill cache (per PAN)", kind: "cache", tier: `${cacheR} × cache.large · 90% hits`, cap: cacheR * 60000, load: prefill, x: 760, y: 0 })] : []),
      node({ id: "ais", label: "AIS / TDS data warehouse", kind: "sql", tier: "sql.large + 4 read replicas", cap: aisCap, load: prefillMiss, x: 990, y: 40 }),
      fx.nosql
        ? node({ id: "drafts", label: "Return drafts (key-value)", kind: "nosql", tier: "on-demand · 40,000 writes/s", cap: 40000, load: writes, x: 760, y: 190 })
        : node({ id: "drafts", label: "Returns database", kind: "sql", tier: "sql.large + 2 read replicas", cap: 3000, load: writes, x: 760, y: 190 }),
      ...(fx.async ? [node({ id: "q", label: "Submission queue", kind: "broker", tier: "1 × broker.medium", cap: 10000, load: submits, x: 530, y: 340 })] : []),
      node({ id: "cpc", label: fx.async ? "Processing workers (CPC)" : "Validation and processing", kind: "compute", tier: `${cpcR} × compute.large · ${cpcPer}/s each`, cap: cpcR * cpcPer, load: fx.async ? Math.min(submits, cpcR * cpcPer * 0.6) : submits, fixed: !!fx.async, x: fx.async ? 760 : 530, y: 340 }),
    ];
    const edges = [["lb", "web"], ["web", "otp"], ["web", "prefill"], ...(fx.cache ? [["prefill", "pcache"], ["pcache", "ais"]] : [["prefill", "ais"]]), ["web", "drafts"], ...(fx.async ? [["web", "q", "async"], ["q", "cpc", "async"]] : [["web", "cpc"]]), ["cpc", "drafts"]];
    const costLines = [
      { label: "Load balancers", usd: lbR * 133.225, f: `${lbR} × $133.225` },
      { label: "Web and API servers", usd: webR * 144.16, f: `${webR} × $144.16` },
      { label: "Prefill service", usd: preR * 144.16, f: `${preR} × $144.16` },
      ...(fx.cache ? [{ label: "Prefill cache", usd: cacheR * 127.9, f: `${cacheR} × $127.90` }] : []),
      { label: "AIS data warehouse", usd: 246.01 + 4 * 122.64 + 4000 * USAGE.sqlStorageGB * 5, f: "$246.01 + 4 × $122.64 + 4,000 GB × $0.115 × 5" },
      ...(fx.nosql
        ? [{ label: "Draft writes (key-value)", usd: perM(writes) * USAGE.nosqlWritePerM, f: `${Math.round(perM(writes)).toLocaleString("en-US")}M writes × $0.625` }, { label: "Draft storage", usd: 3000 * USAGE.nosqlStorageGB, f: "3,000 GB × $0.25" }]
        : [{ label: "Returns database", usd: 246.01 + 2 * 122.64 + 3000 * USAGE.sqlStorageGB * 3, f: "$246.01 + 2 × $122.64 + 3,000 GB × $0.115 × 3" }]),
      ...(fx.async ? [{ label: "Submission queue", usd: 148.92, f: "1 × $148.92" }] : []),
      { label: "Validation / processing", usd: cpcR * 144.16, f: `${cpcR} × $144.16` },
    ];
    const latency = 1 + 20 + (fx.cache ? 1 + 20 : 20 + 5) + 5 + (fx.async ? 5 : 20 + 2000);
    return { rps: base, writes, submits, otp, budget: this.budget, nodes, edges, costLines, latencyMs: latency, unit: "requests/s", deadlineRps: rps };
  },
  maths(p) {
    const fps = p.filings / 3600, conc = fps * p.minutes * 60, per = p.calls / (p.minutes * 60), rps = conc * per * (1 + p.others);
    return [
      ["Returns a second", `${(p.filings / 1e5).toFixed(2)} lakh ÷ 3,600 s = ${fps.toFixed(0)}`, "peak hour on deadline day"],
      ["People filing at once", `${fps.toFixed(0)}/s × ${p.minutes} min × 60 = ${Math.round(conc).toLocaleString("en-IN")}`, "Little's law: arrivals × time in system"],
      ["Requests per filer per second", `${p.calls} ÷ (${p.minutes} × 60 s) = ${per.toFixed(3)}`, "spread over the session"],
      ["Deadline-night requests a second", `${Math.round(conc).toLocaleString("en-IN")} × ${per.toFixed(3)} × (1 + ${p.others}) = ${Math.round(rps).toLocaleString("en-IN")}`, "filers plus status checks, downloads, refunds"],
      ["A normal July evening", `${Math.round(rps).toLocaleString("en-IN")} ÷ 3 = ${Math.round(rps / 3).toLocaleString("en-IN")}`, "the design is sized for this; the deadline is the 3× surge"],
    ];
  },
};

export const CASES = [irctc, itd];
