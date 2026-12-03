// 受注残に入っていない売上の確かめ（index.html の taiyo-check-begin〜end をそのまま読む）。お客様・担当は架空（見本）
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const code = html.slice(html.indexOf('// taiyo-check-begin'), html.indexOf('// taiyo-check-end'));
const completed = html.match(/^const isCompletedStatus = .*$/m)[0];
const {readTaiyoSales, missingTaiyoSales, taiyoStaffOf, taiyoCheckName} = new Function(`${completed}\n${code}; return {readTaiyoSales, missingTaiyoSales, taiyoStaffOf, taiyoCheckName};`)();
const store = (data) => ({getItem: (k) => (k in data ? JSON.stringify(data[k]) : null)});

test('申請書・見積書作成の売上のうち、その月に受注残にない案件だけ（同じお客様・区分・月の行があれば入っている）', () => {
  const s = store({
    'taiyo-jutaku-sales-v1': {v: 1, rows: [
      {id: 'j1', customer: '見本 花子', staff: '見本 太郎', month: '2026-12', amount: 100000, total: 110000, office: '行橋営業所'},
      {id: 'j2', customer: '例題 一郎', staff: '見本 太郎', careOffice: '例題居宅', month: '2026-12', amount: 50000, total: 55000, office: '行橋営業所'},
      {id: 'j3', customer: '試験 次郎', month: '2027-01', amount: 30000, total: 33000, office: '行橋営業所'},
      {id: 'j4', customer: '他の営業所', month: '2026-12', amount: 1000, total: 1100, office: '苅田営業所'},
    ], tokuteiMonths: {t2: '2026-12'}},
    'taiyo-tokutei-sales-v1': {v: 1, rows: [
      {id: 't1', customer: '見本 花子', month: '2026-12', amount: 20000, total: 22000},
      {id: 't2', customer: '例題 三郎', careOffice: '見本地域包括支援センター', month: '2026-11', amount: 10000, total: 11000},
    ]},
  });
  const sales = readTaiyoSales(s, '行橋営業所');
  assert.deepEqual(sales.map((r) => r.key), ['jutaku:j1', 'jutaku:j2', 'jutaku:j3', 'tokutei:t1', 'tokutei:t2']);
  assert.equal(sales[1].careHome, '例題居宅'); // 居宅名（careOffice）も読む
  const orders = [
    {customerName: '見本　花子 様', category: '住宅改修', targetMonth: '2026-12', status: '売上済'}, // すき間・様のちがいは同じ
    {customerName: 'x', category: '特定福祉用具販売', targetMonth: '2026-12', taiyoLink: 'tokutei:t1'}, // 前に入れた行
  ];
  const missing = missingTaiyoSales(sales, orders, '2026-12');
  assert.deepEqual(missing.map((r) => [r.customer, r.category, r.careHome, r.amount, r.total]), [
    ['例題 一郎', '住宅改修', '例題居宅', 50000, 55000],
    ['例題 三郎', '特定福祉用具販売', '見本地域包括支援センター', 10000, 11000],
  ]);
  assert.deepEqual(missing[0].keys, ['jutaku:j2']);
  assert.deepEqual(missingTaiyoSales(sales, orders, '2027-01').map((r) => r.customer), ['試験 次郎']);
  assert.deepEqual(readTaiyoSales(store({}), '行橋営業所'), []);
});

