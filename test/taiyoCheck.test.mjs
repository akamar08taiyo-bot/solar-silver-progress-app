// 受注残に入っていない売上の確かめ（index.html の taiyo-check-begin〜end をそのまま読む）。お客様・担当は架空（見本）
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const code = html.slice(html.indexOf('// taiyo-check-begin'), html.indexOf('// taiyo-check-end'));
const {readTaiyoSales, missingTaiyoSales} = new Function(`${code}; return {readTaiyoSales, missingTaiyoSales};`)();
const store = (data) => ({getItem: (k) => (k in data ? JSON.stringify(data[k]) : null)});

test('申請書・見積書作成の売上のうち、その月に受注残にない案件だけ（同じお客様・区分・月の行があれば入っている）', () => {
  const s = store({
    'taiyo-jutaku-sales-v1': {v: 1, rows: [
      {id: 'j1', customer: '見本 花子', staff: '見本 太郎', month: '2026-12', amount: 100000, total: 110000, office: '行橋営業所'},
      {id: 'j2', customer: '例題 一郎', staff: '見本 太郎', month: '2026-12', amount: 50000, total: 55000, office: '行橋営業所'},
      {id: 'j3', customer: '試験 次郎', month: '2027-01', amount: 30000, total: 33000, office: '行橋営業所'},
      {id: 'j4', customer: '他の営業所', month: '2026-12', amount: 1000, total: 1100, office: '苅田営業所'},
    ], tokuteiMonths: {t2: '2026-12'}},
    'taiyo-tokutei-sales-v1': {v: 1, rows: [
      {id: 't1', customer: '見本 花子', month: '2026-12', amount: 20000, total: 22000},
      {id: 't2', customer: '例題 三郎', month: '2026-11', amount: 10000, total: 11000},
    ]},
  });
  const sales = readTaiyoSales(s, '行橋営業所');
  assert.deepEqual(sales.map((r) => r.key), ['jutaku:j1', 'jutaku:j2', 'jutaku:j3', 'tokutei:t1', 'tokutei:t2']);
  const orders = [
    {customerName: '見本　花子 様', category: '住宅改修', targetMonth: '2026-12', status: '売上済'}, // すき間・様のちがいは同じ
    {customerName: '見本 花子', category: '住宅改修', targetMonth: '2026-11'}, // 月がちがう
    {customerName: 'x', category: '特定福祉用具販売', targetMonth: '2026-12', taiyoLink: 'tokutei:t1'}, // 前に入れた行
  ];
  const missing = missingTaiyoSales(sales, orders, '2026-12');
  assert.deepEqual(missing.map((r) => [r.customer, r.category, r.total]), [['例題 一郎', '住宅改修', 55000], ['例題 三郎', '特定福祉用具販売', 11000]]);
  assert.deepEqual(missingTaiyoSales(sales, orders, '2027-01').map((r) => r.customer), ['試験 次郎']);
  assert.deepEqual(readTaiyoSales(store({}), '行橋営業所'), []);
});
