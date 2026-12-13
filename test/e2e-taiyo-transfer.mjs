// 受注残に入っていない売上のお知らせの「転記」（ユーザーの指示「居宅名や金額、名前を読み取り、そのまま転記できるようにしてください」「重複している分は、除く」2026-12-03）。
// お知らせに居宅名・金額・担当が出て、重複は除き（【実費】の分は別の1件）、「転記」で新規案件登録に入り、「案件を登録」で受注残に1行だけ入る（入ったらお知らせから消える）ことをブラウザで確かめる。
// 本番の Firebase にはつながない（にせの Firestore）。
//   sh test/harness/setup.sh /tmp/progress-harness
//   node test/e2e-taiyo-transfer.mjs /tmp/progress-harness <画像を置くフォルダ>
// 架空の値だけ（見本 花子 など）。Playwright は PLAYWRIGHT（index.mjs の場所）か /opt/node-tools の既定の場所
import assert from 'node:assert/strict';
import {mkdirSync, readFileSync} from 'node:fs';
import path from 'node:path';
import {openProgress} from './harness/open.mjs';

const {chromium} = await import(process.env.PLAYWRIGHT ?? '/opt/node-tools/node_modules/playwright/index.mjs');
const [harness = '/tmp/progress-harness', out = '/tmp/progress-e2e'] = process.argv.slice(2);
mkdirSync(out, {recursive: true});
const lib = path.join(harness, 'lib');
// LOGIN_TEST=1：Google ログインの版（login-test.html）を確かめる。ログインの画面（App）は通らず、行橋の登録（member）で MainApp を開く
const LOGIN_TEST = process.env.LOGIN_TEST === '1';
// login-test.html はケアマネ名を使わない（ユーザーの指示「受注残管理アプリでは、ケアマネ名は不要」2026-12-07）：欄・注意・確かめがなく、転記でも入れない
const CM = !LOGIN_TEST;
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
const branch = JSON.stringify({id: 'yukuhashi', name: '行橋営業所', accessKey: 'test'});
const manual = {customerName: '見本 一郎', careHomeName: '見本居宅', category: '住宅改修', source: '居宅', amount: 50000, status: '未売上', isCarryOver: false, isMoveToPrevious: false, isApplying: false, completionDocumentSubmittedDate: '', billingType: 'full', targetMonth: MONTH, salespersonId: 1, createdAt: `${MONTH}-01T00:00:00.000Z`};
const seedFS = {
  [`${APP}/staff/1`]: {id: 1, name: '見本', orderIndex: 0}, // 担当者は姓だけで登録
  [`${APP}/staff/2`]: {id: 2, name: '試験', orderIndex: 1},
  [`${APP}/orders/order_manual`]: manual,
};
const summary = (rows) => JSON.stringify({v: 1, updatedAt: Date.now(), rows});
const local = {
  solar_silver_branch_setting: branch,
  'taiyo-jutaku-sales-v1': summary([
    {id: 'j1', customer: '見本 一郎様邸', staff: '見本 太郎', careOffice: '見本居宅', month: MONTH, amount: 40000, total: 44000, office: '行橋営業所'}, // 受注残にある
    {id: 'j2', customer: '見本 二子様邸', staff: '見本 太郎', careOffice: '見本地域包括支援センター', careManager: '見本 ケア子', month: MONTH, amount: 181818, total: 200000, office: '行橋営業所'},
    {id: 'j3', customer: '見本 二子【実費】様邸', staff: '見本 太郎', careOffice: '見本地域包括支援センター', month: MONTH, amount: 135273, total: 148800, office: '行橋営業所'},
  ]),
  'taiyo-tokutei-sales-v1': summary([
    {id: 't1', customer: '見本 三子', staff: '例題 二郎', careOffice: '例題居宅', careManager: '例題　ケア男', month: MONTH, amount: 28000, total: 30800, office: '行橋営業所'},
    {id: 't1b', customer: '見本　三子', staff: '例題 二郎', careOffice: '例題居宅', month: MONTH, amount: 28000, total: 30800, office: '行橋営業所'}, // 同じ案件が2つ
  ]),
};

