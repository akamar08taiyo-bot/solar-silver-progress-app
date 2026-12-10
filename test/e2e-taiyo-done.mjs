// 施工済・納品済 ⇔ 売上済（ユーザーの指示「申請書の施工済みであったり納品済みの分に関して受注残に転記したときに、受注残管理表の方では売上済みや
// 施工済みって言うふうになっていませんので、その部分も連動するようにしてください。…もし仮に受注管理表で施工済みにした場合は、申請書の方でも施工済みにする」2026-12-10）。
// ・申請書・見積書作成で施工済（住宅改修）・納品済（特定福祉用具）にした案件の、転記した行が売上済になる（開いたとき・申請書・見積書作成がまとめを書きかえたとき）
// ・受注残で売上済にした（時刻が新しい）行は、申請書・見積書作成に渡す（localStorage の taiyo-progress-done-v1）
// ・施工済の案件を「転記」「まとめて転記」すると、はじめから売上済で入る
// 本番の Firebase にはつながない（にせの Firestore）。架空の値だけ（見本 花子 など）。
//   sh test/harness/setup.sh /tmp/progress-harness
//   node test/e2e-taiyo-done.mjs /tmp/progress-harness <画像を置くフォルダ>          （index.html）
//   LOGIN_TEST=1 node test/e2e-taiyo-done.mjs /tmp/progress-harness <画像を置くフォルダ>（login-test.html）
import assert from 'node:assert/strict';
import {mkdirSync, readFileSync} from 'node:fs';
import path from 'node:path';
import {openProgress} from './harness/open.mjs';

const {chromium} = await import(process.env.PLAYWRIGHT ?? '/opt/node-tools/node_modules/playwright/index.mjs');
const [harness = '/tmp/progress-harness', out = '/tmp/progress-e2e'] = process.argv.slice(2);
mkdirSync(out, {recursive: true});
const lib = path.join(harness, 'lib');
const LOGIN_TEST = process.env.LOGIN_TEST === '1';
let html = readFileSync(new URL(LOGIN_TEST ? '../login-test.html' : '../index.html', import.meta.url), 'utf8');
if (LOGIN_TEST) {
  const root = "createRoot(document.getElementById('root')).render(<App />);";
  assert.ok(html.includes(root));
  html = html.replace('<head>', `<head><script>window.__fakeUser = {uid: 'g-test', email: 'mihon@example.com', isAnonymous: false};</script>`);
  html = html.replace(root, "createRoot(document.getElementById('root')).render(<MainApp branchSetting={toBranchSetting({branchId: 'yukuhashi', branchName: '行橋営業所', appId: 'solar-silver-yukuhashi-test'})} />);");
}
const log = (s) => console.log(`• ${s}`);
const tag = LOGIN_TEST ? 'login' : 'index';

const now = new Date();
const MONTH = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
const APP = 'artifacts/solar-silver-yukuhashi-test/public/data';
const branch = JSON.stringify({id: 'yukuhashi', name: '行橋営業所', accessKey: 'test'});
const T0 = Date.now() - 60_000; // 受注残で売上済にした時刻（申請書・見積書作成の施工済の時刻より新しい）
const order = (customerName, category, status, taiyoLinks, extra = {}) => ({customerName, careHomeName: '見本居宅', category, source: '居宅', amount: 30000, status, isCarryOver: false, isMoveToPrevious: false, isApplying: false, completionDocumentSubmittedDate: '', billingType: 'full', targetMonth: MONTH, salespersonId: 1, createdAt: `${MONTH}-01T00:00:00.000Z`, taiyoLinks, ...extra});
const seedFS = {
  [`${APP}/staff/1`]: {id: 1, name: '見本', orderIndex: 0},
  [`${APP}/orders/o_a`]: order('見本 一郎', '住宅改修', '未売上', ['jutaku:j1']), // 申請書・見積書作成で施工済 → 売上済に
  [`${APP}/orders/o_b`]: order('見本 二子', '住宅改修', '売上済', ['jutaku:j2'], {statusAt: T0}), // 受注残で売上済にした → 渡す
  [`${APP}/orders/o_c`]: order('見本 三子', '特定福祉用具販売', '未売上', ['tokutei:t1']), // 特定福祉用具が納品 → 売上済に
  [`${APP}/orders/o_d`]: order('見本 四子', '住宅改修', '未売上', ['jutaku:j4']), // 一覧で売上済にする → 渡す
};
const row = (id, customer, extra = {}) => ({id, customer, staff: '見本 太郎', careOffice: '見本居宅', month: MONTH, amount: 30000, total: 33000, office: '行橋営業所', ...extra});
const jutaku = (rows) => JSON.stringify({v: 1, updatedAt: Date.now(), rows, tokuteiMonths: {}, tokuteiDone: {}, tokuteiDoneAt: {}});
const local = {
  solar_silver_branch_setting: branch,
  'taiyo-jutaku-sales-v1': jutaku([
    row('j1', '見本 一郎様邸', {done: true, doneAt: 100}),
    row('j2', '見本 二子様邸', {done: false, doneAt: 0}),
    row('j4', '見本 四子様邸', {done: false, doneAt: 0}),
    row('j5', '見本 五子様邸', {done: true, doneAt: 200}), // 受注残にない（転記すると売上済）
    row('j6', '見本 六子様邸'), // 受注残にない・前の版のまとめ（done なし）
  ]),
  'taiyo-tokutei-sales-v1': JSON.stringify({v: 1, updatedAt: Date.now(), rows: [{id: 't1', customer: '見本 三子', staff: '見本 太郎', careOffice: '見本居宅', month: MONTH, amount: 20000, total: 22000, status: '納品', office: '行橋営業所'}]}),
};

