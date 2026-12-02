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
  // 2b. 開き直す → ログインの画面を出さずに、すぐ営業所の画面（この端末に覚えている）
  await page.reload();
  await page.getByText('大分営業所 合計・見込み').first().waitFor({timeout: 20000});
  assert.equal(await page.getByRole('button', {name: 'Google でログイン'}).count(), 0);
  log('2回目からは、開き直してもログインなしで営業所の画面が開く');
  // 2c. 管理者が登録を消した → 覚えた登録で開いても、裏の確認で止まる
  await page.evaluate(() => { delete window.__fakeFS['members/mihon@example.com']; });
  await page.addInitScript(() => { window.__fakeFS && delete window.__fakeFS['members/mihon@example.com']; });
  await page.reload();
  await page.getByRole('button', {name: '利用を申請'}).waitFor({timeout: 20000});
  assert.equal(await page.evaluate(() => localStorage.getItem('solar_silver_member_cache')), null);
  log('登録を消された人は、覚えた登録があっても止まる');
  await ctx.close();
}
{
  const {ctx, page} = await openProgress(browser, {lib, html, seedFS: seed(), googleUser: member});
  await page.getByRole('button', {name: 'Google でログイン'}).click();
  await page.getByText('大分営業所 合計・見込み').first().waitFor({timeout: 20000});
  // 3. ログアウト → ログイン画面・覚えた登録も消える
  await page.getByRole('button', {name: 'ログアウト'}).click();
  await page.getByRole('button', {name: 'Google でログイン'}).waitFor({timeout: 20000});
  assert.equal(await page.evaluate(() => localStorage.getItem('solar_silver_member_cache')), null);
  await page.reload();
  await page.getByRole('button', {name: 'Google でログイン'}).waitFor({timeout: 20000});
  log('ログアウトでログイン画面に戻り、開き直してもログインが要る');
  await ctx.close();
}
// 4. 登録していない人 → 申請の画面（メールアドレスを出す）。データは開かない
{
  const {ctx, page} = await openProgress(browser, {lib, html, seedFS: seed(), authUser: stranger});
  await page.getByRole('button', {name: '利用を申請'}).waitFor({timeout: 20000});
  assert.ok(await page.getByText('tanin@example.com').isVisible());
  assert.equal(await page.getByText('合計・見込み').count(), 0);
  assert.deepEqual(await readPaths(page), []);
  await page.screenshot({path: path.join(out, '4-not-allowed.png')});
  log('未登録の人は申請の画面で止まる（データは読まない・書かない）');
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
// 6. 申請 → 管理者が営業所を登録（今までのデータを使う）→ 承認 → 申請した画面のまま自動で開く
{
  const boss = {uid: 'g9', email: 'kanri@example.com', displayName: '見本 管理', providerData: [{providerId: 'google.com'}]};
  const seedFS = {
    ...seed(),
    'admins/kanri@example.com': {note: '管理者'},
    // 前の版で大分の端末が書いた、データの置き場所の一覧
    'artifacts/solar-silver-head-office/public/data/branches/solar-silver-oita-test': {appId: 'solar-silver-oita-test', branchId: '大分', branchName: '大分営業所', updatedAt: '2026-11-30T00:00:00Z'},
  };
  delete seedFS['members/mihon@example.com'];
  const {ctx, page, errors} = await openProgress(browser, {lib, html, seedFS, authUser: boss});
  await page.getByRole('button', {name: '利用を申請'}).waitFor({timeout: 20000});
  assert.equal(await page.getByLabel('お名前').inputValue(), '見本 管理');
  await page.getByLabel('営業所').selectOption('大分営業所');
  await page.getByRole('button', {name: '利用を申請'}).click();
  await page.getByText('申請しました（承認待ち）').waitFor({timeout: 20000});
  await page.screenshot({path: path.join(out, '6-requested.png')});
  log('未登録の人は営業所と名前を選んで申請できる（承認待ちと出る）');
  await page.getByRole('button', {name: '利用者の管理（管理者）'}).click();
  await page.getByRole('button', {name: /^営業所/}).click();
  await page.getByLabel('登録する営業所').selectOption('大分営業所');
  await page.getByLabel('データ').selectOption({value: 'solar-silver-oita-test'});
  await page.getByRole('button', {name: '登録', exact: true}).click();
  await page.getByText('大分営業所 を登録しました').waitFor();
  assert.equal((await page.evaluate(() => window.__fakeFS['offices/大分'])).appId, 'solar-silver-oita-test');
  await page.getByRole('button', {name: /^申請/}).click();
  await page.screenshot({path: path.join(out, '6-admin.png')});
  await page.getByRole('button', {name: '承認'}).click();
  await page.getByText('見本 管理 さんを承認しました').waitFor();
  const m = await page.evaluate(() => window.__fakeFS['members/kanri@example.com']);
  assert.equal(m.appId, 'solar-silver-oita-test');
  assert.equal(await page.evaluate(() => window.__fakeFS['accessRequests/kanri@example.com']), undefined);
  // 見積・提案書作成の Realtime Database にも承認を写す（キーは「.」を「,」に）
  assert.deepEqual(await page.evaluate(() => window.__fakeRTDB['members/kanri@example,com']), {office: '大分', name: '見本 管理', email: 'kanri@example.com'});
  log('管理者は営業所を登録（今までのデータを引き継ぐ）して承認できる');
  await page.getByRole('button', {name: '閉じる'}).click();
  await page.getByText('大分営業所 合計・見込み').first().waitFor({timeout: 20000});
  assert.ok(await page.getByRole('button', {name: '利用者の管理'}).isVisible());
  assert.deepEqual(errors, []);
  log('承認されると、そのまま大分のデータが開く（管理者には「利用者の管理」）');
  await ctx.close();
}
await browser.close();
console.log('OK');