const browser = await chromium.launch({env: {...process.env, LANG: 'C.UTF-8', LC_ALL: 'C.UTF-8'}});
for (const [name, viewport] of [['pc', {width: 1366, height: 900}], ['phone', {width: 390, height: 844}]]) {
  const {ctx, page, errors, blocked} = await openProgress(browser, {lib, html, seedFS, local, viewport});
  await page.getByText('行橋営業所 合計・見込み').first().waitFor({timeout: 20000});
  const notice = page.getByRole('status', {name: '受注残に入っていない売上'});
  await notice.waitFor({timeout: 5000});
  let text = await notice.innerText();
  // 居宅名・金額・担当が読める。重複は除く：見本 一郎は受注残にある、見本 三子は1つだけ。
  // 見本 二子と見本 二子【実費】は別の2件（ユーザーの指示「2件にわける」2026-12-03）
  assert.doesNotMatch(text, /見本 一郎/);
  assert.equal((text.match(/見本 二子/g) || []).length, 2, text);
  assert.equal((text.match(/見本 二子【実費】/g) || []).length, 1, text);
  assert.doesNotMatch(text, /まとめて1件/);
  assert.equal((text.match(/見本地域包括支援センター/g) || []).length, 2, text);
  assert.match(text, /税込 200,000円/);
  assert.match(text, /税込 148,800円/);
  assert.equal((text.match(/見本 三子/g) || []).length, 1, text);
  assert.match(text, /例題居宅/);
  assert.match(text, /住宅改修\s*2件・税込 348,800円/);
  assert.match(text, /特定福祉用具\s*1件・税込 30,800円/);
  assert.equal(await notice.getByRole('button', {name: /を転記$/}).count(), 3);
  await notice.screenshot({path: path.join(out, `transfer-notice-${name}.png`)});
  assert.deepEqual(await page.evaluate(() => (window.__fakeWrites || []).filter((w) => w.path.includes('/orders/'))), []); // 押すまで書かない
  const orderWrites = () => page.evaluate(() => (window.__fakeWrites || []).filter((w) => w.path.includes('/orders/')));

  // 「転記」：新規案件登録に名前・居宅名・金額（税抜）・区分・担当が入る
  await notice.getByRole('button', {name: '見本 二子を転記', exact: true}).click();
  const banner = page.getByRole('status', {name: '転記の中身'});
  await banner.waitFor({timeout: 5000});
  assert.match(await banner.innerText(), /見本 二子（住宅改修）/);
  assert.doesNotMatch(await banner.innerText(), /担当者にいません/);
  await page.getByText('新規案件登録').first().waitFor();
  assert.equal(await page.getByPlaceholder('お名前').inputValue(), '見本 二子');
  assert.equal(await page.getByPlaceholder('居宅名など').inputValue(), '見本地域包括支援センター');
  assert.equal(await page.getByPlaceholder('¥').inputValue(), '181818');
  if (CM) assert.equal(await page.getByPlaceholder('ケアマネジャーの名前').inputValue(), '見本 ケア子');
  else assert.equal(await page.getByPlaceholder('ケアマネジャーの名前').count(), 0);
  assert.doesNotMatch(await banner.innerText(), /ケアマネ名が申請書に入っていません/);
  const form = page.locator('form').filter({has: page.getByPlaceholder('お名前')});
  assert.equal(await form.locator('select').first().inputValue(), '1'); // 担当「見本 太郎」→ 担当者「見本」
  await page.screenshot({path: path.join(out, `transfer-form-${name}.png`)});
  await page.getByRole('button', {name: '案件を登録'}).click();
  await page.getByText('転記して登録しました').waitFor({timeout: 5000});
  let writes = await orderWrites();
  assert.equal(writes.length, 1);
  let d = writes[0].data;
  assert.deepEqual([d.customerName, d.careHomeName, d.category, d.source, d.amount, d.salespersonId, d.targetMonth, d.status], ['見本 二子', '見本地域包括支援センター', '住宅改修', '包括', 181818, 1, MONTH, '未売上']);
  assert.deepEqual(d.taiyoLinks, ['jutaku:j2']);
  assert.equal(d.careManagerName, CM ? '見本 ケア子' : '');
  assert.ok(!Object.values(d).includes(undefined), JSON.stringify(d)); // 本物の Firestore は undefined を受けつけない
  await banner.waitFor({state: 'detached', timeout: 5000});
  // 入ったのでお知らせから消える（重ねて転記できない）。【実費】の分は残る
  await page.waitForTimeout(300);
  text = await notice.innerText();
  assert.equal((text.match(/見本 二子/g) || []).length, 1, text);
  assert.match(text, /見本 二子【実費】/);
  assert.match(text, /住宅改修\s*1件・税込 148,800円/);

  // 【実費】の分も転記できる（お客様名は【実費】つきのまま、金額はその分だけ）
  await notice.getByRole('button', {name: '見本 二子【実費】を転記', exact: true}).click();
  await banner.waitFor({timeout: 5000});
  assert.equal(await page.getByPlaceholder('お名前').inputValue(), '見本 二子【実費】');
  assert.equal(await page.getByPlaceholder('¥').inputValue(), '135273');
  // ケアマネ名が申請書にないときは確かめるように出す
  if (CM) {
    assert.match(await banner.innerText(), /ケアマネ名が申請書に入っていません/);
    assert.equal(await page.getByPlaceholder('ケアマネジャーの名前').inputValue(), '');
  } else assert.doesNotMatch(await banner.innerText(), /ケアマネ/);
  await page.getByRole('button', {name: '案件を登録'}).click();
  await banner.waitFor({state: 'detached', timeout: 5000});
  writes = await orderWrites();
  assert.equal(writes.length, 2);
  d = writes[1].data;
  assert.deepEqual([d.customerName, d.careHomeName, d.category, d.amount, d.salespersonId], ['見本 二子【実費】', '見本地域包括支援センター', '住宅改修', 135273, 1]);
  assert.deepEqual(d.taiyoLinks, ['jutaku:j3']);
  await page.waitForTimeout(300);
  text = await notice.innerText();
  assert.doesNotMatch(text, /見本 二子/);
  assert.match(text, /見本 三子/);

  // 担当が見つからないときは選ぶように出す。「転記をやめる」で消す（書かない）
  await notice.getByRole('button', {name: '見本 三子を転記'}).click();
  await banner.waitFor({timeout: 5000});
  assert.match(await banner.innerText(), /担当「例題 二郎」が担当者にいません。担当者を選んでください/);
  assert.equal(await page.getByPlaceholder('お名前').inputValue(), '見本 三子');
  assert.equal(await page.getByPlaceholder('居宅名など').inputValue(), '例題居宅');
  assert.equal(await page.getByPlaceholder('¥').inputValue(), '28000');
  await banner.getByRole('button', {name: '転記をやめる'}).click();
  await banner.waitFor({state: 'detached', timeout: 5000});
  assert.equal(await page.getByPlaceholder('お名前').inputValue(), '');
  assert.equal((await orderWrites()).length, 2);

  // ふつうの登録（転記でない）は今までどおり（taiyoLinks を持たない）
  await page.getByPlaceholder('お名前').fill('見本 四子');
  await page.getByPlaceholder('¥').fill('12000');
  await page.getByRole('button', {name: '案件を登録'}).click();
  await page.getByText('登録しました').first().waitFor({timeout: 5000});
  const all = await orderWrites();
  assert.equal(all.length, 3);
  assert.equal(all[2].data.customerName, '見本 四子');
  assert.ok(!('taiyoLinks' in all[2].data));
  assert.ok(!Object.values(all[2].data).includes(undefined), JSON.stringify(all[2].data));

  if (name === 'phone') assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 0);
  assert.deepEqual(errors, []);
  assert.deepEqual(blocked, []);
  await ctx.close();
  log(`${name}：居宅名・金額・担当が出る・重複を除く・転記で新規案件登録に入り1行だけ登録・お知らせから消える OK`);
}
// 「まとめて転記」（ユーザーの指示「申請書の居宅名やケアマネ名等を読み取って、一括で転記されるようにする。ケアマネ名が入っていない場合は、確認する」2026-12-04）
for (const [name, viewport] of [['pc', {width: 1366, height: 900}], ['phone', {width: 390, height: 844}]]) {
  const {ctx, page, errors, blocked} = await openProgress(browser, {lib, html, seedFS, local, viewport});
  await page.getByText('行橋営業所 合計・見込み').first().waitFor({timeout: 20000});
  const notice = page.getByRole('status', {name: '受注残に入っていない売上'});
  await notice.waitFor({timeout: 5000});
  const nt = await notice.innerText();
  if (CM) {
    assert.match(nt, /ケアマネ 見本 ケア子/);
    assert.match(nt, /ケアマネ 例題 ケア男/);
    assert.match(nt, /ケアマネ名なし/); // 【実費】の分
  } else assert.doesNotMatch(nt, /ケアマネ/);
  await notice.getByRole('button', {name: 'まとめて転記（3件）'}).click();
  const dlg = page.getByRole('dialog', {name: 'まとめて転記'});
  await dlg.waitFor({timeout: 5000});
  if (CM) assert.equal(await dlg.getByLabel('見本 二子のケアマネ名').inputValue(), '見本 ケア子');
  else assert.doesNotMatch(await dlg.innerText(), /ケアマネ/);
  assert.equal(await dlg.getByLabel('見本 二子の居宅名').inputValue(), '見本地域包括支援センター');
  if (CM) {
    assert.equal(await dlg.getByLabel('見本 三子のケアマネ名').inputValue(), '例題 ケア男');
    assert.equal(await dlg.getByLabel('見本 二子【実費】のケアマネ名').inputValue(), '');
    assert.match(await dlg.getByRole('alert').innerText(), /ケアマネ名が入っていない案件が1件あります/);
  }
  assert.equal(await dlg.getByLabel('見本 二子の担当者').inputValue(), '1'); // 見本 太郎 → 見本
  assert.match(await dlg.innerText(), /「例題 二郎」が担当者にいません/);
  await dlg.getByLabel('見本 三子の担当者').selectOption('2');
  if (name === 'phone') assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 0);
  await page.screenshot({path: path.join(out, `transfer-bulk-${name}.png`)});
  // ケアマネ名がないまま登録しようとすると、もう一度確かめる
  await dlg.getByRole('button', {name: '3件を受注残に登録する'}).click();
  const ask = dlg.getByRole('alertdialog', {name: 'ケアマネ名の確かめ'});
  if (CM) {
    await ask.waitFor({timeout: 5000});
    assert.match(await ask.innerText(), /見本 二子【実費】/);
    assert.deepEqual(await page.evaluate(() => (window.__fakeWrites || []).filter((w) => w.path.includes('/orders/'))), []);
  }
  if (!CM) {
    // login-test.html：確かめずにそのまま登録する
  } else if (name === 'pc') {
    // 戻って入れる → 確かめずに登録できる
    await ask.getByRole('button', {name: '戻って入れる'}).click();
    await dlg.getByLabel('見本 二子【実費】のケアマネ名').fill('見本 ケア子');
    await dlg.getByRole('button', {name: '3件を受注残に登録する'}).click();
  } else {
    await ask.getByRole('button', {name: 'ケアマネ名なしで登録する'}).click();
  }
  await page.getByText('3件を受注残に転記しました').first().waitFor({timeout: 5000});
  await dlg.waitFor({state: 'detached', timeout: 5000});
  const ws = (await page.evaluate(() => (window.__fakeWrites || []).filter((w) => w.path.includes('/orders/')))).map((w) => w.data);
  assert.equal(ws.length, 3);
  const by = Object.fromEntries(ws.map((d) => [d.customerName, d]));
  assert.deepEqual([by['見本 二子'].careHomeName, by['見本 二子'].careManagerName, by['見本 二子'].amount, by['見本 二子'].salespersonId, by['見本 二子'].category, by['見本 二子'].source], ['見本地域包括支援センター', CM ? '見本 ケア子' : '', 181818, 1, '住宅改修', '包括']);
  assert.equal(by['見本 二子【実費】'].careManagerName, CM && name === 'pc' ? '見本 ケア子' : '');
  assert.deepEqual([by['見本 三子'].careManagerName, by['見本 三子'].salespersonId, by['見本 三子'].category, by['見本 三子'].targetMonth], [CM ? '例題 ケア男' : '', 2, '特定福祉用具販売', MONTH]);
  assert.deepEqual(by['見本 三子'].taiyoLinks, ['tokutei:t1']);
  for (const d of ws) assert.ok(!Object.values(d).includes(undefined), JSON.stringify(d));
  // 全部入ったのでお知らせは消える。受注残の一覧の事業所名の下にケアマネ名
  await notice.waitFor({state: 'detached', timeout: 5000});
  assert.deepEqual(errors, []);
  assert.deepEqual(blocked, []);
  await ctx.close();
  log(`${name}：まとめて転記（居宅名・ケアマネ名・担当・ケアマネ名がないときの確かめ）OK`);
}
await browser.close();
console.log('e2e-taiyo-transfer: all OK');
