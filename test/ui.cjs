// Screens and budget rules, with an in-memory stand-in for Db.java. Run: node test/ui.cjs [screenshot folder]
const { chromium } = require('playwright'), assert = require('assert'), path = require('path');
const page_ = 'file://' + path.join(__dirname, '../app/src/main/assets/index.html'), shots = process.argv[2];
const eq = (a, b) => { assert.deepStrictEqual(a, b); console.log('ok  ', JSON.stringify(a)) };
(async () => {
  const b = await chromium.launch(); let data = null, p, c;
  const open = async (when, size = { width: 390, height: 800 }) => {
    if (c) await c.close(); c = await b.newContext({ viewport: size }); p = await c.newPage();
    p.on('pageerror', e => { console.log('PAGE ERROR', e.message); process.exitCode = 1 });
    await p.exposeFunction('keep', d => { data = d });
    await p.clock.install({ time: new Date(when) });
    await p.addInitScript(d => {
      const K = { meta: 'k', pots: 'id', accounts: 'id', months: 'start', entries: 'id' };
      let s = d || { meta: [], pots: [], accounts: [], months: [], entries: [] };
      window.ChillarDb = { load: () => JSON.stringify(s), backup() {}, restore() {}, apply(j) {
        const n = JSON.parse(JSON.stringify(s));
        for (const o of JSON.parse(j)) { const l = n[o.t], k = K[o.t], id = o.row ? o.row[k] : o.del, i = l.findIndex(r => r[k] === id);
          if (o.row) { if (i < 0) l.push(o.row); else l[i] = o.row } else l.splice(i, 1) }
        s = n; window.keep(s); return '' } };
    }, data);
    await p.goto(page_);
  };
  const shot = async n => shots && p.screenshot({ path: `${shots}/${n}.png` });
  const t = s => p.locator(s).innerText(), left = () => t('.month b'), food = () => t('.big');
  const spend = async (a, pot) => { await p.click('#add'); if (pot) await p.click(`#p-pot label:has([value=${pot}])`); await p.fill('#amt', String(a)); await p.click('#save') };
  const tab = k => p.click('#nav-' + k), money = async () => { await tab('money'); const r = await p.locator('.acct b').allInnerTexts(); return r };

  await open('2026-11-24T10:00:00'); await shot('1-setup');
  await p.fill('#o-savings', '5000'); await p.click('[data-act=start]');
  eq([await left(), await food()], ['₹16,000', '₹200']);
  await spend(50); eq([await left(), await food(), await t('.tm')], ['₹15,950', '₹150', 'Tomorrow ₹205.17 +₹5.17']);
  eq(await money(), ['₹15,950', '₹5,000']);
  // transfer: too much is refused, then a real one; budget unaffected
  await p.click('[data-act=save]'); eq(await t('#dt'), 'Spend to Savings'); await p.fill('#amt', '99999'); await p.click('#save'); eq(await t('#pv'), 'Only ₹15,950 in Spend');
  await p.fill('#amt', '2000'); eq(await t('#pv'), 'Spend ₹13,950, Savings ₹7,000'); await shot('3-transfer'); await p.click('#save');
  eq(await money(), ['₹13,950', '₹7,000']);
  await p.click('[data-act=unsave]'); eq(await t('#dt'), 'Savings to Spend'); await p.fill('#amt', '7001'); await p.click('#save'); eq(await t('#pv'), 'Only ₹7,000 in Savings'); await p.fill('#amt', '100'); await p.click('#save');
  await p.click('[data-act=add]'); await p.fill('#amt', '500'); await p.click('#save');
  eq(await money(), ['₹14,550', '₹6,900']); eq(await t('#view h2'), 'Total\n₹21,450'); await shot('4-accounts');
  eq(await p.locator('.acct').nth(1).locator('button').allInnerTexts(), ['Transfer to Spend']); eq(await p.getByText('New account').count(), 0);
  await tab('home'); eq(await left(), '₹15,950');

  await open('2026-11-25T09:00:00'); eq(await food(), '₹205.17');
  await spend(400); eq(await t('.tm'), 'Tomorrow ₹198.21 -₹6.96');
  await spend(2349, 'subs'); eq(await left(), '₹13,201'); await shot('2-home');
  await tab('log'); await shot('5-log'); const n = await p.locator('.tx').count();
  await p.locator('.del').first().click(); eq(await p.locator('.tx').count(), n - 1); await p.click('#toast button'); eq(await p.locator('.tx').count(), n);
  await tab('plan'); await p.fill('#budget', '17000'); eq(await t('#asg'), '₹1,000 unassigned'); await p.fill('#budget', '16000'); await shot('6-plan');
  eq(await p.evaluate(() => onBack()), true); eq(await p.evaluate(() => onBack()), false);

  // left open over midnight, then into the next month: budget resets, accounts stay
  const before = await money(); await p.clock.setSystemTime(new Date('2026-12-24T00:05:00')); await p.evaluate(() => onShow());
  eq(await money(), before); await tab('home'); eq([await left(), await food()], ['₹16,000', '₹193.55']);
  await tab('log'); eq(await t('#view h2'), '24 Dec to 23 Jan\n₹0 spent'); await p.click('[data-act=month][data-id="-1"]'); eq(await t('#view h2'), '24 Nov to 23 Dec\n₹2,799 spent');
  // unopened for months
  await open('2027-03-30T09:00:00'); eq(await left(), '₹16,000'); eq(data.months.length, 5); eq(await money(), before);
  for (const w of [320, 360, 900]) { await p.setViewportSize({ width: w, height: 700 }); for (const k of ['home', 'money', 'log', 'plan']) { await tab(k); assert((await p.evaluate(() => document.documentElement.scrollWidth)) <= w, k + w) } }
  // data from version 1.1: an extra account, money spent from Savings, Savings removed
  data.accounts.push({ id: 'cash', name: 'Cash', pos: 2, gone: 0 }, { id: 'card', name: 'Card', pos: 3, gone: 0 }); data.accounts.find(a => a.id === 'savings').gone = 1;
  const d0 = data.months[4].start, old = { note: '', day: d0, made: 1 };
  data.entries.push({ id: 'o1', kind: 'add', amt: 30000, src: null, dst: 'cash', pot: null, ...old }, { id: 'o2', kind: 'spend', amt: 5000, src: 'card', dst: null, pot: 'food', ...old }, { id: 'o3', kind: 'spend', amt: 1000, src: 'savings', dst: null, pot: 'food', ...old });
  const was = before.map(x => +x.replace(/[^\d.-]/g, '')); await open('2027-03-30T09:00:00');
  const inr = n => '₹' + n.toLocaleString('en-IN'); eq(await money(), [inr(was[0] + 250), inr(was[1] - 10)]);
  await tab('log'); await p.click('[data-id=o3][data-act=edit]'); await p.fill('#amt', '20'); await p.click('#save'); eq(await money(), [inr(was[0] + 250), inr(was[1] - 20)]);
  const n1 = data.entries.length; await open('2027-03-30T10:00:00'); eq(data.entries.length, n1);
  await b.close(); console.log('all passed');
})().catch(e => { console.error(e); process.exit(1) });
