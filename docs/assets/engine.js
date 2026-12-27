// Input prices are already split-adjusted. Cash distributions are per share on ex-date.
export const defaults = {
  months: 120,
  amount: 1000,
  stop: 10,
  resume: 8,
  step: 10,
  reinvest: true,
  maDays: 200,
  band: 10,
  tilt: 50,
  targetGrowth: 8,
  cap: 3,
  raise: 5,
};
export const strategies = [
  { id: 'high', name: '月高定投', color: '#285df1' },
  { id: 'pause', name: '回撤暂停', color: '#e38022' },
  { id: 'extra', name: '回撤加仓', color: '#009c84' },
  { id: 'even', name: '同本金平摊', color: '#54819d' },
  { id: 'ma', name: '均线偏离', color: '#8756d7' },
  { id: 'change', name: '涨少跌多', color: '#d24c86' },
  { id: 'value', name: '价值平均', color: '#869123' },
  { id: 'growth', name: '逐年递增', color: '#008bbf' },
];

export function monthIndex(date) {
  return Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7)) - 1;
}

// Give the first-of-month build until 06:00 UTC to publish. Month-end may fall on a holiday.
export function monthlyOverdue(last, now = new Date()) {
  const ready = new Date(now.getTime() - 6 * 3600000);
  const boundary = Date.UTC(ready.getUTCFullYear(), ready.getUTCMonth(), 1);
  return Date.parse(last) < boundary - 5 * 86400000;
}

