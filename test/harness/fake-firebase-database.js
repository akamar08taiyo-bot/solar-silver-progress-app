// にせの Realtime Database（login-test.html が承認を見積・提案書作成へ写すだけ）。
// 書いた値は window.__fakeRtdb（パス → 値）にだけ残す（テストが写しを確かめる）。本番にはつながない
const store = () => (window.__fakeRtdb ??= {});
export const getDatabase = () => ({});
export const ref = (_db, p) => ({p});
export const set = async (r, v) => { store()[r.p] = structuredClone(v); };
export const remove = async (r) => { delete store()[r.p]; };
