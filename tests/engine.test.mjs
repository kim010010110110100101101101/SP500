import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { defaults, simulate, xirr, monthIndex, monthlyOverdue } from '../docs/assets/engine.js';
import { validate, normalize } from '../scripts/refresh.mjs';

const data = JSON.parse(readFileSync('docs/data/spy.json'));
const byId = (rows, params) => Object.fromEntries(simulate(rows, params).results.map((s) => [s.id, s]));
const close = (date, c) => [date, c, c, c, c, 0];
const near = (a, b, tol = 1e-7) => assert.ok(Math.abs(a - b) < tol, a + ' ≠ ' + b);

test('monthly freshness permits weekends and a first-day release window across years', () => {
  assert.equal(monthlyOverdue('2026-11-30', new Date('2027-01-01T01:37Z')), false);
  assert.equal(monthlyOverdue('2026-11-30', new Date('2027-01-01T06:01Z')), true);
  assert.equal(monthlyOverdue('2026-12-31', new Date('2027-01-31T22:00Z')), false);
  assert.equal(monthlyOverdue('2026-05-29', new Date('2026-06-20T09:00Z')), false);
  assert.throws(() => validate({ ...data, symbol: 'OTHER' }));
});

test('scheduled refresh closes at the UTC month boundary; manual refresh retains later sessions', () => {
  const prices = [100, 102];
  const payload = {
    chart: {
      result: [
        {
          meta: { symbol: 'SPY', currency: 'USD', dataGranularity: '1d' },
          timestamp: ['2026-12-31T14:30Z', '2027-01-04T14:30Z'].map((t) => Date.parse(t) / 1000),
          indicators: { quote: [{ open: prices, high: prices, low: prices, close: prices }] },
        },
      ],
    },
  };
  const scheduled = new Date('2027-01-01T01:37Z');
  const delayed = new Date('2027-01-04T22:00Z');
  assert.equal(normalize(payload, scheduled, true).rows.at(-1)[0], '2026-12-31');
  assert.equal(normalize(payload, delayed, true).rows.at(-1)[0], '2026-12-31');
  assert.equal(normalize(payload, delayed).rows.at(-1)[0], '2027-01-04');
});

test('historical data is daily, ordered and complete across calendar months', () => {
  validate(data);
  const months = new Set(data.rows.map((r) => r[0].slice(0, 7)));
  assert.equal(months.size, monthIndex(data.rows.at(-1)[0]) - monthIndex(data.rows[0][0]) + 1);
  assert.throws(() => validate({ ...data, rows: data.rows.slice(0, -1) }, data));
  const bad = data.rows.slice();
  bad[200] = bad[199];
  assert.throws(() => validate({ ...data, rows: bad }));
});

test('US regular session is excluded until 16:30 New York time', () => {
  const q = { open: [100], high: [102], close: [101], low: [99] };
  const payload = {
    chart: {
      result: [
        {
          meta: { symbol: 'SPY', currency: 'USD', dataGranularity: '1d' },
          timestamp: [Date.parse('2025-07-01T13:30Z') / 1000],
          indicators: { quote: [q] },
        },
      ],
    },
  };
  assert.equal(normalize(payload, new Date('2025-07-01T20:29Z')).rows.length, 0);
  assert.equal(normalize(payload, new Date('2025-07-01T20:30Z')).rows.length, 1);
});

test('all monthly orders use the first occurrence of the highest intraday price', () => {
  const rows = [
    ['2020-01-02', 80, 100, 79, 99, 0],
    ['2020-01-03', 90, 125, 87, 90, 0],
    ['2020-01-06', 95, 125, 90, 100, 0],
  ];
  const r = byId(rows);
  assert.equal(r.high.log[0].date, '2020-01-03');
  near(r.high.value, 800);
  near(r.high.roi, -0.2);
  assert.equal(Object.keys(r).length, 8);
  for (const strategy of Object.values(r)) {
    const order = strategy.log.find((o) => o.kind === '定投');
    assert.equal(order.date, '2020-01-03');
    assert.equal(order.price, 125);
  }
});

test('both variable plans use the previous close and warm up before the chosen window', () => {
  const rows = [100, 80, 120, 120, 60].map((v, i) => close('2022-0' + (i + 1) + '-01', v));
  const p = { maDays: 2, band: 10, tilt: 50 };
  const r = byId(rows, p);
  for (const id of ['ma', 'change']) {
    assert.deepEqual(
      r[id].log.map((o) => o.amount),
      [1000, 1000, 1500, 500, 1000],
    );
    const late = byId(rows, { ...p, months: 3 })[id];
    assert.deepEqual(
      late.log.map((o) => o.amount),
      [1500, 500, 1000],
    );
  }
  const alt = byId(rows, { ...p, band: 15, tilt: 100 });
  assert.deepEqual(
    alt.ma.log.map((o) => o.amount),
    [1000, 1000, 1000, 0, 1000],
  );
  assert.deepEqual(
    alt.change.log.map((o) => o.amount),
    [1000, 1000, 2000, 0, 1000],
  );
  assert.equal(alt.change.skipped, 1);
  const noBuy = byId(rows, { ...p, tilt: 100, start: '2022-04', end: '2022-04' }).ma;
  assert.equal(noBuy.matched, null);
  assert.equal(noBuy.roi, null);
});

