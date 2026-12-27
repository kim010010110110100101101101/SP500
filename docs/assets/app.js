import { simulate, defaults, strategies, monthIndex, monthlyOverdue } from './engine.js';
import { drawChart } from './chart.js';
import { english, localizePage, rulesInEnglish } from './locale.js';

let en = new URLSearchParams(location.search).get('lang') === 'en';
const t = (key) => (en ? (english[key] ?? key) : key);
const $ = (s) => document.querySelector(s);
const icon = (id) => `<svg aria-hidden="true"><use href="#${id}"/></svg>`;
const dot = (s) => `<i class="dot" style="--c:${s.color}"></i>`;
const fmt = (n, fraction = 0) =>
  n.toLocaleString('en-US', { minimumFractionDigits: fraction, maximumFractionDigits: fraction });
const money = (v, f = 0) => (v == null ? '—' : (v < 0 ? '−' : '') + '$' + fmt(Math.abs(v), f));
const signed = (v) => (v > 0 ? '+' : '') + money(v);
const pct = (v) => (v == null ? '—' : (v > 0 ? '+' : '') + fmt(v * 100, 2) + '%');
const tone = (v) => (v > 0 ? 'pos' : v < 0 ? 'neg' : '');
const detailMoney = (v) => (v == null ? '—' : (v > 0 ? '+' : '') + money(v, 2));
const repo = 'https://github.com/kim010010110110100101101101/SP500';
const zhTitles = { compare: '标普500（SPY）定投策略对比', orders: '买入明细', method: '回测说明' };
const enTitles = { compare: 'S&P 500 (SPY) DCA Strategies', orders: 'Trade Log', method: 'Methodology' };
let metrics;
const periods = [36, 60, 120, 180, 0];
const numericFields = [
  'amount',
  'stop',
  'resume',
  'step',
  'maDays',
  'band',
  'tilt',
  'targetGrowth',
  'cap',
  'raise',
];
const selected = new Set(['high']);
const all = () => strategies.forEach((s) => selected.add(s.id));
let data,
  run,
  pageName,
  params,
  metric = 'value',
  showCost = true,
  orderBy = '',
  desc = true;
let logPage = 1,
  entries = [],
  sorted = [];
const pageSize = 20;
const fields = $('#options').elements;
const query = new URLSearchParams(location.search);
const minMonth = () => data.rows[0][0].slice(0, 7),
  maxMonth = () => data.rows.at(-1)[0].slice(0, 7);

