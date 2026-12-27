"""Optional Playwright checks. Run with a local Chrome installation, community Chromium, or a URL."""
import pathlib
import sys
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parents[1]
URL = sys.argv[1] if len(sys.argv) > 1 else (ROOT / "标普500定投策略对比_展示页.html").as_uri()


def verify_tooltip(page, width):
    plot = page.locator('#plot')
    tip = page.get_by_role('tooltip')
    plot.scroll_into_view_if_needed()
    box = plot.bounding_box()
    first = {'x': 2, 'y': 8}
    last = {'x': box['width'] - 2, 'y': box['height'] - 12}
    mobile = width < 760

    def check_position():
        bounds = tip.bounding_box()
        assert bounds and page.inner_text('#chartTooltip time') == page.inner_text('#legend-title')
        assert page.inner_text('#guideDate') == page.inner_text('#legend-title')[:7]
        for axis, size in [('x','width'), ('y','height')]:
            assert bounds[axis] >= box[axis] - 1
            assert bounds[axis] + bounds[size] <= box[axis] + box[size] + 1

    assert not tip.is_visible()
    if not mobile:
        plot.hover(position=first)
        check_position()
        assert '—' in tip.inner_text()
        assert '$1,000.00' in tip.inner_text()
        page.mouse.move(0, 0)
        assert not tip.is_visible() and not page.is_visible('#guideDate')
    point = plot.tap if mobile else plot.click
    point(position=last)
    check_position()
    end = page.inner_text('#legend-title')
    for word in ['月高定投','总资产','累计投入','$120,000.00','净收益','收益率','较上月']:
        assert word in tip.inner_text()
    if not mobile:
        plot.hover(position=first)
        page.mouse.move(0, 0)
        assert page.inner_text('#legend-title') == end and tip.is_visible()
    point(position=last)
    assert not tip.is_visible()
    page.click('[data-metric=profit]')
    point(position=first)
    assert '净收益' in page.inner_text('.tip-main')
    page.click('[data-metric=value]')



def verify_language(page):
    import re
    from urllib.parse import parse_qs, urlparse

    def no_chinese(text):
        assert not re.search(r'[\u3400-\u9fff]', text), text[:240]

    assert page.get_attribute('html', 'lang') == 'zh-CN'
    page.click('[data-months="60"]')
    page.click('#row-extra')
    page.click('[data-metric=profit]')
    balance = page.inner_text('#val-high')
    page.click('#language')
    assert page.get_attribute('html','lang') == 'en'
    assert '60 mo' in page.inner_text('#context')
    assert page.inner_text('#val-high') == balance
    assert page.locator('#legend [aria-pressed=true]').count() == 2
    assert page.get_attribute('[data-metric=profit]', 'aria-pressed') == 'true'
    if URL.startswith('http'):
        assert parse_qs(urlparse(page.url).query)['lang'] == ['en']
        page.reload(timeout=35000)
        page.wait_for_selector('#plot svg')
        assert page.get_attribute('html','lang') == 'en'
        assert page.inner_text('#val-high') == balance
    page.focus('#plot')
    page.keyboard.press('ArrowLeft')
    assert 'Dip buying' in page.inner_text('#chartTooltip')
    no_chinese(page.inner_text('main'))
    no_chinese(page.inner_text('nav'))
    page.keyboard.press('Escape')
    page.click('#config')
    no_chinese(page.inner_text('#settings'))
    page.select_option('#start-picker select[aria-label="Start year"]','2020')
    page.select_option('#start-month','01')
    page.select_option('#end-picker select[aria-label="End year"]','2022')
    page.select_option('#end-month','06')
    page.fill('[name=amount]','1500')
    page.select_option('[name=dividend]', 'no')
    page.click('[type=submit]')
    assert '30 mo' in page.inner_text('#context')
    assert 'Cash dividends' in page.inner_text('#context')
    assert '$45,000' in page.inner_text('#summary')
    with page.expect_download() as dl:
        page.click('#export')
    csv = dl.value.path().read_text(encoding='utf-8-sig')
    no_chinese(csv)
    assert 'Annual step-up' in csv and 'XIRR' in csv and 'Total return' in csv
    page.click('nav a[href="#method"]')
    page.wait_for_selector('#rules h2')
    no_chinese(page.inner_text('main'))
    assert '365-day' in page.inner_text('#rules') and 'cash' in page.inner_text('#rules')
    page.click('nav a[href="#orders"]')
    page.wait_for_selector('#trades tbody')
    for strategy in ['high','pause','ma','change','even','value','growth','extra']:
        page.select_option('#strategy',strategy)
        no_chinese(page.inner_text('#orders'))
    page.select_option('#event',label='Extra buy')
    with page.expect_download() as dl:
        page.click('#download-trades')
    log = dl.value.path().read_text(encoding='utf-8-sig')
    no_chinese(log)
    assert 'next open' in log
    page.click('#language')
    assert page.input_value('#strategy') == 'extra' and page.input_value('#event') == '加仓'
    assert '次日开盘' in page.inner_text('#trades')
    assert '30 个月' in page.inner_text('#context')
    assert 'lang=en' not in page.url
    page.goto(URL,timeout=35000)
    page.wait_for_selector('#plot svg')
    assert page.get_attribute('html','lang') == 'zh-CN'


