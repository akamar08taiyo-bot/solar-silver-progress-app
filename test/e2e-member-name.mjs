// Google ログインの版（login-test.html）：お名前は漢字のフルネーム（2026-12-08 ユーザーの報告「担当名がGoogleの名前になっている。漢字でフルネームにする」）。
//   利用者の管理：ローマ字の名前（Google の名前のまま）の利用者に「漢字に直す」→ 直すと members の name が変わり、見積・提案書作成（Realtime Database）にも写る
//   申請：ローマ字のままでは承認できない（直す欄が開く）→ 直した名前で承認する
//   利用の申請：Google のローマ字の名前を最初から入れない。ローマ字では申請できない
// 本番の Firebase にはつながない（にせの Firestore・Realtime Database）。架空の値だけ。
//   sh test/harness/setup.sh /tmp/progress-harness
//   node test/e2e-member-name.mjs /tmp/progress-harness <画像を置くフォルダ>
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
const htmlFor = (email, displayName = '') => page0.replace('<head>', `<head><script>window.__fakeUser = {uid: 'g-test', email: '${email}', displayName: '${displayName}', isAnonymous: false, providerData: [{providerId: 'google.com'}]};</script>`);

const APP = 'solar-silver-yukuhashi-test';
const member = (email, name) => ({email, name, branchId: '行橋', branchName: '行橋営業所', appId: APP});
const seed = () => ({
  'admins/mihon@example.com': {},
  'members/mihon@example.com': member('mihon@example.com', 'mihon taro'),
  'members/futsuu@example.com': member('futsuu@example.com', '見本 次郎'),
  'offices/行橋': {branchName: '行橋営業所', appId: APP},
  'accessRequests/shinjin@example.com': {email: 'shinjin@example.com', name: 'mihon hanako', branchName: '行橋営業所', requestedAt: '2026-12-08T01:00:00.000Z'},
  [`artifacts/${APP}/public/data/staff/1`]: {id: 1, name: '見本', orderIndex: 0},
});
const browser = await chromium.launch({env: {...process.env, LANG: 'C.UTF-8', LC_ALL: 'C.UTF-8'}});
const ignore = (e) => /favicon|ERR_FAILED|Failed to load resource/.test(e);
const fs = (page, p) => page.evaluate((p) => window.__fakeFS[p], p);
const rtdb = (page, p) => page.evaluate((p) => (window.__fakeRtdb || {})[p], p);

