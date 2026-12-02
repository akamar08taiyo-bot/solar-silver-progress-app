// テスト用のにせの Firebase Authentication（本番にはつながない）。
// window.__fakeAuthUser：開いたときにログインしている人（なければ未ログイン）
// window.__fakeGoogleUser：「Google でログイン」を押したときにログインする人
const listeners = new Set();
let current = window.__fakeAuthUser ?? null;
const notify = () => { for (const cb of listeners) setTimeout(() => cb(current), 0); };
export const getAuth = () => ({});
export const onAuthStateChanged = (_auth, cb) => {
  listeners.add(cb);
  setTimeout(() => cb(current), 0);
  return () => listeners.delete(cb);
};
export class GoogleAuthProvider { setCustomParameters() {} }
export const signInWithPopup = async () => {
  current = window.__fakeGoogleUser ?? {uid: 'g-test', email: 'mihon@example.com', providerData: [{providerId: 'google.com'}]};
  notify();
  return {user: current};
};
export const signOut = async () => { current = null; notify(); };
export const signInAnonymously = async () => {
  current = {uid: 'test-user', isAnonymous: true, providerData: []};
  notify();
  return {user: current};
};
