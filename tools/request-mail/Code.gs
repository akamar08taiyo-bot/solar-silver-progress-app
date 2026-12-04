/**
 * 受注残・進捗管理（Google ログインの版）の「利用を申請」が来たら、管理者にメールで知らせる（Google Apps Script）。
 * ユーザーの指示（2026-12-04）：所員が申請したときの管理者への知らせ方は「メールで届ける」。
 *
 * しくみ：
 * - 5分ごとに Firestore の accessRequests（申請の一覧）を読み、まだ知らせていない申請があればメールを送る。
 * - メールの宛先は、このスクリプトを置いた人（管理者）の Google アカウント。宛先はコードに書かない（公開のリポジトリなので）。
 * - Firestore は、管理者の Google アカウントの権限で読む（Firebase のプロジェクトのオーナーなので、アプリのルールとは別に読める）。
 *   データは読むだけで、書きかえない。
 * - 承認・お断りで申請が消えたら、知らせた記録からも消す（同じ人がもう一度申請したら、また知らせる）。
 *
 * 置き方は同じフォルダの「手順.md」。
 */

const PROJECT_ID = 'jyutyu-fc9f9';
const APP_URL = 'https://akamar08taiyo-bot.github.io/solar-silver-progress-app/login-test.html';
const KEY = 'notified'; // 知らせた申請（メールアドレス → 申請した時刻）

/** 最初に1回だけ手で実行する：5分ごとに見るようにして、いまの申請を1回確かめる */
function setup() {
  ScriptApp.getProjectTriggers().forEach((t) => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('checkRequests').timeBased().everyMinutes(5).create();
  checkRequests();
}

/** 知らせるのをやめる */
function stop() {
  ScriptApp.getProjectTriggers().forEach((t) => ScriptApp.deleteTrigger(t));
}

/** 試しにメールを1通送る（届くか確かめる） */
function testMail() {
  MailApp.sendEmail(me_(), '【受注残】申請のお知らせのテスト', 'このメールが届けば、申請のお知らせは届きます。\n\n' + APP_URL);
}

function checkRequests() {
  const requests = listRequests_();
  if (requests === null) return; // 読めなかった（次の5分でまた見る）
  const props = PropertiesService.getScriptProperties();
  const notified = JSON.parse(props.getProperty(KEY) || '{}');
  const fresh = requests.filter((r) => notified[r.id] !== r.requestedAt);
  if (fresh.length) {
    const lines = fresh.map((r) => `・${r.name || '（名前なし）'}　${r.branchName || '（営業所なし）'}　${r.id}　${when_(r.requestedAt)}`);
    const body = [
      `受注残・進捗管理に、利用の申請が ${fresh.length} 件来ています。`,
      '',
      ...lines,
      '',
      '承認するには：受注残・進捗管理を開き、右上の「利用者の管理」→「申請」で「承認」を押してください。',
      APP_URL,
      '',
      `いま承認を待っている申請：全部で ${requests.length} 件`,
    ].join('\n');
    MailApp.sendEmail(me_(), `【受注残】利用の申請が ${fresh.length} 件来ています`, body);
  }
  const next = {};
  requests.forEach((r) => { next[r.id] = r.requestedAt; });
  props.setProperty(KEY, JSON.stringify(next));
}

/** accessRequests の一覧（[{id, name, branchName, requestedAt}]）。読めなければ null */
function listRequests_() {
  const out = [];
  let pageToken = '';
  do {
    const url = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents/accessRequests?pageSize=300` +
      (pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : '');
    const res = UrlFetchApp.fetch(url, {
      headers: {Authorization: 'Bearer ' + ScriptApp.getOAuthToken(), 'x-goog-user-project': PROJECT_ID},
      muteHttpExceptions: true,
    });
    if (res.getResponseCode() !== 200) {
      warn_(res.getResponseCode(), res.getContentText());
      return null;
    }
    const data = JSON.parse(res.getContentText() || '{}');
    (data.documents || []).forEach((d) => {
      const f = d.fields || {};
      const s = (k) => (f[k] && (f[k].stringValue ?? f[k].timestampValue)) || '';
      out.push({id: decodeURIComponent(d.name.split('/').pop()), name: s('name'), branchName: s('branchName'), requestedAt: s('requestedAt')});
    });
    pageToken = data.nextPageToken || '';
  } while (pageToken);
  return out;
}

/** 読めなかったとき：同じ知らせは1日に1回だけメールする（5分ごとに同じメールが来ないように） */
function warn_(code, text) {
  console.warn(code, text);
  const props = PropertiesService.getScriptProperties();
  const today = Utilities.formatDate(new Date(), 'Asia/Tokyo', 'yyyy-MM-dd');
  if (props.getProperty('warned') === today) return;
  props.setProperty('warned', today);
  MailApp.sendEmail(me_(), '【受注残】申請のお知らせ：申請の一覧を読めませんでした',
    `申請の一覧を読めませんでした（${code}）。\n` +
    'このスクリプトを置いた Google アカウントが、Firebase のプロジェクト（' + PROJECT_ID + '）のオーナーか確かめてください。\n\n' + String(text).slice(0, 800));
}

function me_() {
  return Session.getEffectiveUser().getEmail();
}

function when_(iso) {
  const d = new Date(iso);
  return isNaN(d) ? '' : Utilities.formatDate(d, 'Asia/Tokyo', 'M月d日 H:mm');
}