def exercise(page, width):
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('response', lambda r: errors.append(str(r.status)+' '+r.url) if r.status >= 400 else None)
    page.set_default_timeout(8000)
    page.goto(URL, timeout=35000)
    page.wait_for_selector('#plot svg')
    assert page.locator('#summary tbody tr').count() == 8
    assert page.locator('#strategy option').count() == 8
    assert '同本金差额' in page.inner_text('#summary')
    assert page.locator('#legend [aria-pressed=true]').count() == 1
    assert page.get_attribute('#row-high', 'aria-pressed') == 'true'
    assert page.locator('#plot circle:not(#dot-cost)').count() == 1
    assert page.locator('#dot-high').count() == 1
    assert page.inner_text('#toggle') == '全部显示'
    assert '120 个月' in page.inner_text('#context')
    assert page.evaluate('document.documentElement.scrollWidth') <= width
    print(width, page.inner_text('#updated'), page.inner_text('#val-high').replace('\n',' '))
    verify_language(page)
    verify_tooltip(page,width)
    page.click('#pair')
    if URL.startswith('http'):
        page.reload(timeout=30000)
        page.wait_for_selector('#plot svg')
    assert page.locator('#legend [aria-pressed=true]').count() == 2
    assert page.locator('#dot-extra, #dot-even').count() == 2
    page.focus('#plot')
    page.keyboard.press('ArrowLeft')
    tip = page.get_by_role('tooltip')
    assert '回撤加仓' in tip.inner_text() and '同本金平摊' in tip.inner_text()
    assert '月高定投' not in tip.inner_text()
    page.keyboard.press('Escape')
    page.click('#toggle')
    if URL.startswith('http'):
        page.reload(timeout=30000)
        page.wait_for_selector('#plot svg')
    assert page.locator('#legend [aria-pressed=true]').count() == 8
    page.focus('#plot')
    page.keyboard.press('ArrowLeft')
    assert tip.locator('.dot').count() == 8
    assert tip.locator('b').count() == 9
    assert tip.bounding_box()['height'] < page.locator('#plot').bounding_box()['height']
    page.keyboard.press('Escape')
    page.click('#row-high')
    assert page.locator('#legend [aria-pressed=true]').count() == 7
    page.click('#toggle')
    page.click('#toggle')
    assert page.locator('#legend [aria-pressed=true]').count() == 1
    page.click('[data-metric=roi]')
    assert not page.is_visible('#principal')
    page.focus('#plot')
    page.keyboard.press('ArrowLeft')
    assert page.inner_text('#legend-title') != '期末表现'
    assert '个百分点' in tip.inner_text() and '收益率' in tip.inner_text()
    page.keyboard.press('Escape')
    assert not tip.is_visible()
    assert page.inner_text('#legend-title') == '期末表现'
    page.click('[data-sort=rate]')
    assert page.locator('[aria-sort=descending]').count() == 1
    with page.expect_download() as dl:
        page.click('#export')
    csv = dl.value.path().read_text(encoding='utf-8-sig')
    assert len(csv.splitlines()) == 9 and '年化 XIRR' in csv
    assert '同本金差额' in csv and '价值平均' in csv and '均线偏离' in csv
    page.click('[data-log=extra]')
    page.wait_for_selector('#orders #trades tbody')
    assert page.input_value('#strategy') == 'extra'
    page.select_option('#event', '加仓')
    assert '次日开盘' in page.inner_text('#trades')
    with page.expect_download() as dl:
        page.click('#download-trades')
    assert '次日开盘' in dl.value.path().read_text(encoding='utf-8-sig')
    page.select_option('#strategy','pause')
    page.select_option('#event','暂停')
    assert '本月跳过' in page.inner_text('#trades')
    for strategy, reason in [('ma', '日均线'), ('change', '上月价格'), ('value', '上月末'), ('growth', '每满 12 个月')]:
        page.select_option('#strategy',strategy)
        assert reason in page.inner_text('#trades')
    page.click('nav a[href="#method"]')
    page.wait_for_selector('#method h2')
    assert '同本金平摊' in page.inner_text('#rules')
    page.click('nav a[href="#compare"]')
    page.click('[data-months="60"]')
    assert '60 个月' in page.inner_text('#context')
    page.click('#config')
    page.fill('[name=amount]','1500')
    page.fill('[name=start]','2020-01')
    page.fill('[name=end]','2022-06')
    page.fill('[name=step]','8')
    page.fill('[name=maDays]','100')
    page.fill('[name=tilt]','25')
    page.fill('[name=targetGrowth]','0')
    page.fill('[name=raise]','0')
    page.select_option('[name=dividend]','no')
    assert '−24%' in page.inner_text('#tiers')
    page.click('[type=submit]')
    assert '30 个月' in page.inner_text('#context') and '$45,000' in page.inner_text('#summary')
    if URL.startswith('http'):
        page.reload(timeout=30000)
        page.wait_for_selector('#plot svg')
        assert '30 个月' in page.inner_text('#context')
    assert '100 日均线' in page.inner_text('#row-ma')
    assert '25%' in page.inner_text('#row-change')
    assert '0%' in page.inner_text('#row-value')
    assert page.inner_text('#val-growth') == page.inner_text('#val-high')
    page.click('#config')
    page.click('#reset')
    page.click('[type=submit]')
    page.click('[data-months="0"]')
    assert '1993-01-29' in page.inner_text('#context')
    page.click('[data-metric=value]')
    assert page.evaluate('document.documentElement.scrollWidth') <= width
    assert not errors, errors
    print('OK',width)


with sync_playwright() as p:
    try:
        browser = p.chromium.launch(channel='chrome')
    except Exception:
        browser = p.chromium.launch()
    for w in [1420, 390]:
        tab = browser.new_page(viewport={'width':w,'height':900}, is_mobile=w<760, has_touch=w<760)
        exercise(tab,w)
        tab.close()
    browser.close()
