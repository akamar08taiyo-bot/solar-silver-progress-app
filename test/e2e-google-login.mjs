// Google ログイン（にせの Firebase。本番にはつながない）と、members の登録で営業所のデータを開くことを確かめる。
//   sh test/harness/setup.sh /tmp/progress-harness
//   node test/e2e-google-login.mjs /tmp/progress-harness <画像を置くフォルダ>
// 架空の値だけ（見本 花子・example.com など）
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

const APP = 'artifacts/solar-silver-oita-test/public/data';
const member = {uid: 'g1', email: 'mihon@example.com', providerData: [{providerId: 'google.com'}]};
const stranger = {uid: 'g2', email: 'tanin@example.com', providerData: [{providerId: 'google.com'}]};
const seed = () => ({
  'members/mihon@example.com': {branchId: '大分', branchName: '大分営業所', appId: 'solar-silver-oita-test'},
  [`${APP}/staff/1`]: {id: 1, name: '見本 太郎', orderIndex: 0},
  [`${APP}/orders/o1`]: {customerName: '見本 花子', careHomeName: '見本居宅', category: '住宅改修', source: '居宅', amount: 50000, status: '未売上', isCarryOver: false, billingType: 'full', targetMonth: '2026-12', salespersonId: 1, createdAt: '2026-12-01T00:00:00.000Z'},
});
const readPaths = (page) => page.evaluate(() => (window.__fakeWrites || []).map((w) => w.path));
const browser = await chromium.launch();

// 1. 未ログイン → ログイン画面。アクセスコードの欄はない
{
  const {ctx, page, errors} = await openProgress(browser, {lib, html, seedFS: seed(), googleUser: member});
  await page.getByRole('button', {name: 'Google でログイン'}).waitFor({timeout: 20000});
  assert.equal(await page.getByPlaceholder(/アクセスコード/).count(), 0);
  await page.screenshot({path: path.join(out, '1-login.png')});
  log('未ログインはログイン画面（アクセスコードの欄なし）');
  // 2. 登録した人がログイン → 自分の営業所のデータ
  await page.getByRole('button', {name: 'Google でログイン'}).click();
  await page.getByText('大分営業所 合計・見込み').first().waitFor({timeout: 20000});
  await page.screenshot({path: path.join(out, '2-member.png')});
  const writes = await readPaths(page);
  assert.ok(!writes.some((w) => w.includes('head-office')), '本社の一覧には書かない');
  assert.ok(writes.some((w) => w.startsWith(`${APP}/loginHistory/`)), 'ログインの記録は自分の営業所に書く');
  assert.deepEqual(errors, []);
  log('登録した人は members の営業所（大分）のデータが開く・本社の一覧には書かない');
  // 3. ログアウト → ログイン画面
  await page.getByRole('button', {name: 'ログアウト'}).click();
  await page.getByRole('button', {name: 'Google でログイン'}).waitFor({timeout: 20000});
  log('ログアウトでログイン画面に戻る');
  await ctx.close();
}
// 4. 登録していない人 → 「まだ使えません」とメールアドレス。データは開かない
{
  const {ctx, page} = await openProgress(browser, {lib, html, seedFS: seed(), authUser: stranger});
  await page.getByText('このアカウントはまだ使えません').waitFor({timeout: 20000});
  assert.ok(await page.getByText('tanin@example.com').isVisible());
  assert.equal(await page.getByText('合計・見込み').count(), 0);
  assert.deepEqual(await readPaths(page), []);
  await page.screenshot({path: path.join(out, '4-not-allowed.png')});
  log('未登録の人はメールアドレスを出して止まる（何も読まない・書かない）');
  await page.getByRole('button', {name: '別のアカウントでログインする'}).click();
  await page.getByRole('button', {name: 'Google でログイン'}).waitFor({timeout: 20000});
  await ctx.close();
}
// 5. 前の版の匿名ログイン・アクセスコードの設定が残っていても使わない
{
  const {ctx, page} = await openProgress(browser, {lib, html, seedFS: seed(),
    authUser: {uid: 'anon', isAnonymous: true, providerData: []},
    local: {solar_silver_branch_setting: JSON.stringify({id: '行橋', name: '行橋営業所', accessKey: 'x'})}});
  await page.getByRole('button', {name: 'Google でログイン'}).waitFor({timeout: 20000});
  assert.equal(await page.getByText('合計・見込み').count(), 0);
  log('匿名ログイン・前の版の営業所設定では開かない');
  await ctx.close();
}
await browser.close();
console.log('OK');
