# S&P 500 DCA Lab

[简体中文](README.md) · **English** · [Open the English dashboard](https://kim010010110110100101101101.github.io/SP500/?lang=en)

[Trade log](https://kim010010110110100101101101.github.io/SP500/?lang=en#orders) · [Methodology](https://kim010010110110100101101101.github.io/SP500/?lang=en#method) · [Update history](https://github.com/kim010010110110100101101101/SP500/actions/workflows/pages.yml)

What happens if you invest $1,000 in SPY every month for ten years and always buy at the highest price of the month? This backtest holds that unfavorable price assumption constant and varies how much you invest and when you pause or add money.

The prices and distributions come from SPY, the State Street SPDR S&P 500 ETF Trust. It tracks the S&P 500. Fund expenses, tracking differences and distributions can cause its return to differ from the index.

## Using the dashboard

The [default page](https://kim010010110110100101101101.github.io/SP500/) opens in Simplified Chinese. Choose **English** (or **EN** on small screens) to switch, and **中文** to switch back. Share a link with `?lang=en` to open the English version directly. Changing languages keeps the current settings, selected strategies and filters.

The chart starts with the last 120 calendar months and only the Monthly high base plan selected. Select other curves individually or choose **Show all** to compare all eight plans. The results table always includes every plan.

- Use **Settings** to change the dates, base contribution, strategy parameters and dividend treatment.
- Switch between portfolio **Value**, **Profit** and **Return**. Hover or tap to inspect the last available trading day of a month. Click to pin it, move by month with the arrow keys and press Escape or select the same month again to release it.
- The [tooltip](docs/tooltip.en.png) shows contributions, value, profit and return for one plan. With several plans selected, it lists the active metric for each. Narrow screens omit the comparison column. Changes in value include new contributions. Return changes are in percentage points (pp).
- Sort by a column or choose **View** to inspect transactions. Export results or a filtered trade log as CSV in the active language.

[Base plan and four variable contributions](https://kim010010110110100101101101.github.io/SP500/?lang=en&show=high,ma,change,value,growth) · [Dip buying and Equal budget](https://kim010010110110100101101101.github.io/SP500/?lang=en&show=extra,even)

[Download the standalone HTML file](https://github.com/kim010010110110100101101101/SP500/raw/refs/heads/main/标普500定投策略对比_展示页.html) and open it in a browser without a server. The file contains both languages and a snapshot of the price history. Download it again for newer data.

![S&P 500 DCA Lab dashboard](docs/preview.en.png)

## Eight strategies

| Plan | Default rule |
| --- | --- |
| Monthly high | Invest $1,000 at the highest intraday price each calendar month. The earliest date wins a tie. |
| Drawdown pause | Pause after a 10% decline from the current swing high, measured at the close. Resume after an 8% rebound from the lowest close during the pause and begin tracking a new high. The state at the close before the monthly high determines whether to skip the month. Skipped contributions are never made up. |
| Dip buying | Keep the monthly purchase. At 10%, 20% and 30% declines from the record closing high, invest an additional $1,000, $2,000 and $3,000, respectively, at the next open. Each level triggers once until a close at or above the old high. Crossing multiple levels triggers all of them. |
| Equal budget | Spread the entire additional budget used by Dip buying evenly across all months on top of the base amount. |
| SMA deviation | Compare the previous month-end close with the 200-day simple moving average through that date. Buy $1,500 when at least 10% below it, $500 when at least 10% above it and $1,000 otherwise. |
| Contrarian | Buy $1,500 after a down month, $500 after an up month and $1,000 after a flat month, using the change between the last two month-end closes. |
| Value averaging | Start with a zero target. Each month multiply the previous target by 1.08^(1/12) and add $1,000. Invest the shortfall relative to the previous month-end balance, up to $3,000. Skip the purchase if the goal is met. This version never sells. |
| Annual step-up | Start at $1,000 per month and raise contributions by 5% every 12 months, compounded from the beginning of the selected period. |

**The monthly high and the full dip-buying budget are only known in hindsight.** Every monthly purchase uses the high. Only additional dip orders use the next opening price. This convention stress-tests the purchase price and cannot be implemented in advance.

The SMA and contrarian rules share the same adjustment percentage. Both use split-adjusted closes without dividends and fall back to the base amount when price history is insufficient. Earlier observations initialize signals. Holdings and contributions start at zero. The growth target is a modeling assumption.

## Reading the results

- **Final value** is shares multiplied by the final closing price plus retained cash. **Profit** subtracts total contributions. Money left outside the account during a pause is excluded.
- **Total return** divides profit by actual contributions. Deposits occur on different dates, so simply taking a root of the cumulative growth factor does not give an annualized return.
- **XIRR** is the annual rate that gives the dated cash flows a net present value of zero using actual dates and a 365-day year. Contributions are negative and final value is positive. A dash means no valid rate is available. Short periods can produce misleading annualized figures.
- **Budget gap** equals the strategy’s final value minus the base plan’s final value scaled by their contribution ratio. With fractional shares and no fixed fees, this is equivalent to comparing each plan against its own total spread evenly over monthly highs. A positive gap means the plan finished ahead. The Equal budget row specifically matches Dip buying. Deposit dates still differ, and the comparison ignores the cost of keeping cash available.

## Historical example

[View January 2017 through December 2026](https://kim010010110110100101101101.github.io/SP500/?lang=en&start=2017-01&end=2026-12). This snapshot ends on **2026-12-24**, covers 120 calendar months and reinvests dividends. Dollar values are rounded. The last month was still in progress, so newer data can change the live results.

| Plan | Contributions | Final value | Profit | Total return | Annual XIRR |
| --- | ---: | ---: | ---: | ---: | ---: |
| Monthly high | $120,000 | $248,089 | $128,089 | 106.74% | 14.07% |
| Drawdown pause | $112,000 | $231,453 | $119,453 | 106.65% | 14.01% |
| Dip buying | $135,000 | $289,700 | $154,700 | 114.59% | 14.55% |
| Equal budget | $135,000 | $279,100 | $144,100 | 106.74% | 14.07% |
| SMA deviation | $109,000 | $230,597 | $121,597 | 111.56% | 14.19% |
| Contrarian | $99,000 | $197,950 | $98,950 | 99.95% | 14.18% |
| Value averaging | $79,738 | $198,638 | $118,900 | 149.11% | 14.67% |
| Annual step-up | $150,935 | $296,162 | $145,227 | 96.22% | 14.07% |

Drawdown pause skipped 8 months. Dip buying placed 10 additional orders and contributed $15,000 more than the base plan. With $135,000 invested in each plan, Dip buying finished $10,600 ahead of Equal budget.

Value averaging invested in only 49 months and earned an annual XIRR of 14.67%. Its ending balance was lower than the base plan’s. Consider annualized return alongside contributions and final value.

## Prices, assumptions and updates

- [Yahoo Finance history for SPY](https://finance.yahoo.com/quote/SPY/history/) supplies the [daily dataset](docs/data/spy.json). Each row contains the trading date in New York, open, high, low, close and cash distribution per share. Prices already reflect splits.
- The simulation uses USD and permits fractional shares. Only shares held before the ex-date receive the distribution. By default dividends are reinvested at the ex-date close. You can also retain them as cash. The model ignores payment delays, taxes, exchange rates, cash interest, fees and slippage.
- Only completed sessions are included. The current monthly high and its date may change. Historical simulations are for research only. They do not predict future returns or constitute investment advice.
- [GitHub Actions](.github/workflows/pages.yml) runs on the first day of each month at 01:37 UTC (09:37 Beijing time) through the previous month’s last trading session. Manual runs fetch the latest completed session. Code pushes test and publish without fetching new prices.
- The workflow validates the history, runs tests, builds the offline file and deploys to GitHub Pages. If an update fails, the last successful version stays online. GitHub may pause scheduled workflows in inactive public repositories.

## Running locally

Use Node.js 22 or newer. No npm dependencies are required.

```sh
npm test
node scripts/report.mjs 120
npm run preview
```

Open [the English preview](http://127.0.0.1:4173/?lang=en). Run these commands to refresh local prices and rebuild the bilingual standalone page.

```sh
npm run refresh
npm test
npm run build
```

- The [backtest engine](docs/assets/engine.js) processes daily trades, holdings and distributions, then records monthly balances.
- [Automated tests](tests/engine.test.mjs) cover prices, drawdown rules, signals, dividends, data coverage, XIRR and consistency between languages.
- [Optional browser tests](tests/browser.py) require Python, Playwright and Chrome or Chromium. Run `python tests/browser.py` for the offline page or append the site URL for a hosted build.
