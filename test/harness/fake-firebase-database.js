// テスト用のにせの Realtime Database（承認を見積・提案書作成へ写すところ）。書いたものは window.__fakeRTDB にだけ入る
const rt = (window.__fakeRTDB ??= {});
export const getDatabase = () => ({});
export const ref = (_db, path) => ({path});
export const set = async (r, v) => { rt[r.path] = structuredClone(v); };
export const remove = async (r) => { delete rt[r.path]; };