const browser = await chromium.launch({env: {...process.env, LANG: 'C.UTF-8', LC_ALL: 'C.UTF-8'}});
for (const [name, viewport] of [['pc', {width: 1366, height: 900}], ['phone', {width: 390, height: 844}]]) {
  const {ctx, page, errors, blocked} = await openProgress(browser, {lib, html, seedFS, local, viewport});
  await page.getByText('行橋営業所 合計・見込み').first().waitFor({timeout: 20000});
  const fs = (id) => page.evaluate((p) => window.__fakeFS[p], `${APP}/orders/${id}`);
  const pushed = async () => JSON.parse((await page.evaluate(() => localStorage.getItem('taiyo-progress-done-v1'))) || 'null');

  // 開いたら：施工済・納品済の行が売上済に（時刻はまとめの時刻）。受注残で売上済にした行は申請書・見積書作成に渡す
  await page.getByText('申請書・見積書作成の施工済・納品済に合わせて、2件を売上済にしました').first().waitFor({timeout: 5000});
  assert.deepEqual([(await fs('o_a')).status, (await fs('o_a')).statusAt], ['売上済', 100]);
  assert.deepEqual([(await fs('o_c')).status, (await fs('o_c')).statusAt], ['売上済', 0]);
  assert.deepEqual([(await fs('o_b')).status, (await fs('o_b')).statusAt], ['売上済', T0]);
  assert.equal((await fs('o_d')).status, '未売上');
  assert.deepEqual(await pushed(), {v: 1, offices: {行橋営業所: {'jutaku:j2': {done: true, at: T0}}}});
  const writes1 = await page.evaluate(() => window.__fakeWrites.filter((w) => w.path.includes('/orders/')).length);
  assert.equal(writes1, 2); // 直したのは2行だけ（2度書かない）

  // 申請書・見積書作成（別のタブ）で施工済を外した → まとめが書きかわる → 未売上に戻る
  const later = Date.now();
  await page.evaluate(({key, value}) => {
    localStorage.setItem(key, value);
    window.dispatchEvent(new StorageEvent('storage', {key}));
  }, {key: 'taiyo-jutaku-sales-v1', value: jutaku([row('j1', '見本 一郎様邸', {done: false, doneAt: later}), row('j2', '見本 二子様邸', {done: true, doneAt: T0}), row('j4', '見本 四子様邸', {done: false, doneAt: 0}), row('j5', '見本 五子様邸', {done: true, doneAt: 200}), row('j6', '見本 六子様邸')])});
  await page.getByText('申請書・見積書作成の施工済・納品済に合わせて、1件を未売上にしました').first().waitFor({timeout: 5000});
  assert.deepEqual([(await fs('o_a')).status, (await fs('o_a')).statusAt], ['未売上', later]);
  assert.deepEqual(await pushed(), {v: 1, offices: {}}); // 見本 二子は申請書・見積書作成も施工済になったので渡す分はない

  if (name === 'pc') {
    // 受注残の一覧で売上済にする → 状態を変えた時刻を覚え、申請書・見積書作成に渡す
    await page.getByRole('button', {name: '受注残一覧'}).first().click();
    const tr = page.locator('tr').filter({has: page.locator('input[value="見本 四子"]')});
    await tr.locator('select').filter({has: page.locator('option', {hasText: '売上済'})}).selectOption('売上済');
    await page.waitForFunction((p) => window.__fakeFS[p]?.status === '売上済', `${APP}/orders/o_d`);
    const d = await fs('o_d');
    assert.ok(d.statusAt >= later, JSON.stringify(d));
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('taiyo-progress-done-v1') || '{}').offices?.['行橋営業所']?.['jutaku:j4']);
    assert.deepEqual((await pushed()).offices['行橋営業所'], {'jutaku:j4': {done: true, at: d.statusAt}});
    await page.screenshot({path: path.join(out, `done-${tag}-list.png`)});
  }

  // 施工済の案件を転記：はじめから売上済（時刻はまとめの時刻）。前の版のまとめ（done なし）は未売上のまま
  const notice = page.getByRole('status', {name: '受注残に入っていない売上'});
  await notice.waitFor({timeout: 5000});
  const nt = await notice.innerText();
  assert.match(nt, /見本 五子\s*施工済/); // 施工済の印（売上済で入る）
  assert.doesNotMatch(nt, /見本 六子\s*施工済/);
  await notice.getByRole('button', {name: '見本 五子を転記', exact: true}).click();
  await page.getByRole('status', {name: '転記の中身'}).waitFor({timeout: 5000});
  const form = page.locator('form').filter({has: page.getByPlaceholder('お名前')});
  assert.equal(await form.locator('select').filter({has: page.locator('option', {hasText: '売上済'})}).inputValue(), '売上済');
  await page.screenshot({path: path.join(out, `done-${tag}-transfer-${name}.png`)});
  await page.getByRole('button', {name: '案件を登録'}).click();
  await page.getByText('転記して登録しました').first().waitFor({timeout: 5000});
  const added = await page.evaluate(() => window.__fakeWrites.filter((w) => w.kind === 'set' && w.path.includes('/orders/')).map((w) => w.data));
  assert.equal(added.length, 1);
  assert.deepEqual([added[0].customerName, added[0].status, added[0].statusAt, added[0].taiyoLinks], ['見本 五子', '売上済', 200, ['jutaku:j5']]);
  assert.ok(!Object.values(added[0]).includes(undefined), JSON.stringify(added[0]));
  await notice.getByRole('button', {name: '見本 六子を転記', exact: true}).click();
  await page.getByRole('status', {name: '転記の中身'}).waitFor({timeout: 5000});
  assert.equal(await form.locator('select').filter({has: page.locator('option', {hasText: '売上済'})}).inputValue(), '未売上');
  await page.getByRole('button', {name: '転記をやめる'}).click();

  if (name === 'phone') assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 0);
  assert.deepEqual(errors, []);
  assert.deepEqual(blocked, []);
  await ctx.close();
  log(`${name}：施工済・納品済 → 売上済、売上済 → 申請書・見積書作成に渡す、転記ではじめから売上済 OK`);
}