test('重複している分は除く（受注残のほかの月の行・転記した行、まとめの中の同じ案件）。【実費】の分は別の1件', () => {
  const s = store({
    'taiyo-jutaku-sales-v1': {v: 1, rows: [
      {id: 'a', customer: '見本 花子様邸', staff: '見本 太郎', careOffice: '見本居宅', month: '2026-12', amount: 181818, total: 200000},
      {id: 'b', customer: '見本 花子【実費】様邸', staff: '見本 太郎', careOffice: '見本居宅', month: '2026-12', amount: 135273, total: 148800},
      {id: 'c', customer: '例題 一郎', month: '2026-12', amount: 50000, total: 55000},
      {id: 'c2', customer: '例題　一郎', month: '2026-12', amount: 50000, total: 55000}, // 同じ案件が2つ
      {id: 'd', customer: '試験 次郎', month: '2026-12', amount: 70000, total: 77000}, // 受注残では次月へ移した（まだ売上済でない）
      {id: 'e', customer: '試験 三郎', month: '2026-12', amount: 40000, total: 44000}, // 受注残では前の月に売上済（同じ金額）
      {id: 'f', customer: '試験 四郎', month: '2026-12', amount: 60000, total: 66000}, // 前の月に売上済（ちがう金額）＝別の案件
      {id: 'g', customer: '試験 五郎', month: '2026-12', amount: 30000, total: 33000}, // 転記した行がある
      {id: 'h', customer: '試験 六郎', month: '2026-12', amount: 10000, total: 11000},
      {id: 'h2', customer: '試験 六郎様', month: '2026-12', amount: 5000, total: 5500}, // 同じお客様・区分・月で金額ちがい＝1つにまとめる
    ]},
  });
  const sales = readTaiyoSales(s, '行橋営業所');
  const orders = [
    {customerName: '試験 次郎', category: '住宅改修', targetMonth: '2027-01', status: '未売上', isCarryOver: true},
    {customerName: '試験 三郎', category: '住宅改修', targetMonth: '2026-11', status: '売上済', amount: 40000},
    {customerName: '試験 四郎', category: '住宅改修', targetMonth: '2026-11', status: '売上済', amount: 10000},
    {customerName: '別の名前', category: '住宅改修', targetMonth: '2026-12', status: '未売上', taiyoLinks: ['jutaku:g']},
  ];
  const missing = missingTaiyoSales(sales, orders, '2026-12');
  // 【実費】の分は別の1件（ユーザーの指示「2件にわける」2026-12-03）
  assert.deepEqual(missing.map((r) => [r.customer, r.amount, r.total, r.keys]), [
    ['見本 花子', 181818, 200000, ['jutaku:a']],
    ['見本 花子【実費】', 135273, 148800, ['jutaku:b']],
    ['例題 一郎', 50000, 55000, ['jutaku:c']],
    ['試験 四郎', 60000, 66000, ['jutaku:f']],
    ['試験 六郎', 15000, 16500, ['jutaku:h', 'jutaku:h2']],
  ]);
  assert.equal(missing[0].careHome, '見本居宅');
  assert.equal(missing[1].careHome, '見本居宅');
  assert.deepEqual(missing[0].parts, []);
  assert.deepEqual(missing[4].parts.map((p) => p.total), [11000, 5500]);
  // 受注残に 見本 花子（住宅改修・この月）が入っても【実費】の分は残る。【実費】の行が入れば消える
  const withBase = [...orders, {customerName: '見本花子', category: '住宅改修', targetMonth: '2026-12', status: '未売上'}];
  assert.deepEqual(missingTaiyoSales(sales, withBase, '2026-12').map((r) => r.customer), ['見本 花子【実費】', '例題 一郎', '試験 四郎', '試験 六郎']);
  assert.deepEqual(missingTaiyoSales(sales, [...withBase, {customerName: '見本 花子【実費】', category: '住宅改修', targetMonth: '2026-12', status: '未売上'}], '2026-12').map((r) => r.customer), ['例題 一郎', '試験 四郎', '試験 六郎']);
  assert.notEqual(taiyoCheckName('見本 花子【実費】様邸'), taiyoCheckName('見本　花子'));
  assert.equal(taiyoCheckName('見本 花子【実費】様邸'), taiyoCheckName('見本花子【実費】'));
});

test('担当の名前から担当者を探す（同じ名前・姓だけの登録・すき間のない名前。見つからなければ選ぶ）', () => {
  const staff = [{id: 1, name: '見本'}, {id: 2, name: '例題 二郎'}, {id: 3, name: '試験'}];
  assert.equal(taiyoStaffOf('例題 二郎', staff)?.id, 2);
  assert.equal(taiyoStaffOf('例題　二郎', staff)?.id, 2);
  assert.equal(taiyoStaffOf('見本 太郎', staff)?.id, 1); // 担当者は姓だけで登録
  assert.equal(taiyoStaffOf('見本太郎', staff)?.id, 1); // すき間のない名前
  assert.equal(taiyoStaffOf('例題', staff)?.id, 2);
  assert.equal(taiyoStaffOf('知らない 人', staff), undefined);
  assert.equal(taiyoStaffOf('', staff), undefined);
  assert.equal(taiyoStaffOf('見本 太郎', [{id: 1, name: '見本'}, {id: 4, name: '見本'}]), undefined); // 同じ姓が2人なら選ぶ
});
