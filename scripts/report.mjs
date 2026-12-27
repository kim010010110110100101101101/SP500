import { readFileSync } from 'node:fs';
import { simulate } from '../docs/assets/engine.js';
const { rows } = JSON.parse(readFileSync('docs/data/spy.json'));
const run = simulate(rows, { months: Number(process.argv[2] ?? 120) });
console.log(run.start, run.end, run.close, run.months);
console.table(
  run.results.map((r) => ({
    name: r.name,
    orders: r.buys,
    cost: Math.round(r.cost),
    value: r.value.toFixed(2),
    profit: r.profit.toFixed(2),
    roi: r.roi == null ? null : (r.roi * 100).toFixed(2),
    xirr: r.rate == null ? null : (r.rate * 100).toFixed(2),
    matched: r.matched?.toFixed(2),
  })),
);