// 管理者：利用者の名前を直す・申請の名前を直して承認する（パソコンとスマホの幅）
for (const [name, viewport] of [['pc', {width: 1366, height: 900}], ['phone', {width: 390, height: 844}]]) {
  const {ctx, page, errors} = await openProgress(browser, {lib, html: htmlFor('mihon@example.com', 'mihon taro'), seedFS: seed(), viewport});
  await page.getByText('行橋営業所 合計・見込み').first().waitFor({timeout: 30000});
  await (name === 'pc' ? page.getByRole('button', {name: /利用者の管理/}).first() : page.locator('[data-request-strip]')).click();
  await page.getByRole('heading', {name: '利用者の管理'}).waitFor();

  // 申請：ローマ字のまま承認 → 承認しないで直す欄が開く
  await page.getByText('mihon hanako').waitFor();
  assert.equal(await page.getByRole('button', {name: '漢字に直す'}).count(), 1, `${name}：ローマ字の申請に「漢字に直す」`);
  await page.getByRole('button', {name: '承認'}).click();
  const editor = page.getByLabel('お名前（漢字のフルネーム）');
  await editor.waitFor();
  await page.getByText('お名前は漢字のフルネームで入れてください').waitFor();
  assert.equal(await fs(page, 'members/shinjin@example.com'), undefined, `${name}：ローマ字のままでは承認しない`);
  await editor.fill('見本 花子');
  await page.screenshot({path: path.join(out, `member-name-${name}-1-request.png`)});
  await page.getByRole('button', {name: '保存'}).click();
  await page.getByText('見本 花子').waitFor();
  assert.equal((await fs(page, 'accessRequests/shinjin@example.com')).name, 'mihon hanako', `${name}：申請そのものは書きかえない`);
  await page.getByRole('button', {name: '承認'}).click();
  await page.getByText('申請はありません').waitFor({timeout: 5000});
  assert.equal((await fs(page, 'members/shinjin@example.com')).name, '見本 花子', `${name}：直した名前で承認`);
  assert.equal((await rtdb(page, 'members/shinjin@example,com')).name, '見本 花子', `${name}：見積・提案書作成にも直した名前で写る`);

  // 利用者：ローマ字の名前を漢字に直す（ローマ字では保存できない・やめると元のまま）
  await page.getByRole('button', {name: /^利用者/}).click();
  await page.getByText('mihon taro・行橋営業所').waitFor();
  assert.equal(await page.getByRole('button', {name: '漢字に直す'}).count(), 1, `${name}：ローマ字の利用者だけ「漢字に直す」`);
  assert.equal(await page.getByRole('button', {name: '名前を直す'}).count(), 2, `${name}：漢字の利用者は「名前を直す」`);
  await page.getByRole('button', {name: '漢字に直す'}).click();
  await editor.waitFor();
  assert.equal(await editor.inputValue(), 'mihon taro');
  await page.getByRole('button', {name: 'やめる'}).click();
  await page.getByText('mihon taro・行橋営業所').waitFor();
  await page.getByRole('button', {name: '漢字に直す'}).click();
  await editor.fill('mihon taro');
  await page.getByRole('button', {name: '保存'}).click();
  await page.getByText('お名前は漢字のフルネームで入れてください').waitFor();
  assert.equal((await fs(page, 'members/mihon@example.com')).name, 'mihon taro');
  await editor.fill('見本 太郎');
  await page.screenshot({path: path.join(out, `member-name-${name}-2-member.png`)});
  await editor.press('Enter');
  await page.getByText('見本 太郎・行橋営業所').waitFor({timeout: 5000});
  const m = await fs(page, 'members/mihon@example.com');
  assert.equal(m.name, '見本 太郎', `${name}：members の name が変わる`);
  assert.equal(m.branchId, '行橋', `${name}：ほかの項目はそのまま`);
  await page.waitForFunction(() => (window.__fakeRtdb || {})['members/mihon@example,com']?.name === '見本 太郎', null, {timeout: 5000});
  assert.deepEqual(await rtdb(page, 'members/mihon@example,com'), {office: '行橋', name: '見本 太郎', email: 'mihon@example.com'}, `${name}：見積・提案書作成にも写る`);
  assert.equal(await page.getByRole('button', {name: '漢字に直す'}).count(), 0);
  const scroll = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  assert.ok(scroll <= 0, `${name}：横にはみ出さない ${scroll}`);
  await page.screenshot({path: path.join(out, `member-name-${name}-3-done.png`)});
  assert.deepEqual(errors.filter((e) => !ignore(e)), []);
  await ctx.close();
  log(`${name}：申請・利用者のローマ字の名前を漢字に直す（見積・提案書作成にも写る） OK`);
}

// まだ使えない人の申請：Google のローマ字の名前を入れておかない・ローマ字では申請できない
{
  const {ctx, page, errors} = await openProgress(browser, {lib, html: htmlFor('atarashii@example.com', 'atarashii ichiro'), seedFS: seed(), viewport: {width: 390, height: 844}});
  await page.getByRole('heading', {name: '利用の申請'}).waitFor({timeout: 30000});
  const input = page.getByLabel('お名前（漢字のフルネーム）');
  assert.equal(await input.inputValue(), '', 'Google のローマ字の名前は入れない');
  await page.locator('#req-office').selectOption('行橋営業所');
  await input.fill('atarashii ichiro');
  await page.getByRole('button', {name: '利用を申請'}).click();
  await page.getByText('お名前は漢字のフルネームで入れてください').waitFor();
  assert.equal(await fs(page, 'accessRequests/atarashii@example.com'), undefined, 'ローマ字では申請しない');
  await input.fill('例題 一郎');
  await page.getByRole('button', {name: '利用を申請'}).click();
  await page.getByText('申請しました（承認待ち）').waitFor({timeout: 5000});
  assert.equal((await fs(page, 'accessRequests/atarashii@example.com')).name, '例題 一郎');
  await page.screenshot({path: path.join(out, 'member-name-request-form.png')});
  assert.deepEqual(errors.filter((e) => !ignore(e)), []);
  await ctx.close();
  log('利用の申請：ローマ字の Google の名前は入れない・漢字のフルネームで申請 OK');
}
// Google の名前が漢字なら、最初から入れておく
{
  const {ctx, page} = await openProgress(browser, {lib, html: htmlFor('kanji@example.com', '試験 三郎'), seedFS: seed()});
  await page.getByRole('heading', {name: '利用の申請'}).waitFor({timeout: 30000});
  assert.equal(await page.getByLabel('お名前（漢字のフルネーム）').inputValue(), '試験 三郎');
  await ctx.close();
  log('利用の申請：漢字の Google の名前は最初から入る OK');
}
await browser.close();
console.log('e2e-member-name OK');
