import { readFile, writeFile, rename } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const target = 'docs/data/spy.json';
const dateKey = (t) => new Date(t * 1000).toISOString().slice(0, 10);
const round = (n) => Math.round(n * 1e5) / 1e5;
const ny = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'America/New_York',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

export function normalize(payload, now = new Date(), monthEnd = false) {
  const r = payload.chart.result?.[0];
  if (r?.meta.symbol !== 'SPY' || r.meta.currency !== 'USD' || r.meta.dataGranularity !== '1d')
    throw Error('Expected daily SPY quotes in USD');
  const q = r.indicators.quote[0];
  const cash = new Map();
  for (const event of [
    ...Object.values(r.events?.dividends ?? {}),
    ...Object.values(r.events?.capitalGains ?? {}),
  ]) {
    const d = dateKey(event.date);
    cash.set(d, (cash.get(d) ?? 0) + event.amount);
  }
  const [today, time] = ny.format(now).split(' ');
  // The monthly schedule uses UTC on the 1st, which may still be the previous day in New York.
  const cutoff = monthEnd ? now.toISOString().slice(0, 7) + '-01' : null;
  const rows = [];
  for (let i = 0; i < r.timestamp.length; i++) {
    const date = dateKey(r.timestamp[i]);
    if (cutoff && date >= cutoff) continue;
    // Skip the in-progress US trading day, including shortly after the close.
    if (date > today || (date === today && time < '16:30')) continue;
    if (![q.open[i], q.high[i], q.low[i], q.close[i]].every(Number.isFinite))
      throw Error('Incomplete bar ' + date);
    rows.push([
      date,
      round(q.open[i]),
      round(q.high[i]),
      round(q.low[i]),
      round(q.close[i]),
      cash.get(date) ?? 0,
    ]);
  }
  return {
    symbol: 'SPY',
    currency: 'USD',
    source: 'Yahoo Finance',
    fields: ['date', 'open', 'high', 'low', 'close', 'distribution'],
    rows,
  };
}

export function validate(data, previous, now) {
  const { rows } = data;
  if (data.symbol !== 'SPY' || data.currency !== 'USD') throw Error('Unexpected instrument or currency');
  if (rows.length < 8300 || rows[0][0] !== '1993-01-29') throw Error('Incomplete price history');
  const dates = new Map();
  for (const [i, row] of rows.entries()) {
    const [d, o, h, l, c, div] = row;
    const gap = (Date.parse(d) - Date.parse(rows[i - 1]?.[0])) / 86400000;
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(d) ||
      !Number.isFinite(Date.parse(d)) ||
      (i && (gap <= 0 || gap > 7)) ||
      row.length !== 6 ||
      !row.slice(1).every(Number.isFinite) ||
      l <= 0 ||
      div < 0 ||
      h < Math.max(o, c) ||
      l > Math.min(o, c)
    )
      throw Error('Invalid quote or gap at ' + d);
    dates.set(d, div);
  }
  if (rows.filter((r) => r[5] > 0).length < 130) throw Error('Missing dividends');
  if (previous) {
    for (const [date, , , , , div] of previous.rows) {
      if (!dates.has(date) || (div > 0 && !dates.get(date))) throw Error('Lost observation ' + date);
    }
  }
  if (now && now - Date.parse(rows.at(-1)[0]) > 6 * 86400000) throw Error('Quotes out of date');
}

async function refresh() {
  const old = await readFile(target, 'utf8')
    .then(JSON.parse)
    .catch((e) => {
      if (e.code !== 'ENOENT') throw e;
    });
  const now = new Date();
  const monthEnd = process.argv.includes('--month-end');
  const asOf = monthEnd ? new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)) : now;
  const query = new URLSearchParams({
    period1: '725846400',
    period2: Math.floor(asOf / 1000),
    interval: '1d',
    events: 'div,splits,capitalGains',
  });
  for (const server of ['query1', 'query2', 'query1']) {
    try {
      const res = await fetch('https://' + server + '.finance.yahoo.com/v8/finance/chart/SPY?' + query, {
        headers: { 'user-agent': 'Mozilla/5.0 (compatible; SPY-Backtest/1.0)' },
        signal: AbortSignal.timeout(30000),
      });
      if (!res.ok) throw Error('HTTP ' + res.status);
      const data = normalize(await res.json(), now, monthEnd);
      validate(data, old, asOf);
      const json = JSON.stringify(data).replace(',"rows":[', ',"rows":[\n').replaceAll('],[', '],\n[') + '\n';
      await writeFile(target + '.tmp', json);
      await rename(target + '.tmp', target);
      console.log(server, data.rows.length, 'daily bars through', data.rows.at(-1)[0]);
      return;
    } catch (err) {
      console.error(server, err.message);
    }
  }
  throw Error('Refresh failed. Last verified file kept.');
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) await refresh();
