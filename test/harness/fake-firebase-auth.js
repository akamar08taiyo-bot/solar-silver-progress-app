const listeners = new Set();
// window.__fakeUser があれば、初めからその人でログインしている（login-test.html の確かめ用）
let current = (typeof window !== 'undefined' && window.__fakeUser) || null;
export const getAuth = () => ({});
export const onAuthStateChanged = (_auth, cb) => {
  listeners.add(cb);
  setTimeout(() => cb(current), 0);
  return () => listeners.delete(cb);
};
export const signInAnonymously = async () => {
  current = {uid: 'test-user', isAnonymous: true};
  for (const cb of listeners) setTimeout(() => cb(current), 0);
  return {user: current};
};
export const signInWithCustomToken = async () => {
  throw new Error('no custom token in tests');
};
// login-test.html（Google ログイン）が import するもの。テストでは使わない
export class GoogleAuthProvider { setCustomParameters() {} }
export const signInWithPopup = async () => { throw new Error('no Google login in tests'); };
export const signOut = async () => {};
export const setPersistence = async () => {};
export const browserLocalPersistence = {};
