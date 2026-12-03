// 申請書・見積書作成（住宅改修・特定福祉用具）から「受注残に入れる」機能はなくした（ユーザーの指示「受注残にいれる機能はなくす」2026-12-02）。
// 申請書・見積書作成がこの端末に案件のまとめ（taiyo-jutaku-sales-v1・taiyo-tokutei-sales-v1）を書いたままでも、
// 「受注残に入れる」のお知らせは出ず（入っていない売上のお知らせは出る）、受注残には何も書かず、画面はふつうに動くことをブラウザで確かめる（本番の Firebase にはつながない：にせの Firestore）。
//   sh test/harness/setup.sh /tmp/progress-harness
//   node test/e2e-no-taiyo-link.mjs /tmp/progress-harness <画像を置くフォルダ>
// 架空の値だけ（見本 花子 など）。Playwright は PLAYWRIGHT（index.mjs の場所）か /opt/node-tools の既定の場所
import assert from 'node:assert/strict';
import {mkdirSync, readFileSync} from 'node:fs';
import path from 'node:path';
import {openProgress} from './harness/open.mjs';

const {chromium} = await import(process.env.PLAYWRIGHT ?? '/opt/node-tools/node_modules/playwright/index.mjs');
const [harness = '/tmp/progress-harness', out = '/tmp/progress-e2e'] = process.argv.slice(2);
mkdirSync(out, {recursive: true});
const lib = path.join(harness, 'lib');
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const log = (s) => console.log(`• ${s}`);

const APP = 'artifacts/solar-silver-yukuhashi-test/public/data';
const branch = JSON.stringify({id: 'yukuhashi', name: '行橋営業所', accessKey: 'test'});
const manual = {customerName: '見本 一郎', careHomeName: '見本居宅', category: '住宅改修', source: '居宅', amount: 50000, status: '未売上', isCarryOver: false, isMoveToPrevious: false, isApplying: false, completionDocumentSubmittedDate: '', billingType: 'full', targetMonth: '2026-12', salespersonId: 1, createdAt: '2026-12-01T00:00:00.000Z'};
// 前の版で入れた行（taiyoLink・taiyoSynced を持つ）。金額が変わっても書きかえない
const linkedBefore = {...manual, customerName: '見本 花子', amount: 120000, taiyoLink: 'jutaku:j1', taiyoSynced: {customerName: '見本 花子', careHomeName: '見本居宅', amount: 120000, salespersonId: 1, targetMonth: '2026-12'}};
const seedFS = {
  [`${APP}/staff/1`]: {id: 1, name: '見本 太郎', orderIndex: 0},
  [`${APP}/orders/order_manual`]: manual,
  [`${APP}/orders/order_linked`]: linkedBefore,
};
const summary = (rows) => JSON.stringify({v: 1, updatedAt: Date.now(), rows});
const local = {
  solar_silver_branch_setting: branch,
  'taiyo-jutaku-sales-v1': summary([
    {id: 'j1', customer: '見本 花子', staff: '見本 太郎', careOffice: '見本居宅', month: '2026-12', amount: 150000, office: '行橋営業所'},
    {id: 'j2', customer: '見本 二子', staff: '見本 太郎', careOffice: '見本地域包括支援センター', month: '2026-12', amount: 80000, office: '行橋営業所'},
  ]),
  'taiyo-tokutei-sales-v1': summary([{id: 't1', customer: '見本 三子', staff: '例題 二郎', careOffice: '', month: '2026-12', amount: 28000, office: '行橋営業所'}]),
};

const browser = await chromium.launch({env: {...process.env, LANG: 'C.UTF-8', LC_ALL: 'C.UTF-8'}});
for (const [name, viewport] of [['pc', {width: 1366, height: 900}], ['phone', {width: 390, height: 844}]]) {
  const {ctx, page, errors, blocked} = await openProgress(browser, {lib, html, seedFS, local, viewport});
  await page.getByText('受注残・進捗管理表').first().waitFor({timeout: 20000});
  await page.getByText('行橋営業所 合計・見込み').first().waitFor({timeout: 20000});
  await page.evaluate(() => window.dispatchEvent(new Event('focus'))); // 前は画面に戻ったときに読み直していた
  await page.waitForTimeout(1500);
  assert.equal(await page.getByRole('region', {name: '申請書・見積書作成から届いた案件'}).count(), 0);
  assert.equal(await page.getByText('申請書・見積書作成から届いています').count(), 0);
  assert.equal(await page.getByRole('button', {name: /受注残に入れる/}).count(), 0);
  // 受注残に入っていない売上のお知らせ（見るだけ。2026-12-03）：この月の 見本 二子（住宅改修）・見本 三子（特定福祉用具）。見本 花子は前に入れた行がある
  const notice = page.getByRole('status', {name: '受注残に入っていない売上'});
  await notice.waitFor({timeout: 5000});
  const text = await notice.innerText();
  assert.match(text, /見本 二子/);
  assert.match(text, /見本 三子/);
  assert.doesNotMatch(text, /見本 花子/);
  await notice.screenshot({path: path.join(out, `missing-${name}.png`)});
  await notice.getByRole('button', {name: '閉じる'}).click();
  assert.equal(await notice.count(), 0);
  // 受注残は書きかえない（足さない・前に入れた行も直さない）
  const writes = await page.evaluate(() => (window.__fakeWrites || []).filter((w) => w.path.includes('/orders/')));
  assert.deepEqual(writes, []);
  const fs = await page.evaluate(() => window.__fakeFS);
  assert.deepEqual(fs[`${APP}/orders/order_manual`], manual);
  assert.deepEqual(fs[`${APP}/orders/order_linked`], linkedBefore);
  assert.equal(Object.keys(fs).filter((k) => k.includes('/orders/')).length, 2);
  // 受注残一覧はふつうに出る（前に入れた行もそのまま見える）
  await page.getByRole('button', {name: '受注残一覧'}).click();
  await page.locator('input[value="見本 花子"]').first().waitFor({timeout: 10000});
  await page.getByRole('button', {name: '営業所合計'}).click();
  await page.getByText('行橋営業所 合計・見込み').first().waitFor();
  await page.screenshot({path: path.join(out, `no-link-${name}.png`)});
  if (name === 'phone') assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 0);
  assert.deepEqual(errors, []);
  assert.deepEqual(blocked, []);
  await ctx.close();
  log(`${name}：申請書・見積書作成のまとめがあってもお知らせは出ない・受注残は書きかえない・画面は動く OK`);
}
await browser.close();
console.log('e2e-no-taiyo-link: all OK');
