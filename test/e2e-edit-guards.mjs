// 全体のデバッグ（2026-12-13）で見つけた4つの不具合が戻らないことをブラウザで確かめる。本番の Firebase にはつながない（にせの Firestore）。
//   1. 受注残一覧の欄を押して離れただけ（何も変えていない）では保存しない
//      （前は事業所名の欄を押して離れると区分＝依頼元が「退院/連携室」から「居宅」に、入退院の金額の欄は金額の向きが変わった）。打って変えたときは今までどおり保存する
//   2. 新規案件登録：「半月」を選んだあと、月額・半月のボタンが出ない区分（住宅改修など）にかえて登録しても金額を半分にしない（レンタルの半月は今までどおり半分）
//   3. 上の月の欄を空にしても、表示する月は空にならない（前は「年NaN月度」になり、そのまま登録すると月のない案件ができた）
//   4. マスタ設定：空白だけの名前のスタッフは追加しない
//   sh test/harness/setup.sh /tmp/progress-harness
//   node test/e2e-edit-guards.mjs /tmp/progress-harness          （LOGIN_TEST=1 で login-test.html）
// 架空の値だけ（見本 一郎 など）。Playwright は PLAYWRIGHT（index.mjs の場所）か /opt/node-tools の既定の場所
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import path from 'node:path';
import {openProgress} from './harness/open.mjs';

const {chromium} = await import(process.env.PLAYWRIGHT ?? '/opt/node-tools/node_modules/playwright/index.mjs');
const [harness = '/tmp/progress-harness'] = process.argv.slice(2);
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

const now = new Date();
const MONTH = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
const APP = 'artifacts/solar-silver-yukuhashi-test/public/data';
const base = {isCarryOver: false, isMoveToPrevious: false, isApplying: false, billingType: 'full', targetMonth: MONTH, salespersonId: 1, createdAt: `${MONTH}-01T00:00:00.000Z`};
const seedFS = {
  [`${APP}/staff/1`]: {id: 1, name: '見本', orderIndex: 0},
  // 区分（依頼元）を「退院/連携室」で登録した案件
  [`${APP}/orders/order_a`]: {...base, customerName: '見本 一郎', careHomeName: '例題病院', category: 'レンタル新規', source: '退院/連携室', amount: 8000, status: '未確定'},
  // 前の形の入退院（hospitalPlanAmountMode がない。金額はマイナスのまま入っている）
  [`${APP}/orders/order_h`]: {...base, customerName: '見本 二郎', careHomeName: '', category: '入退院（予定）', source: '居宅', amount: -5000, status: '入院（予定）', isHospitalPlanReflected: false},
};
const local = {solar_silver_branch_setting: JSON.stringify({id: 'yukuhashi', name: '行橋営業所', accessKey: 'test'})};

const browser = await chromium.launch({env: {...process.env, LANG: 'C.UTF-8', LC_ALL: 'C.UTF-8'}});
const {ctx, page, errors, blocked} = await openProgress(browser, {lib, html, seedFS, local});
await page.getByText('行橋営業所 合計・見込み').first().waitFor({timeout: 20000});
const tab = (t) => page.locator('nav').getByRole('button', {name: t, exact: true}).click();
const fs = () => page.evaluate(() => window.__fakeFS);
const orderWrites = () => page.evaluate(() => (window.__fakeWrites || []).filter((w) => w.path.includes('/orders/')));
const rowOf = (id) => page.locator(`tr[data-probe="${id}"]`);
// 行は名前の欄の値で探す（打つと値が変わるので、先に印を付ける）
const mark = async (name, id) => page.locator('tr', {has: page.locator(`input[value="${name}"]`)}).evaluate((tr, id) => tr.setAttribute('data-probe', id), id);

