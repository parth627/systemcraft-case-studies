// A teaching version of SystemCraft's engine rules, computed in the browser. No server, no AI, no database.
// Same capacities and prices as the organiser's chart used by the product (snapshot chart-2026-12).
export const HOURS = 730, SEC_PER_MONTH = 2_628_000;
export const TIERS = {
  "lb.large": { cap: 20000, usd: 133.225, label: "lb.large" },
  "compute.small": { cap: 250, usd: 36.04, label: "compute.small" },
  "compute.medium": { cap: 500, usd: 72.08, label: "compute.medium" },
  "compute.large": { cap: 1000, usd: 144.16, label: "compute.large" },
  "cache.large": { cap: 60000, usd: 127.9, label: "cache.large" },
  "broker.medium": { cap: 10000, usd: 148.92, label: "broker.medium" },
  "broker.large": { cap: 20000, usd: 297.84, label: "broker.large" },
  "worker": { cap: 500, usd: 72.08, label: "worker" },
  "sql.large": { cap: 3000, usd: 246.01, replicaUsd: 122.64, label: "sql.large" },
};
export const USAGE = { nosqlWritePerM: 0.625, nosqlReadPerM: 0.125, nosqlStorageGB: 0.25, sqlStorageGB: 0.115, queuePerM: 0.4 };
export const HEALTH = (u) => (u >= 0.95 ? "critical" : u >= 0.7 ? "warning" : "healthy");
export const fmtUsd = (x) => "$" + x.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const fmtInt = (x) => Math.round(x).toLocaleString("en-IN");
export const fmtPct = (u) => (u * 100).toFixed(u >= 10 ? 0 : 1) + "%";

/** Evaluate a design: nodes carry `cap` (requests/s) and `load` (requests/s at multiplier m); cost from tiers and usage. */
export function evaluate(design, m) {
  const nodes = design.nodes.map((n) => {
    const load = n.load * (n.fixed ? 1 : m);
    const u = n.cap > 0 ? load / n.cap : 0;
    return { ...n, loadM: load, u, health: HEALTH(u) };
  });
  const target = design.rps * m;
  // throughput ceiling: the first node to hit 100% as traffic grows (fixed-load nodes do not grow)
  let ceiling = Infinity, limiter = null;
  for (const n of nodes) if (!n.fixed && n.load > 0) { const c = (n.cap / n.load) * design.rps; if (c < ceiling) { ceiling = c; limiter = n; } }
  const cost = design.costLines.reduce((s, l) => s + l.usd, 0);
  const breakAt = Math.min(...nodes.filter((n) => !n.fixed && n.load > 0).map((n) => (0.95 * n.cap) / n.load));
  const feasible = ceiling >= target && nodes.every((n) => n.u < 1) && cost <= design.budget;
  return { nodes, target, ceiling, limiter, cost, breakAt, feasible };
}
/** Cheapest replica count that keeps a node at or under 95% (SystemCraft's survive rule). */
export const surviveReplicas = (load, perReplica) => Math.max(1, Math.ceil(load / (perReplica * 0.95)));
