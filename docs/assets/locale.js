// Chinese is the default. A direct English link uses ?lang=en.
export const english = {
  月高定投: 'Monthly high',
  回撤暂停: 'Drawdown pause',
  回撤加仓: 'Dip buying',
  同本金平摊: 'Equal budget',
  均线偏离: 'SMA deviation',
  涨少跌多: 'Contrarian',
  价值平均: 'Value averaging',
  逐年递增: 'Annual step-up',
  策略名称: 'Strategy',
  买入笔数: 'Buys',
  累计投入: 'Contributions',
  期末资产: 'Final value',
  净收益: 'Profit',
  累计收益率: 'Total return',
  '年化 XIRR': 'XIRR (annual)',
  同本金差额: 'Budget gap',
  总资产: 'Value',
  收益率: 'Return',
  基准投入: 'Base amount',
  基准累计投入: 'Base contributions',
  较上月: 'Monthly change',
  恢复全部: 'Show all',
  只看这两项: 'Compare pair',
  只看基准: 'Base only',
  全部显示: 'Show all',
  期末表现: 'Final results',
  '已固定 · 再点同月取消': 'Pinned · tap again to clear',
  点击固定当前月份: 'Click to pin',
  点按图表查看逐月数据: 'Tap a month',
  '悬停查看逐月数据，点击固定': 'Hover to inspect, click to pin',
  每月最高价买入: 'Buy at the monthly high',
  基准: 'Base',
  记录: 'Log',
  明细: 'View',
  开始日期: 'Start date',
  截止日期: 'End date',
  月投美元: 'Monthly base (USD)',
  '暂停%': 'Pause (%)',
  '反弹%': 'Rebound (%)',
  '加仓档距%': 'Drawdown step (%)',
  均线天数: 'SMA days',
  '偏离阈值%': 'Deviation (%)',
  '调额幅度%': 'Adjustment (%)',
  '目标年增%': 'Target growth (%)',
  单月上限倍数: 'Monthly cap (× base)',
  '每年递增%': 'Annual increase (%)',
  分红再投: 'Reinvest dividends',
  是: 'Yes',
  否: 'No',
  交易日期: 'Trade date',
  类型: 'Type',
  '成交价 ($)': 'Price ($)',
  '投入金额 ($)': 'Contribution ($)',
  买入份额: 'Shares bought',
  '累计投入 ($)': 'Total invested ($)',
  触发条件: 'Reason',
  全部类型: 'All types',
  全部年份: 'All years',
  定投: 'Monthly buy',
  跳过: 'Skipped',
  暂停: 'Paused',
  加仓: 'Extra buy',
  全部: 'All',
  当前筛选没有记录: 'No records match these filters.',
  '起始月份不得晚于截止月份，且需在行情范围内。': 'Choose a valid date range within the available history.',
  '未能加载回测数据，请刷新网页或打开项目根目录的离线展示页。':
    'Unable to load price history. Reload the page or open the standalone HTML file in the project folder.',
};

// Keep controls, event handlers and inline icons intact on a language change.
export function localizePage(en) {
  document.documentElement.lang = en ? 'en' : 'zh-CN';
  for (const el of document.querySelectorAll('[data-en]')) {
    const meta = el.tagName === 'META';
    const node = meta
      ? el
      : [...el.childNodes].find((n) => n.nodeType === Node.TEXT_NODE && n.textContent.trim());
    if (!node) continue;
    const key = meta ? 'content' : 'textContent';
    el.dataset.zh ??= node[key];
    node[key] = en ? el.dataset.en : el.dataset.zh;
  }
  for (const el of document.querySelectorAll('[data-en-aria]')) {
    el.dataset.zhAria ??= el.getAttribute('aria-label');
    el.setAttribute('aria-label', en ? el.dataset.enAria : el.dataset.zhAria);
  }
  const button = document.querySelector('#language');
  button.lang = en ? 'zh-CN' : 'en';
  button.setAttribute('aria-label', en ? '切换到中文' : 'Switch to English');
  button.querySelector('span').textContent = en ? '中文' : 'English';
}