test('value averaging uses previous month-end wealth, skips excess, caps shortfalls and never sells', () => {
  const rows = [100, 300, 20, 15].map((v, i) => close('2021-0' + (i + 1) + '-01', v));
  const plan = byId(rows, { targetGrowth: 0, cap: 2 }).value;
  assert.deepEqual(
    plan.log.map((o) => o.amount),
    [1000, 1000, 0, 2000],
  );
  assert.equal(plan.skipped, 1);
  assert.equal(plan.buys, 3);
  const reinvest = byId(rows, { targetGrowth: 8 }).value;
  near(reinvest.log[1].amount, 1000 * 1.08 ** (1 / 12));
  const ex = [close('2021-01-04', 100), ['2021-02-01', 100, 100, 100, 100, 2], close('2021-03-01', 100)];
  near(byId(ex, { targetGrowth: 0, reinvest: false }).value.log[2].amount, 980);
});

test('contribution increase compounds after every 12 months from any starting month', () => {
  const r = byId(data.rows, { start: '2019-07', end: '2021-07', raise: 10 });
  near(r.growth.log[11].amount, 1000);
  near(r.growth.log[12].amount, 1100);
  near(r.growth.log[24].amount, 1210);
  near(byId(data.rows, { raise: 0 }).growth.matched, 0);
});

test('matched difference equals an independent equal-monthly contribution replay', () => {
  for (const reinvest of [false, true]) {
    const p = { months: 60, reinvest };
    const r = byId(data.rows, p);
    for (const s of Object.values(r)) {
      const flat = byId(data.rows, { ...p, amount: s.cost / 60 }).high;
      near(s.matched, s.value - flat.value, 0.005);
    }
    near(r.extra.matched, r.extra.value - r.even.value);
  }
});

test('ex-date purchases receive no dividend, old holdings reinvest at close or retain cash', () => {
  const rows = [close('2021-01-04', 100), ['2021-02-01', 100, 100, 100, 100, 2], close('2021-03-01', 150)];
  near(byId(rows).high.value, 4030);
  const r = byId(rows, { reinvest: false }).high;
  near(r.cash, 20);
  near(r.value, 4020);
});

test('pause starts next trading day, resumes after bounce and resets swing high', () => {
  const rows = [100, 90, 80, 86.4, 86, 77, 76].map((v, i) => close('2021-0' + (i + 1) + '-01', v));
  const r = byId(rows).pause;
  assert.deepEqual(
    r.log.map((o) => o.amount),
    [1000, 1000, 0, 0, 1000, 1000, 0],
  );
  near(r.cost, 4000);
  assert.equal(r.skipped, 3);
  const partial = byId(rows, { months: 5 }).pause;
  assert.equal(partial.log[0].amount, 0);
  assert.equal(partial.points[0].roi, null);
});

test('jump across tiers, no repeat after bounce, new peak resets, last close never fills', () => {
  const rows = [100, 79, 85, 79, 69, 68, 100, 90, 81, 60].map((v, i) => close('2020-01-' + (10 + i), v));
  rows[2][1] = 82;
  const { extra, even } = byId(rows);
  const additions = extra.log.filter((o) => o.kind === '加仓');
  assert.deepEqual(
    additions.map((o) => o.amount),
    [1000, 2000, 3000, 1000],
  );
  assert.equal(additions[0].date, '2020-01-12');
  assert.equal(additions[0].price, 82);
  assert.equal(extra.cost, even.cost);
  assert.equal(extra.cost, 8000);
});

test('annualization uses actual cash-flow dates, handles losses and short windows', () => {
  const trades = [{ date: '2023-01-01', amount: 1000 }];
  near(xirr(trades, '2024-01-01', 1200), 0.2);
  near(xirr(trades, '2024-01-01', 900), -0.1);
  assert.equal(xirr(trades, '2023-01-01', 1200), null);
  near(xirr([...trades, { date: '2024-01-01', amount: 500 }], '2024-01-01', 1600), 0.1);
});

test('default and custom horizons reconcile cash flows, terminal returns and matched budgets', () => {
  for (const months of [36, 60, 120, 180, 240, 0]) {
    const run = simulate(data.rows, { months });
    const [base, pause, extra, even] = run.results;
    assert.equal(run.end, data.rows.at(-1)[0]);
    assert.equal(base.buys, months || run.months);
    assert.equal(base.cost, run.months * defaults.amount);
    assert.equal(pause.buys + pause.skipped, run.months);
    near(extra.cost, even.cost);
    near(even.rate, base.rate);
    near(even.roi, base.roi);
    for (const s of run.results) {
      assert.deepEqual(
        s.log.filter((o) => o.kind !== '加仓').map((o) => [o.date, o.price]),
        base.log.map((o) => [o.date, o.price]),
      );
      near(s.profit, s.value - s.cost);
      near(
        s.cost,
        s.log.reduce((acc, v) => acc + v.amount, 0),
      );
      near(
        s.log.reduce(
          (acc, o) =>
            acc + o.amount * (1 + s.rate) ** ((Date.parse(run.end) - Date.parse(o.date)) / 31536000000),
          0,
        ),
        s.value,
        0.0001,
      );
    }
  }
});

test('truncating the input at a historical cutoff leaves results unchanged', () => {
  const p = { start: '2018-03', end: '2020-04', amount: 1250, stop: 15, resume: 7, step: 8 };
  assert.deepEqual(
    simulate(data.rows, p),
    simulate(
      data.rows.filter((r) => r[0] < '2020-05'),
      p,
    ),
  );
});

test('English trade reasons preserve every date, amount, holding and return', () => {
  const stripReasons = (run) =>
    run.results.map((s) => ({ ...s, log: s.log.map(({ reason, ...trade }) => trade) }));
  for (const params of [{}, { months: 0, tilt: 100, reinvest: false }]) {
    const cn = simulate(data.rows, params);
    const en = simulate(data.rows, params, 'en');
    assert.deepEqual(stripReasons(en), stripReasons(cn));
    for (const s of en.results)
      for (const o of s.log) {
        assert.ok(o.reason.length > 0);
        assert.doesNotMatch(o.reason, /[\u3400-\u9fff]/);
      }
  }
});