// まとめて転記：施工済の案件は売上済で入る
{
  const {ctx, page, errors, blocked} = await openProgress(browser, {lib, html, seedFS, local, viewport: {width: 1366, height: 900}});
  await page.getByText('行橋営業所 合計・見込み').first().waitFor({timeout: 20000});
  const notice = page.getByRole('status', {name: '受注残に入っていない売上'});
  await notice.waitFor({timeout: 5000});
  await notice.getByRole('button', {name: /^まとめて転記/}).click();
  const dlg = page.getByRole('dialog', {name: 'まとめて転記'});
  await dlg.waitFor({timeout: 5000});
  await dlg.getByRole('button', {name: /件を受注残に登録する$/}).click();
  await page.getByText('2件を受注残に転記しました').first().waitFor({timeout: 5000});
  const added = await page.evaluate(() => window.__fakeWrites.filter((w) => w.kind === 'set' && w.path.includes('/orders/')).map((w) => w.data));
  const by = Object.fromEntries(added.map((d) => [d.customerName, d]));
  assert.deepEqual([by['見本 五子'].status, by['見本 五子'].statusAt], ['売上済', 200]);
  assert.deepEqual([by['見本 六子'].status, 'statusAt' in by['見本 六子']], ['未売上', false]);
  for (const d of added) assert.ok(!Object.values(d).includes(undefined), JSON.stringify(d));
  assert.deepEqual(errors, []);
  assert.deepEqual(blocked, []);
  await ctx.close();
  log('まとめて転記：施工済の案件は売上済 OK');
}
await browser.close();
console.log('e2e-taiyo-done: all OK');