export function rulesInEnglish(run, data, repo, money, fmt, dot) {
  const { p, results } = run;
  const heading = (i) => dot(results[i]) + '<b>' + results[i].name + '</b>';
  const last = data.rows.at(-1);
  return `<h2>How the strategies work</h2>
  <p><b>Purchase price</b>Every monthly purchase uses the highest intraday price of that calendar month. This deliberately models unfavorable timing. The high is only known in hindsight and may change while the month is in progress. Extra dip purchases use the next session’s opening price.</p>
  <p>${heading(0)}Invest ${money(p.amount)} each month. If several days reach the same high, the earliest one is used.</p>
  <p>${heading(1)}Pause after a ${p.stop}% decline from the current swing high, measured at the close. Resume after a ${p.resume}% rebound from the lowest close during the pause and start tracking a new high. The state at the close before the monthly high determines whether to skip the month. Skipped contributions stay outside the account.</p>
  <p>${heading(2)}Keep the monthly purchase. When the closing price falls ${[1, 2, 3].map((n) => n * p.step + '%').join(', ')} from its record close, invest an extra ${[1, 2, 3].map((n) => money(n * p.amount)).join(', ')}, respectively, at the next open. Each level triggers once per drawdown. Crossing multiple levels triggers all of them. A close at or above the old high resets the levels. This assumes extra funds are available.</p>
  <p>${heading(3)}Spread all additional dip purchases evenly across the backtest months and buy at each monthly high. The total budget is known only in hindsight.</p>
  <p>${heading(4)}Compare the previous month’s closing price to the ${p.maDays}-day simple moving average through that day. Buy ${p.tilt}% more if it is at least ${p.band}% below the average or ${p.tilt}% less if it is at least ${p.band}% above. Otherwise invest the base amount.</p>
  <p>${heading(5)}Invest ${p.tilt}% more after a down month and ${p.tilt}% less after an up month. Use the base amount after a flat month. Both this rule and the moving average rule use split-adjusted closes without dividends and default to the base amount when history is insufficient.</p>
  <p>${heading(6)}Start with a target of zero. Each month compound the previous target at the monthly equivalent of ${p.targetGrowth}% per year, then add ${money(p.amount)}. Invest the shortfall relative to the previous month’s ending balance, up to ${money(p.amount * p.cap)}. Skip the purchase if the goal is met. This version never sells. The target is an assumption, not a forecast.</p>
  <p>${heading(7)}Start at ${money(p.amount)} per month and raise the monthly contribution by ${p.raise}% every 12 months, compounded from the start of the backtest.</p>
  <h2>Interpreting the results</h2>
  <p><b>Budget gap</b>For each strategy, spread its total contributions evenly over the months and invest at monthly highs. Subtract that hypothetical final balance from the strategy’s actual final balance. A positive gap means the strategy finished ahead. The Equal budget row specifically matches Dip buying. Cash flow dates still differ, and idle reserves earn no interest.</p>
  <p><b>Time window</b>The 10-year view covers 120 calendar months including the last available month. Partial months use available trading days in New York time. Earlier prices initialize the signals. Contributions and holdings start at zero.</p>
  <p><b>Portfolio value</b>Shares multiplied by the closing price plus retained cash, shown at the last available session each month. The simulation uses USD and allows fractional shares. It excludes taxes, exchange rates, trading costs, slippage and cash interest.</p>
  <p><b>Dividends</b>Only shares held before the ex-date qualify. Distributions are ${p.reinvest ? 'reinvested at the ex-date close' : 'retained as cash on the ex-date'}. The simulation ignores payment delays and adjusts prices for splits. Dividends do not count as external contributions.</p>
  <p><b>Profit and return</b>Profit equals portfolio value minus contributions. Total return divides profit by actual contributions. The dashed line tracks the base plan’s contributions. Changes in value include new deposits. Changes in return are in percentage points (pp).</p>
  <p><b>Annual XIRR</b>Each deposit is a negative cash flow and the ending value is a positive one. XIRR solves for the annual rate that gives zero net present value using actual dates and a 365-day year. A dash means there is no valid rate. Short periods can produce misleading annualized figures.</p>
  <h2>Data and updates</h2>
  <p>The backtest uses SPY, the State Street SPDR S&amp;P 500 ETF Trust. It tracks the S&amp;P 500. Fund expenses, tracking differences, distributions and trading prices can cause returns to differ from those of the index.</p>
  <p><a href="https://finance.yahoo.com/quote/SPY/history/" target="_blank" rel="noopener">Yahoo Finance · SPY</a> supplies ${fmt(data.rows.length)} daily observations from ${data.rows[0][0]} through ${last[0]}. The last close was ${money(last[4], 2)}. Prices can be delayed or revised.</p>
  <p><a href="${repo}/actions" target="_blank" rel="noopener">GitHub Actions</a> runs on the first of each month at 01:37 UTC (09:37 Beijing time) through the previous month’s final session. Manual runs include the latest completed session. If validation fails, the last verified version stays online. <a href="${repo}/blob/main/docs/data/spy.json" target="_blank" rel="noopener">Daily data</a> · <a href="${repo}/blob/main/docs/assets/engine.js" target="_blank" rel="noopener">Backtest code</a> · <a href="${repo}/blob/main/README.en.md" target="_blank" rel="noopener">English documentation</a></p>`;
}