// A single positive terminal value and a series of contributions give a monotone equation.
export function xirr(flows, finalDate, value) {
  const end = Date.parse(finalDate);
  const terms = flows
    .filter((f) => f.amount > 0)
    .map((f) => [f.amount, (end - Date.parse(f.date)) / 31536000000]);
  if (!terms.some(([, t]) => t > 0) || value <= 0) return null;
  const fv = (r) => terms.reduce((sum, [a, t]) => sum + a * (1 + r) ** t, 0);
  let lo = -1,
    hi = 1;
  if (value <= fv(lo)) return null;
  while (fv(hi) < value && hi < 1e8) hi *= 2;
  if (fv(hi) < value) return null;
  for (let i = 0; i < 64; i++) {
    const mid = (lo + hi) / 2;
    if (fv(mid) < value) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

// The pause rule uses successive swing highs. Extra buys use the running all-time high.
// Each row is tagged BEFORE the current close updates either rule.
function annotate(rows, p) {
  let peak = 0,
    swing = 0,
    trough = 0,
    paused = false,
    fired = 0,
    pending = [];
  return rows.map(([date, open, high, low, close, div], index) => {
    const bar = {
      date,
      open,
      high,
      low,
      close,
      div,
      paused,
      pending,
      index,
      signalDate: rows[index - 1]?.[0],
    };
    if (paused) {
      trough = Math.min(trough, close);
      if (close + 1e-9 >= trough * (1 + p.resume / 100)) {
        swing = close;
        paused = false;
      }
    } else {
      swing = Math.max(swing, close);
      if (close <= swing * (1 - p.stop / 100) + 1e-9) {
        paused = true;
        trough = close;
      }
    }
    if (close >= peak) {
      peak = close;
      fired = 0;
    }
    bar.drawdown = close / peak - 1;
    pending = [];
    while (fired < 3 && -bar.drawdown * 100 + 1e-9 >= (fired + 1) * p.step) {
      pending.push(++fired);
    }
    return bar;
  });
}

// The sizing rules see only completed months. The adverse fill is chosen separately.
function signals(rows, i, maDays) {
  if (!i) return { change: null, deviation: null };
  const prev = rows[i - 1];
  const key = prev[0].slice(0, 7);
  let j = i - 2;
  while (j >= 0 && rows[j][0].startsWith(key)) j--;
  const change = j < 0 ? null : prev[4] / rows[j][4] - 1;
  const sma = i < maDays ? null : rows.slice(i - maDays, i).reduce((a, r) => a + r[4], 0) / maDays;
  return { change, deviation: sma == null ? null : prev[4] / sma - 1 };
}

function monthlyTicket(id, p, m, index, prevValue, target, bonusPerMonth, en) {
  const base = p.amount;
  const dollars = (n) => '$' + n.toFixed(2);
  if (id === 'even') {
    return [base + bonusPerMonth, en ? 'Extra budget spread evenly across all months' : '按月平摊加仓预算'];
  }
  if (id === 'ma' || id === 'change') {
    const ma = id === 'ma';
    const signal = ma ? m.deviation : m.change;
    if (signal === null)
      return [base, en ? 'Insufficient price history. Invest the base amount.' : '历史不足，按基准金额买入'];
    const direction = ma && Math.abs(signal) + 1e-10 < p.band / 100 ? 0 : Math.sign(signal);
    const multiple = 1 - (direction * p.tilt) / 100;
    if (en) {
      const label = ma ? 'Prior close vs. ' + p.maDays + '-day SMA' : 'Previous month’s price change';
      return [
        base * multiple,
        label + ' ' + (signal * 100).toFixed(2) + '%, invest ' + multiple.toFixed(2) + '× the base',
      ];
    }
    const label = ma ? '上月末相对 ' + p.maDays + ' 日均线偏离 ' : '上月价格涨跌 ';
    return [base * multiple, label + (signal * 100).toFixed(2) + '%，投入 ' + multiple.toFixed(2) + ' 倍'];
  }
  if (id === 'value') {
    const gap = target - prevValue;
    const amount = Math.max(0, Math.min(gap, base * p.cap));
    if (en) {
      const action =
        gap <= 0 ? 'target met, skip' : gap > base * p.cap ? 'monthly cap reached' : 'fill the gap';
      return [amount, 'Target ' + dollars(target) + ', prior balance ' + dollars(prevValue) + ', ' + action];
    }
    const action = gap <= 0 ? '，达标跳过' : gap > base * p.cap ? '，触及投入上限' : '，补足差额';
    return [amount, '目标 ' + dollars(target) + '，上月末 ' + dollars(prevValue) + action];
  }
  if (id === 'growth') {
    const year = Math.floor(index / 12);
    return [
      base * (1 + p.raise / 100) ** year,
      en
        ? 'Year ' + (year + 1) + ', raise contributions by ' + p.raise + '% every 12 months'
        : '第 ' + (year + 1) + ' 年，每满 12 个月调增 ' + p.raise + '%',
    ];
  }
  return [base, en ? 'Highest price of the month' : '月内最高价'];
}

export function simulate(rows, options = {}, language = 'zh') {
  const en = language === 'en';
  const p = { ...defaults, ...options };
  if (
    ![p.amount, p.stop, p.resume, p.step].every((v) => Number.isFinite(v) && v > 0) ||
    p.step > 33 ||
    p.stop > 99 ||
    p.resume > 100 ||
    ![p.maDays, p.band, p.tilt, p.targetGrowth, p.cap, p.raise].every(Number.isInteger) ||
    p.maDays < 2 ||
    p.maDays > 500 ||
    p.band < 1 ||
    p.band > 50 ||
    p.tilt < 1 ||
    p.tilt > 100 ||
    p.targetGrowth < 0 ||
    p.targetGrowth > 30 ||
    p.cap < 1 ||
    p.cap > 10 ||
    p.raise < 0 ||
    p.raise > 20
  )
    throw Error(en ? 'Check your backtest settings.' : '请检查回测参数');
  const end = p.end || rows.at(-1)[0].slice(0, 7);
  const first = p.start ? monthIndex(p.start) : p.months ? monthIndex(end) - p.months + 1 : -Infinity;
  const days = annotate(
    rows.filter((r) => r[0].slice(0, 7) <= end),
    p,
  ).filter((d) => monthIndex(d.date) >= first);
  if (!days.length) throw Error(en ? 'No trading days in this window.' : '所选时间内没有交易日');
  const months = [];
  let bonus = 0;
  for (const day of days) {
    const key = day.date.slice(0, 7);
    if (key !== months.at(-1)?.key)
      months.push({ key, high: day, days: [], ...signals(rows, day.index, p.maDays) });
    const m = months.at(-1);
    if (day.high > m.high.high) m.high = day;
    m.days.push(day);
    bonus += day.pending.reduce((sum, tier) => sum + p.amount * tier, 0);
  }

  const results = strategies.map((s) => {
    let shares = 0,
      cash = 0,
      cost = 0,
      income = 0,
      buys = 0,
      skipped = 0,
      additions = 0;
    const log = [],
      points = [];
    let target = 0;
    const monthlyGrowth = (1 + p.targetGrowth / 100) ** (1 / 12);
    for (const [index, m] of months.entries()) {
      target = target * monthlyGrowth + p.amount;
      const [amount, reason] = monthlyTicket(
        s.id,
        p,
        m,
        index,
        points.at(-1)?.value ?? 0,
        target,
        bonus / months.length,
        en,
      );
      for (const d of m.days) {
        // Purchases made on the ex-date are not entitled to that day's distribution.
        const earned = shares * d.div;
        const order = (amount, price, kind, reason) => {
          cost += amount;
          shares += amount / price;
          if (amount > 0) buys++;
          log.push({ date: d.date, price, amount, cost, kind, reason, units: amount / price });
        };
        if (s.id === 'extra') {
          for (const tier of d.pending) {
            additions++;
            order(
              tier * p.amount,
              d.open,
              '加仓',
              en
                ? d.signalDate + ' close reached a ' + tier * p.step + '% drawdown. Buy at the next open.'
                : d.signalDate + ' 收盘回撤达 ' + tier * p.step + '%，次日开盘',
            );
          }
        }
        if (d === m.high) {
          if (s.id === 'pause' && d.paused) {
            skipped++;
            order(
              0,
              d.high,
              '暂停',
              en ? 'Still paused at the prior close. Skip this month.' : '前一交易日收盘仍在暂停期，本月跳过',
            );
          } else {
            if (!amount) skipped++;
            order(amount, d.high, amount ? '定投' : '跳过', reason);
          }
        }
        income += earned;
        if (p.reinvest) shares += earned / d.close;
        else cash += earned;
      }
      const last = m.days.at(-1);
      const value = shares * last.close + cash;
      points.push({
        date: last.date,
        cost,
        value,
        skipped,
        additions,
        profit: value - cost,
        roi: cost ? value / cost - 1 : null,
      });
    }
    const final = points.at(-1);
    const rate = xirr(log, final.date, final.value);
    return { ...s, ...final, shares, cash, income, buys, skipped, additions, rate, points, log };
  });
  // Fractional shares and proportional distributions let us scale the fixed monthly baseline exactly.
  const base = results.find((s) => s.id === 'high');
  for (const s of results) {
    const diff = s.value - base.value * (s.cost / base.cost);
    s.matched = s.cost === 0 ? null : Math.abs(diff) < 0.005 ? 0 : diff;
  }
  return {
    results,
    bonus,
    months: months.length,
    start: days[0].date,
    end: days.at(-1).date,
    close: days.at(-1).close,
    p,
  };
}
