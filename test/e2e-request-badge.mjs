// Google ログインの版（login-test.html）：申請が来ていることが管理者に分かる（ユーザーの指示「申請が来ていることを分かるようにする」2026-12-04）。
//   管理者：上の「利用者の管理」のボタンに「申請 N件」。スマホの幅は上の段に入りきらないので、タブの下の帯。断る（承認する）と消える
//   ふつうの利用者：ボタンも件数も出ない
// 本番の Firebase にはつながない（にせの Firestore）。架空の値だけ。
//   sh test/harness/setup.sh /tmp/progress-harness
//   node test/e2e-request-badge.mjs /tmp/progress-harness <画像を置くフォルダ>
import assert from 'node:assert/strict';
import {mkdirSync, readFileSync} from 'node:fs';
import path from 'node:path';
import {openProgress} from './harness/open.mjs';

const {chromium} = await import(process.env.PLAYWRIGHT ?? '/opt/node-tools/node_modules/playwright/index.mjs');
const [harness = '/tmp/progress-harness', out = '/tmp/progress-e2e'] = process.argv.slice(2);
mkdirSync(out, {recursive: true});
const lib = path.join(harness, 'lib');
const log = (s) => console.log(`• ${s}`);
const page0 = readFileSync(new URL('../login-test.html', import.meta.url), 'utf8');
const htmlFor = (email) => page0.replace('<head>', `<head><script>window.__fakeUser = {uid: 'g-test', email: '${email}', isAnonymous: false, providerData: [{providerId: 'google.com'}]};</script>`);

const APP = 'solar-silver-yukuhashi-test';
const member = (email, name) => ({email, name, branchId: '行橋', branchName: '行橋営業所', appId: APP});
const seed = () => ({
  'admins/mihon@example.com': {},
  'members/mihon@example.com': member('mihon@example.com', '見本 太郎'),
  'members/futsuu@example.com': member('futsuu@example.com', '見本 次郎'),
  'offices/行橋': {branchName: '行橋営業所', appId: APP},
  'accessRequests/shinjin@example.com': {email: 'shinjin@example.com', name: '見本 花子', branchName: '大分営業所', requestedAt: '2026-12-04T01:00:00.000Z'},
  [`artifacts/${APP}/public/data/staff/1`]: {id: 1, name: '見本', orderIndex: 0},
});
const browser = await chromium.launch({env: {...process.env, LANG: 'C.UTF-8', LC_ALL: 'C.UTF-8'}});
const ignore = (e) => /favicon|ERR_FAILED|Failed to load resource/.test(e);

for (const [name, viewport] of [['pc', {width: 1366, height: 900}], ['phone', {width: 390, height: 844}]]) {
  const {ctx, page, errors} = await openProgress(browser, {lib, html: htmlFor('mihon@example.com'), seedFS: seed(), viewport});
  await page.getByText('行橋営業所 合計・見込み').first().waitFor({timeout: 30000});
  // パソコンの幅：上のボタンに件数。スマホの幅：上の段に入りきらないので、タブの下の帯
  const btn = name === 'pc' ? page.getByRole('button', {name: '利用者の管理（申請が1件来ています）'}) : page.locator('[data-request-strip]');
  await btn.waitFor({timeout: 10000});
  assert.ok(await btn.isVisible(), `${name}：申請が来ていることが見える`);
  assert.match(await btn.innerText(), name === 'pc' ? /利用者の管理\s*申請 1件/ : /利用の申請が 1件 来ています/);
  const scroll = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  assert.ok(scroll <= 0, `${name}：横にはみ出さない ${scroll}`);
  await page.screenshot({path: path.join(out, `badge-${name}-1.png`)});
  // 開いて断る → 件数が消える
  await btn.click();
  await page.getByRole('heading', {name: '利用者の管理'}).waitFor();
  await page.getByText('見本 花子').waitFor();
  await page.getByRole('button', {name: '断る'}).click();
  await page.getByText('申請はありません').waitFor({timeout: 5000});
  await page.getByRole('button', {name: '閉じる'}).click();
  await page.getByText('行橋営業所 合計・見込み').first().waitFor({timeout: 10000});
  await page.waitForFunction(() => !document.querySelector('[data-request-badge], [data-request-strip]'), null, {timeout: 5000});
  if (name === 'pc') await page.getByRole('button', {name: '利用者の管理', exact: true}).waitFor();
  assert.deepEqual(errors.filter((e) => !ignore(e)), []);
  await ctx.close();
  log(`${name}：管理者のボタンに「申請 1件」→ 断ると消える OK`);
}

// ふつうの利用者
{
  const {ctx, page, errors} = await openProgress(browser, {lib, html: htmlFor('futsuu@example.com'), seedFS: seed()});
  await page.getByText('行橋営業所 合計・見込み').first().waitFor({timeout: 30000});
  await page.waitForTimeout(500);
  assert.equal(await page.getByRole('button', {name: /利用者の管理/}).count(), 0);
  assert.equal(await page.locator('[data-request-badge]').count(), 0);
  assert.deepEqual(errors.filter((e) => !ignore(e)), []);
  await ctx.close();
  log('ふつうの利用者にはボタンも件数も出ない OK');
}
await browser.close();
console.log('e2e-request-badge OK');