function readParams() {
  const p = { ...defaults };
  for (const key of numericFields) {
    if (!query.has(key)) continue;
    const n = Number(query.get(key)),
      input = fields[key];
    if (Number.isInteger(n) && n >= Number(input.min) && n <= Number(input.max)) p[key] = n;
  }
  if (query.has('months') && periods.includes(Number(query.get('months'))))
    p.months = Number(query.get('months'));
  const valid = (m) => /^\d{4}-(0[1-9]|1[0-2])$/.test(m) && m >= minMonth() && m <= maxMonth();
  const start = query.get('start'),
    end = query.get('end');
  if (valid(start) && valid(end) && start <= end) Object.assign(p, { start, end, months: null });
  p.reinvest = query.get('reinvest') !== 'false';
  if (Object.hasOwn(metrics, query.get('metric'))) metric = query.get('metric');
  if (query.has('show')) {
    const ids = query
      .get('show')
      .split(',')
      .filter((id) => strategies.some((s) => s.id === id));
    if (ids.length) {
      selected.clear();
      ids.forEach((id) => selected.add(id));
    }
  }
  return p;
}
function saveURL() {
  if (location.protocol === 'file:') return;
  const url = new URL(location.href);
  url.search = '';
  if (en) url.searchParams.set('lang', 'en');
  for (const [k, v] of Object.entries(params)) if (v != null && defaults[k] !== v) url.searchParams.set(k, v);
  if (metric !== 'value') url.searchParams.set('metric', metric);
  if (selected.size !== 1 || !selected.has('high')) url.searchParams.set('show', [...selected].join(','));
  history.replaceState(null, '', url);
}
function tooltipHTML(index, compact) {
  const shown = run.results.filter((s) => selected.has(s.id));
  const date = shown[0].points[index].date;
  const format = (key, v) => (key === 'roi' ? pct(v) : key === 'profit' ? detailMoney(v) : money(v, 2));
  const change = (s, key) => {
    const current = s.points[index][key];
    const prev = s.points[index - 1]?.[key];
    if (current == null || prev == null) return '—';
    const delta = current - prev;
    return key === 'roi'
      ? (delta > 0 ? '+' : '') + fmt(delta * 100, 2) + (en ? ' pp' : ' 个百分点')
      : detailMoney(delta);
  };
  if (shown.length === 1) {
    const s = shown[0],
      point = s.points[index];
    const rest = Object.keys(metrics).filter((key) => key !== metric);
    return `<div class="tip-head"><time>${date}</time><span>${dot(s)}${s.name}</span></div>
      <div class="tip-main">${metrics[metric]}<b>${format(metric, point[metric])}</b></div>
      <div>${t('较上月')}<span>${change(s, metric)}</span></div>
      <div class="tip-divider">${t('累计投入')}<span>${money(point.cost, 2)}</span></div>
      ${rest.map((key) => `<div>${metrics[key]}<span>${format(key, point[key])}</span></div>`).join('')}`;
  }
  const row = (s, key, title) => {
    const v = s.points[index][key];
    const text = !compact || key === 'roi' ? format(key, v) : key === 'profit' ? signed(v) : money(v);
    return (
      `<span>${title}</span><b>${text}</b>` +
      (compact ? '' : `<span class="tip-diff">${change(s, key)}</span>`)
    );
  };
  return `<div class="tip-list"><time>${date}</time><strong>${metrics[metric]}</strong>${compact ? '' : `<strong>${t('较上月')}</strong>`}
    ${shown.map((s) => row(s, metric, dot(s) + s.name)).join('')}
    ${showCost && metric === 'value' ? row(run.results[0], 'cost', t(compact ? '基准投入' : '基准累计投入')) : ''}</div>`;
}
function chart() {
  if (!run || pageName !== 'compare') return;
  $('#principal').hidden = metric !== 'value';
  $('#principal').setAttribute('aria-pressed', showCost);
  for (const b of document.querySelectorAll('[data-metric]'))
    b.setAttribute('aria-pressed', metric === b.dataset.metric);
  const pair = selected.size === 2 && selected.has('even') && selected.has('extra');
  $('#pair').innerHTML = t(pair ? '恢复全部' : '只看这两项') + icon('arrow');
  $('#toggle').textContent = t(selected.size === strategies.length ? '只看基准' : '全部显示');
  for (const s of run.results) $(`#row-${s.id}`).setAttribute('aria-pressed', selected.has(s.id));
  drawChart($('#plot'), run, metric, selected, showCost, (index, active, pinned, compact) => {
    const point = run.results[0].points[index];
    $('#legend-title').textContent = active ? point.date : t('期末表现');
    $('#hint').textContent = t(
      active
        ? pinned
          ? '已固定 · 再点同月取消'
          : '点击固定当前月份'
        : matchMedia('(pointer:coarse)').matches
          ? '点按图表查看逐月数据'
          : '悬停查看逐月数据，点击固定',
    );
    $('#principal').innerHTML = '<i></i>' + t('基准累计投入') + (active ? ' ' + money(point.cost) : '');
    for (const s of run.results) {
      const p = s.points[index];
      const primary = metric === 'roi' ? pct(p.roi) : metric === 'profit' ? signed(p.profit) : money(p.value);
      const secondary = metric === 'roi' ? money(p.value) : pct(p.roi);
      const el = $(`#val-${s.id}`);
      if (s.id === 'pause')
        $('#row-pause small').textContent = en
          ? `${p.skipped} month${p.skipped === 1 ? '' : 's'} paused`
          : `共暂停 ${p.skipped} 个月`;
      if (s.id === 'extra')
        $('#row-extra small').textContent = en
          ? `${p.additions} extra buy${p.additions === 1 ? '' : 's'}`
          : `额外加仓 ${p.additions} 笔`;
      el.firstElementChild.textContent = primary;
      el.lastElementChild.textContent = secondary;
      el.lastElementChild.className = metric === 'roi' ? '' : tone(p.roi);
    }
    return active ? tooltipHTML(index, compact) : '';
  });
  saveURL();
}
function summary() {
  const extra = run.results.find((s) => s.id === 'extra');
  const even = run.results.find((s) => s.id === 'even');
  const p = run.p;
  const monthly = money(even.cost / run.months, Number.isInteger(run.bonus / run.months) ? 0 : 2);
  const subtitles = en
    ? {
        high: t('每月最高价买入'),
        pause: '',
        extra: '',
        ma: `${p.maDays}-day SMA ±${p.band}%`,
        change: `Monthly tilt ±${p.tilt}%`,
        value: `${p.targetGrowth}% target · ${p.cap}× cap`,
        growth: `+${p.raise}% annually`,
        even: monthly + '/mo',
      }
    : {
        high: '每月最高价买入',
        pause: '',
        extra: '',
        ma: `${p.maDays} 日均线 ±${p.band}%`,
        change: `按上月涨跌调 ${p.tilt}%`,
        value: `目标年增 ${p.targetGrowth}% · 上限 ${p.cap} 倍`,
        growth: `每年调增 ${p.raise}%`,
        even: `每月 ${monthly}`,
      };
  $('#legend').innerHTML = run.results
    .map(
      (
        s,
      ) => `<button class="legendrow" id="row-${s.id}" data-id="${s.id}" style="--c:${s.color}" aria-label="${en ? `Show ${s.name} on chart` : `显示${s.name}曲线`}">
    <span class="check"></span><span><strong>${s.name}</strong><small>${subtitles[s.id]}</small></span>
    <span id="val-${s.id}"><strong></strong><small></small></span></button>`,
    )
    .join('');
  const diff = extra.value - even.value;
  if (en) {
    const gap =
      Math.abs(diff) < 0.005
        ? 'finished level with'
        : `finished <b>${money(Math.abs(diff), Math.abs(diff) < 1 ? 2 : 0)} ${diff > 0 ? 'ahead of' : 'behind'}</b>`;
    $('#insight').innerHTML = run.bonus
      ? `<b>Equal budget</b> · Dip buying invested an extra ${money(run.bonus)} and ${gap} the plan that spread this extra cash evenly over ${run.months} months.`
      : '<b>Equal budget</b> · No extra purchases were triggered, so dip buying matched the monthly high plan.';
  } else {
    const contrast =
      Math.abs(diff) < 0.005
        ? '两者收益相同'
        : `回撤加仓${diff > 0 ? '多赚' : '少赚'} <b>${money(Math.abs(diff), Math.abs(diff) < 1 ? 2 : 0)}</b>`;
    $('#insight').innerHTML = run.bonus
      ? `<b>同本金对比</b>　回撤加仓额外投入 ${money(run.bonus)}，与把这笔钱平均分到 ${run.months} 个月相比，${contrast}。`
      : '<b>同本金对比</b>　所选区间没有触发加仓，回撤加仓与月高定投结果相同。';
  }
  drawTable();
}
const columns = {
  name: '策略名称',
  buys: '买入笔数',
  cost: '累计投入',
  value: '期末资产',
  profit: '净收益',
  roi: '累计收益率',
  rate: '年化 XIRR',
  matched: '同本金差额',
};
function drawTable() {
  sorted = [...run.results];
  if (orderBy)
    sorted.sort((a, b) =>
      a[orderBy] == null ? 1 : b[orderBy] == null ? -1 : (desc ? -1 : 1) * (a[orderBy] - b[orderBy]),
    );
  $('#summary thead').innerHTML =
    '<tr>' +
    Object.entries(columns)
      .map(([k, v]) =>
        k === 'name'
          ? `<th>${t(v)}</th>`
          : `<th aria-sort="${orderBy === k ? (desc ? 'descending' : 'ascending') : 'none'}"><button data-sort="${k}">${t(v)}<i class="sort"></i></button></th>`,
      )
      .join('') +
    `<th>${t('记录')}</th></tr>`;
  $('#summary tbody').innerHTML = sorted
    .map(
      (s) => `<tr>
    <td>${dot(s)}${s.name}${s.id === 'high' ? `<span class="badge">${t('基准')}</span>` : ''}</td>
    <td>${s.buys}</td><td>${money(s.cost)}</td><td><b>${money(s.value)}</b></td>
    <td class="${tone(s.profit)}">${signed(s.profit)}</td><td class="${tone(s.roi)}">${pct(s.roi)}</td>
    <td class="${tone(s.rate)}"><b>${pct(s.rate)}</b></td>
    <td class="${tone(s.matched)}">${signed(s.matched)}</td><td><button class="plain" data-log="${s.id}" aria-label="${en ? `View ${s.name} trades` : `查看${s.name}明细`}">${t('明细')} ${icon('arrow')}</button></td></tr>`,
    )
    .join('');
}
function csv(name, lines) {
  const body = lines
    .map((row) => row.map((v) => '"' + String(v ?? '').replaceAll('"', '""') + '"').join(','))
    .join('\r\n');
  const url = URL.createObjectURL(new Blob(['\ufeff' + body], { type: 'text/csv;charset=utf-8;' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `SPY_${name}_${run.start}_${run.end}.csv`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function exportSummary() {
  const p = run.p;
  csv(en ? 'results' : '回测结果', [
    [
      ...Object.values(columns),
      '开始日期',
      '截止日期',
      '月投美元',
      '暂停%',
      '反弹%',
      '加仓档距%',
      '均线天数',
      '偏离阈值%',
      '调额幅度%',
      '目标年增%',
      '单月上限倍数',
      '每年递增%',
      '分红再投',
    ].map(t),
    ...sorted.map((s) => [
      s.name,
      s.buys,
      s.cost.toFixed(2),
      s.value.toFixed(2),
      s.profit.toFixed(2),
      ...[s.roi, s.rate].map((v) => (v == null ? '' : (v * 100).toFixed(4) + '%')),
      s.matched?.toFixed(2),
      run.start,
      run.end,
      ...numericFields.map((key) => p[key]),
      t(p.reinvest ? '是' : '否'),
    ]),
  ]);
}
const headers = ['交易日期', '类型', '成交价 ($)', '投入金额 ($)', '买入份额', '累计投入 ($)', '触发条件'];
const current = () => run.results.find((s) => s.id === $('#strategy').value);
const option = (val, title) => `<option value="${val}">${title}</option>`;
function filters(keep = false) {
  const event = $('#event').value,
    year = $('#year').value;
  const s = current();
  $('#event').innerHTML =
    option('', t('全部类型')) + [...new Set(s.log.map((r) => r.kind))].map((k) => option(k, t(k))).join('');
  $('#year').innerHTML =
    option('', t('全部年份')) +
    [...new Set(s.log.map((r) => r.date.slice(0, 4)))]
      .reverse()
      .map((k) => option(k, en ? k : k + ' 年'))
      .join('');
  if (keep === true) {
    $('#event').value = event;
    $('#year').value = year;
  }
  trades(keep === true ? logPage : 1);
}
function trades(page = 1) {
  const s = current(),
    kind = $('#event').value,
    year = $('#year').value;
  entries = s.log.filter((o) => (!kind || o.kind === kind) && o.date.startsWith(year)).reverse();
  const pages = Math.max(1, Math.ceil(entries.length / pageSize));
  logPage = Math.min(Math.max(1, page), pages);
  const invested = money(
    entries.reduce((acc, o) => acc + o.amount, 0),
    2,
  );
  $('#logtotal').textContent = en
    ? `${entries.length} record${entries.length === 1 ? '' : 's'} · Filtered contributions ${invested} · Final portfolio value ${money(s.value, 2)}`
    : `共 ${entries.length} 条记录 · 筛选内投入 ${invested} · 策略期末资产 ${money(s.value, 2)}`;
  $('#trades thead').innerHTML = '<tr>' + headers.map((h) => '<th>' + t(h) + '</th>').join('') + '</tr>';
  $('#trades tbody').innerHTML =
    entries
      .slice((logPage - 1) * pageSize, logPage * pageSize)
      .map(
        (o) => `<tr>
    <td>${o.date}</td><td class="${o.kind === '加仓' ? 'pos' : !o.amount ? 'neg' : ''}">${t(o.kind)}</td>
    <td>${o.amount ? fmt(o.price, 3) : '—'}</td><td>${fmt(o.amount, 2)}</td><td>${fmt(o.units, 5)}</td><td>${fmt(o.cost, 2)}</td><td>${o.reason}</td></tr>`,
      )
      .join('') || `<tr><td colspan="7">${t('当前筛选没有记录')}</td></tr>`;
  $('#page').textContent = `${logPage} / ${pages}`;
  $('#prev').disabled = logPage === 1;
  $('#next').disabled = logPage === pages;
  $('#download-trades').disabled = !entries.length;
}
function rules() {
  if (en) {
    $('#rules').innerHTML = rulesInEnglish(run, data, repo, money, fmt, dot);
    return;
  }
  const p = run.p;
  $('#rules').innerHTML = `<h2>策略如何买入</h2>
    <p><b>统一买价</b>故意用当月最贵的盘中价模拟每月定投，比较在不利买价下改变投入规则的效果。只有回撤加仓的额外订单按触发后的下一交易日开盘价成交。月高事后才能确定，未结束月份的结果会变化。</p>
    <p>${dot(strategies[0])}<b>月高定投</b>每月固定投入 ${money(p.amount)}，最高价相同取最早一天。</p>
    <p>${dot(strategies[1])}<b>回撤暂停</b>在月高定投基础上，收盘价从本轮高点下跌至少 ${p.stop}% 后暂停，从暂停期间最低收盘价反弹至少 ${p.resume}% 后恢复，并从恢复日开始跟踪新一轮高点。用月高日前一交易日的收盘状态决定整月是否跳过，不补投，未投入资金不进入账户。</p>
    <p>${dot(strategies[2])}<b>回撤加仓</b>保留月高定投。相对上市以来最高收盘价，每次回撤首次达到 ${[1, 2, 3].map((n) => p.step * n + '%').join('、')} 时，分别于下一交易日开盘追加 ${[1, 2, 3].map((n) => money(p.amount * n)).join('、')}。同日跨档逐笔叠加，收盘回到或突破前高才重置。假设另有可用资金。</p>
    <p>${dot(strategies[3])}<b>同本金平摊</b>把回撤加仓在本区间的全部额外投入均分到每个月。总预算事后才能确定。</p>
    <p>${dot(strategies[4])}<b>均线偏离</b>对比上月末收盘价和截至该日的 ${p.maDays} 个交易日收盘均价。低于均线至少 ${p.band}% 时多投 ${p.tilt}%，高于均线至少 ${p.band}% 时少投 ${p.tilt}%，否则按基准金额投入。</p>
    <p>${dot(strategies[5])}<b>涨少跌多</b>上月末收盘价较前一个月末上涨时少投 ${p.tilt}%，下跌时多投 ${p.tilt}%，持平则按基准投入。两种调额策略均使用拆股调整后的价格，不计分红涨跌，历史不足时按基准投入。</p>
    <p>${dot(strategies[6])}<b>价值平均</b>采用只买不卖的变体。目标从零开始，每月将上月目标按年增 ${p.targetGrowth}% 折算为月复利后加 ${money(p.amount)}。用本月目标减去上月末账户资产，正差额最多投入 ${money(p.amount * p.cap)}，达标则跳过。目标增速是计算假设，实际收益可能不同。</p>
    <p>${dot(strategies[7])}<b>逐年递增</b>第一年月投 ${money(p.amount)}。自回测开始每满 12 个月，将上年月投金额提高 ${p.raise}%，逐年复合计算。</p>
    <h2>收益与时间口径</h2>
    <p><b>同本金差额</b>策略期末资产减去把该策略实际总投入均分到每个月、按月高买入的期末资产。正值说明多赚，负值说明少赚。「同本金平摊」一行只针对回撤加仓，这一列对每个策略分别计算。资金投入时间仍有差异，不计备用金成本。</p>
    <p><b>区间</b>年限按自然月计算，含最新有行情的月份。10 年取 120 个月，不满整月的首尾按实际天数计。交易日以美东时间为准。回撤信号按拆股调整后的收盘价，使用区间前历史预热状态，持仓和本金从区间首日清零。</p>
    <p><b>总资产</b>持有份额 × 当日收盘价 + 留存现金。按月展示最后一个可用交易日的数值。美元计价，允许碎股，不计交易费、税费、汇率、滑点和现金利息。</p>
    <p><b>分红</b>以除息前持仓计算，假设在除息日${p.reinvest ? '收盘时按收盘价再投资' : '直接计入现金，之后不再投资'}，忽略实际到账时间差。拆股已在历史价格中反映，分红不重复计入本金。</p>
    <p><b>累计收益率</b>净收益 = 总资产 − 累计投入。累计收益率 = 净收益 ÷ 实际累计投入。图中虚线本金对应月高定投。各策略投入不一，期末金额不能单独衡量资金利用效率。</p>
    <p><b>年化 XIRR</b>每笔实际投入为负现金流，末日总资产为正现金流，按实际相隔天数和一年 365 天求净现值为零的年利率。无有效持有期时显示「—」，过短区间的年化数字容易失真。</p>
    <h2>数据与更新</h2>
    <p>本项目使用跟踪标普 500 指数的 SPY（State Street SPDR S&amp;P 500 ETF Trust）实际交易价格和现金分红回测。基金费用、跟踪误差、分红和成交价格都会使持有收益与指数涨跌幅存在差异。</p>
    <p>行情取自 <a href="https://finance.yahoo.com/quote/SPY/history/" target="_blank" rel="noopener">Yahoo Finance · SPY</a>，共 ${fmt(data.rows.length)} 个交易日，覆盖 ${data.rows[0][0]} 至 ${data.rows.at(-1)[0]}，最新收盘价 ${money(data.rows.at(-1)[4], 2)}。数据可能延迟或修订。</p>
    <p>每月 1 日北京时间 09:37 通过 <a href="${repo}/actions" target="_blank" rel="noopener">GitHub Actions</a> 更新至上月最后一个交易日，手动刷新可更新至最近收盘日。校验失败时保留上次可用版本。<a href="${repo}/blob/main/docs/data/spy.json" target="_blank" rel="noopener">原始行情表</a> · <a href="${repo}/blob/main/docs/assets/engine.js" target="_blank" rel="noopener">计算代码</a></p>`;
}

function route() {
  const titles = en ? enTitles : zhTitles;
  const key = location.hash.slice(1);
  pageName = Object.hasOwn(titles, key) ? key : 'compare';
  for (const nav of document.querySelectorAll('nav a')) {
    if (nav.hash === '#' + pageName) nav.setAttribute('aria-current', 'page');
    else nav.removeAttribute('aria-current');
  }
  for (const panel of document.querySelectorAll('main section')) panel.hidden = panel.id !== pageName;
  $('#title').textContent = titles[pageName];
  document.title = titles[pageName] + ' · ' + $('.brand').textContent;
  chart();
  window.scrollTo(0, 0);
}
function calculate(keepFilters = false) {
  run = simulate(data.rows, params, en ? 'en' : 'zh');
  for (const s of run.results) s.name = t(s.name);

  const p = run.p;
  $('#context').innerHTML = en
    ? `<span>${icon('calendar')}${run.start} – ${run.end}</span><span>${run.months} mo</span><span>${money(p.amount)}/mo</span><span>${p.reinvest ? 'Dividends reinvested' : 'Cash dividends'}</span>`
    : `<span>${icon('calendar')}${run.start} 至 ${run.end}</span><span>${run.months} 个月</span><span>每月 ${money(p.amount)}</span><span>${p.reinvest ? '分红再投' : '分红留存'}</span>`;
  $('#periods').innerHTML = periods
    .map(
      (m) =>
        `<button data-months="${m}" aria-pressed="${p.months === m}">${m === 0 ? t('全部') : m / 12 + (en ? 'Y' : '年')}</button>`,
    )
    .join('');
  summary();
  filters(keepFilters);
  rules();
  saveURL();
  route();
}
function tierText() {
  $('#tiers').innerHTML = [1, 2, 3]
    .map(
      (n) =>
        `<div><span>−${n * Number(fields.step.value)}%</span><b>+${money(n * Number(fields.amount.value))}</b></div>`,
    )
    .join('');
}
// Native month inputs follow the operating system locale even on an English page.
function renderMonthPicker(key) {
  const input = fields[key],
    picker = $('#' + key + '-picker');
  picker.hidden = !en;
  input.hidden = input.disabled = en;
  input.parentElement.removeAttribute('for');
  if (!en) return;
  const [month, year] = picker.querySelectorAll('select');
  month.id = key + '-month';
  input.parentElement.htmlFor = month.id;
  const firstYear = Number(input.min.slice(0, 4)),
    lastYear = Number(input.max.slice(0, 4));
  year.innerHTML = Array.from({ length: lastYear - firstYear + 1 }, (_, i) =>
    option(firstYear + i, firstYear + i),
  ).join('');
  year.value = input.value.slice(0, 4);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const sync = () => {
    input.value = year.value + '-' + month.value;
  };
  const updateMonths = () => {
    const current = input.value.slice(5);
    month.innerHTML = months
      .map((name, i) => {
        const id = String(i + 1).padStart(2, '0'),
          date = year.value + '-' + id;
        return date < input.min || date > input.max ? '' : option(id, name);
      })
      .join('');
    month.value =
      current < month.options[0].value
        ? month.options[0].value
        : current > month.options[month.options.length - 1].value
          ? month.options[month.options.length - 1].value
          : current;
    sync();
  };
  year.onchange = updateMonths;
  month.onchange = sync;
  updateMonths();
}
function populate(p) {
  for (const k of ['start', 'end']) {
    fields[k].min = minMonth();
    fields[k].max = maxMonth();
  }
  fields.start.value = simulate(data.rows, p).start.slice(0, 7);
  fields.end.value = p.end || maxMonth();
  renderMonthPicker('start');
  renderMonthPicker('end');
  for (const k of numericFields) fields[k].value = p[k];
  fields.dividend.value = p.reinvest ? 'yes' : 'no';
  $('#form-error').textContent = '';
  tierText();
}
function configure(e) {
  e.preventDefault();
  const start = fields.start.value,
    end = fields.end.value;
  if (start > end || start < minMonth() || end > maxMonth()) {
    $('#form-error').textContent = t('起始月份不得晚于截止月份，且需在行情范围内。');
    return;
  }
  const count = monthIndex(end) - monthIndex(start) + 1;
  const preset = end === maxMonth() && (periods.includes(count) || start === minMonth());
  params = preset ? { months: start === minMonth() ? 0 : count } : { months: null, start, end };
  for (const k of numericFields) params[k] = Number(fields[k].value);
  params.reinvest = fields.dividend.value === 'yes';
  $('#settings').close();
  calculate();
}
function bind() {
  window.addEventListener('hashchange', route);
  for (const link of document.querySelectorAll('a[href^="#"]'))
    link.onclick = (e) => {
      e.preventDefault();
      if (link.hash === location.hash) route();
      else location.hash = link.hash;
    };
  $('#periods').onclick = (e) => {
    if (!e.target.hasAttribute('data-months')) return;
    delete params.start;
    delete params.end;
    params.months = Number(e.target.dataset.months);
    calculate();
  };
  $('#metrics').onclick = (e) => {
    if (e.target.dataset.metric) {
      metric = e.target.dataset.metric;
      chart();
    }
  };
  $('#principal').onclick = () => {
    showCost = !showCost;
    chart();
  };
  $('#legend').onclick = (e) => {
    const id = e.target.closest('button')?.dataset.id;
    if (!id) return;
    if (selected.has(id)) {
      if (selected.size === 1) all();
      else selected.delete(id);
    } else selected.add(id);
    chart();
  };
  $('#toggle').onclick = () => {
    if (selected.size === strategies.length) {
      selected.clear();
      selected.add('high');
    } else all();
    chart();
  };
  $('#pair').onclick = () => {
    if (selected.size === 2 && selected.has('even') && selected.has('extra')) all();
    else {
      selected.clear();
      selected.add('extra');
      selected.add('even');
    }
    chart();
  };
  $('#summary').onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.sort) {
      desc = orderBy !== b.dataset.sort || !desc;
      orderBy = b.dataset.sort;
      drawTable();
    } else if (b.dataset.log) {
      $('#strategy').value = b.dataset.log;
      filters();
      location.hash = 'orders';
    }
  };
  $('#language').onclick = () => {
    en = !en;
    localizePage(en);
    languageControls();
    calculate(true);
  };
  $('#strategy').onchange = filters;
  $('#event').onchange = $('#year').onchange = () => trades();
  $('#prev').onclick = () => {
    trades(logPage - 1);
    window.scrollTo(0, 0);
  };
  $('#next').onclick = () => {
    trades(logPage + 1);
    window.scrollTo(0, 0);
  };
  $('#export').onclick = exportSummary;
  $('#download-trades').onclick = () =>
    csv(current().name + (en ? '_trades' : '_买入明细'), [
      headers.map(t),
      ...entries.map((o) => [
        o.date,
        t(o.kind),
        o.amount ? o.price : '',
        o.amount.toFixed(6),
        o.units.toFixed(8),
        o.cost.toFixed(6),
        o.reason,
      ]),
    ]);
  $('#config').onclick = () => {
    populate(params);
    $('#settings').showModal();
    $('.formgrid').scrollTop = 0;
  };
  $('#dismiss').onclick = () => $('#settings').close();
  $('#reset').onclick = () => populate(defaults);
  $('#options').oninput = tierText;
  $('#options').onsubmit = configure;
  new ResizeObserver(() => chart()).observe($('#plot'));
}
function languageControls() {
  metrics = { value: t('总资产'), profit: t('净收益'), roi: t('收益率') };
  const active = $('#strategy').value;
  $('#strategy').innerHTML = strategies.map((s) => option(s.id, t(s.name))).join('');
  if (active) $('#strategy').value = active;
  const last = data.rows.at(-1)[0],
    stale = monthlyOverdue(last);
  const prefix = en ? (stale ? 'Update due · ' : 'As of ') : stale ? '行情待更新 · ' : '数据截至 ';
  const label = document.createElement('span');
  label.textContent = prefix;
  $('#updated').replaceChildren(label, last);
  $('#updated').classList.toggle('stale', stale);
}
async function init() {
  localizePage(en);
  data = window.SPY_DATA || (await fetch('data/spy.json', { cache: 'no-cache' }).then((r) => r.json()));
  languageControls();
  params = readParams();
  bind();
  calculate();
}
init().catch((err) => {
  $('#error').hidden = false;
  $('#error').textContent = t('未能加载回测数据，请刷新网页或打开项目根目录的离线展示页。');
  console.error(err);
});