// 1. 押して離れただけでは保存しない
await tab('受注残一覧');
await page.locator('input[value="例題病院"]').waitFor({timeout: 10000});
await mark('見本 一郎', 'a');
await mark('見本 二郎', 'h');
await page.locator('input[value="例題病院"]').click();
await page.keyboard.press('Tab');
await rowOf('a').locator('input').first().click();
await page.keyboard.press('Tab');
await rowOf('h').locator('input[type=number]').click();
await page.keyboard.press('Tab');
await page.waitForTimeout(1200);
assert.deepEqual(await orderWrites(), []);
assert.equal((await fs())[`${APP}/orders/order_a`].source, '退院/連携室');
assert.ok(!('hospitalPlanAmountMode' in (await fs())[`${APP}/orders/order_h`]));
// 打って変えたら保存する（すぐ離れる・Enter・打ったまま待つ）
const amount = rowOf('a').locator('input[type=number]');
await amount.fill('9001');
await page.keyboard.press('Tab');
await page.waitForTimeout(300);
assert.equal((await fs())[`${APP}/orders/order_a`].amount, 9001);
await amount.fill('9003');
await page.waitForTimeout(1100);
assert.equal((await fs())[`${APP}/orders/order_a`].amount, 9003);
const nameInput = rowOf('a').locator('input').first();
await nameInput.click();
await page.keyboard.press('End');
await page.keyboard.type('太');
await page.keyboard.press('Enter');
await page.waitForTimeout(300);
assert.equal((await fs())[`${APP}/orders/order_a`].customerName, '見本 一郎太');
// 保存のあと、変えずにもう一度押して離れても書かない
const n1 = (await orderWrites()).length;
await page.waitForTimeout(1000);
await amount.click();
await page.keyboard.press('Tab');
await page.waitForTimeout(1000);
assert.equal((await orderWrites()).length, n1);
log('押して離れただけでは保存しない・打って変えたら保存する OK');

// 2. 「半月」のあと、ボタンが出ない区分にかえても半分にしない
await tab('登録');
const form = page.locator('form').filter({has: page.getByPlaceholder('お名前')});
await form.getByRole('button', {name: '半月'}).click();
await form.getByRole('button', {name: '住宅改修', exact: true}).click();
assert.equal(await form.getByRole('button', {name: '半月'}).count(), 0);
await page.getByPlaceholder('お名前').fill('例題 三郎');
await page.getByPlaceholder('¥').fill('100000');
await page.getByRole('button', {name: '案件を登録'}).click();
await page.getByPlaceholder('お名前').and(page.locator('input[value=""]')).waitFor({timeout: 5000});
let all = Object.values(await fs());
let d = all.find((o) => o.customerName === '例題 三郎');
assert.deepEqual([d.category, d.amount, d.billingType], ['住宅改修', 100000, 'full']);
// レンタルの半月は今までどおり半分
await form.getByRole('button', {name: 'レンタル新規', exact: true}).click();
assert.equal(await form.getByRole('button', {name: '半月'}).count(), 1);
await page.getByPlaceholder('お名前').fill('例題 四郎');
await page.getByPlaceholder('¥').fill('8000');
await page.getByRole('button', {name: '案件を登録'}).click();
await page.getByPlaceholder('お名前').and(page.locator('input[value=""]')).waitFor({timeout: 5000});
all = Object.values(await fs());
d = all.find((o) => o.customerName === '例題 四郎');
assert.deepEqual([d.category, d.amount, d.billingType], ['レンタル新規', 4000, 'half']);
log('半月のあと住宅改修にかえても半分にしない・レンタルの半月は半分 OK');

// 3. 月の欄を空にしても表示する月はそのまま
const month = page.locator('header input[type=month]');
await month.fill('');
await page.waitForTimeout(300);
assert.equal(await month.inputValue(), MONTH);
assert.doesNotMatch(await page.evaluate(() => document.body.innerText), /NaN/);
await tab('受注残一覧');
await page.locator('input[value="例題 三郎"]').waitFor({timeout: 5000}); // 今月の案件が出たまま
// 月は今までどおり変えられる
const next = new Date(now.getFullYear(), now.getMonth() + 1, 1);
const NEXT = `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}`;
await month.fill(NEXT);
await page.waitForTimeout(300);
assert.equal(await month.inputValue(), NEXT);
assert.equal(await page.locator('input[value="例題 三郎"]').count(), 0);
await month.fill(MONTH);
log('月の欄を空にしても月はそのまま・月は変えられる OK');

// 4. 空白だけの名前のスタッフは追加しない
await tab('マスタ設定');
const staffCount = async () => Object.keys(await fs()).filter((k) => k.includes('/staff/')).length;
await page.getByPlaceholder('新所員名を入力').fill('　 ');
await page.getByRole('button', {name: 'スタッフ追加'}).click();
await page.waitForTimeout(300);
assert.equal(await staffCount(), 1);
await page.getByPlaceholder('新所員名を入力').fill('試験');
await page.getByRole('button', {name: 'スタッフ追加'}).click();
await page.waitForTimeout(300);
assert.equal(await staffCount(), 2);
log('空白だけの名前のスタッフは追加しない OK');

assert.deepEqual(errors, []);
assert.deepEqual(blocked, []);
await ctx.close();
await browser.close();
console.log(`e2e-edit-guards${LOGIN_TEST ? '（login-test.html）' : ''}: all OK`);
