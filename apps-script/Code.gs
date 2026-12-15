/**
 * Máy chủ thi trắc nghiệm chạy trên Google Apps Script, lưu dữ liệu ngay trong Google Sheets.
 * Cách cài: xem apps-script/README.md
 *
 * Hai trang tính (tab):
 *   CauHoi : Câu hỏi | A | B | C | D | Đáp án (A/B/C/D)         <- ngân hàng câu hỏi, sửa trực tiếp
 *   KetQua : mỗi lượt thi một dòng (tên, ngày sinh, đơn vị, điểm...) <- tự tạo, xóa dòng = cho thi lại
 */

const CONFIG = {
  TITLE: 'Tìm hiểu 80 năm Ngày Toàn quốc kháng chiến',
  NUM_QUESTIONS: 10,
  DURATION_MIN: 10,
  UNITS: ['Đội 1 - PV01', 'Đội 2 - PV01', 'Đội 3 - PV01', 'Đội 4 - PV01', 'Đội 5 - PV01',
          'Đội 6 - PV01', 'Đội 7 - PV01', 'TTTTCH - PV01'],
};

// Để trống nếu script được tạo từ menu Tiện ích mở rộng > Apps Script của Google Sheet.
// Nếu là project độc lập, dán ID của Google Sheet vào đây (đoạn giữa /d/ và /edit trong địa chỉ).
const SHEET_ID = '';
const SHEET_Q = 'CauHoi';
const SHEET_A = 'KetQua';
const TZ = 'Asia/Ho_Chi_Minh';
const GRACE_MS = 15000;           // dung sai mạng khi nộp sát giờ
const C = { TOKEN: 0, IDENT: 1, NAME: 2, DOB: 3, UNIT: 4, IN: 5, OUT: 6, SCORE: 7, TOTAL: 8, SEC: 9, START: 10, FINISH: 11, PAPER: 12, ANS: 13 };
const NCOL = 14;
const HEAD = ['Mã bài', 'Khóa chống trùng', 'Họ và tên', 'Ngày sinh', 'Đơn vị', 'Giờ vào', 'Giờ nộp', 'Điểm', 'Tổng câu',
              'Thời gian làm (giây)', 'Bắt đầu (ms)', 'Nộp (ms)', 'Đề thi (JSON)', 'Đáp án đã chọn (JSON)'];
// Cột chữ dùng định dạng văn bản để tên bắt đầu bằng = + - @ không bị hiểu là công thức
const FORMATS = ['@', '@', '@', '@', '@', '@', '@', '0.###', '0', '0.###', '0', '0', '@', '@'];

// ---------- Điểm vào ----------
function doGet() {
  return ContentService.createTextOutput('Máy chủ thi trắc nghiệm đang chạy.');
}

function doPost(e) {
  let out;
  try {
    const req = JSON.parse(e.postData.contents);
    const fn = ACTIONS[req.action];
    if (!fn) throw httpError(400, 'Yêu cầu không hợp lệ.');
    out = { ok: true, data: WRITES[req.action] ? withLock(() => fn(req)) : fn(req) };
  } catch (err) {
    if (!err.status) console.error(err && err.stack || err);
    out = { ok: false, status: err.status || 500, error: err.status ? err.message : 'Lỗi máy chủ, vui lòng thử lại.' };
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

const ACTIONS = { config: actConfig, start: actStart, answer: actAnswer, finish: actFinish, leaderboard: actLeaderboard };
const WRITES = { start: true, answer: true, finish: true };

function setup() { // chạy một lần để cấp quyền và tạo sẵn các tab
  attemptsSheet();
  questionsSheet();
}

// ---------- Tiện ích ----------
function httpError(status, message) { return Object.assign(new Error(message), { status: status }); }

function withLock(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try { return fn(); } finally { lock.releaseLock(); }
}

const clean = (s) => String(s == null ? '' : s).normalize('NFC').replace(/\s+/g, ' ').trim();
const norm = (s) => String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/đ/gi, 'd').toLowerCase().replace(/\s+/g, ' ').trim();
const fmt = (ms) => Utilities.formatDate(new Date(ms), TZ, 'dd/MM/yyyy HH:mm:ss');
const deadline = (startMs) => startMs + CONFIG.DURATION_MIN * 60000;

function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); const t = a[i]; a[i] = a[j]; a[j] = t; }
  return a;
}

function book() {
  return SHEET_ID ? SpreadsheetApp.openById(SHEET_ID) : SpreadsheetApp.getActiveSpreadsheet();
}

function questionsSheet() {
  const ss = book();
  let sh = ss.getSheetByName(SHEET_Q);
  if (!sh) {
    sh = ss.insertSheet(SHEET_Q);
    sh.getRange(1, 1, 1, 6).setValues([['Câu hỏi', 'A', 'B', 'C', 'D', 'Đáp án']]);
    sh.setFrozenRows(1);
  }
  return sh;
}

function attemptsSheet() {
  const ss = book();
  let sh = ss.getSheetByName(SHEET_A);
  if (!sh) {
    sh = ss.insertSheet(SHEET_A);
    sh.getRange(1, 1, 1, NCOL).setValues([HEAD]);
    sh.setFrozenRows(1);
  }
  return sh;
}

function getBank() {
  const cache = CacheService.getScriptCache();
  const hit = cache.get('bank');
  if (hit) return JSON.parse(hit);
  const sh = questionsSheet();
  const last = sh.getLastRow();
  const bank = [];
  if (last >= 2) {
    sh.getRange(2, 1, last - 1, 6).getValues().forEach((r, i) => {
      const content = clean(r[0]);
      const options = r.slice(1, 5).map(clean);
      const letter = clean(r[5]).toUpperCase();
      const answer = 'ABCD'.indexOf(letter);
      if (content && answer >= 0 && options[answer]) {
        // giữ nguyên vị trí A-D; bỏ ô trống nhưng đổi chỉ số đáp án theo
        const keep = options.map((t, k) => ({ t: t, k: k })).filter((o) => o.t);
        bank.push({ id: i + 2, content: content, options: keep.map((o) => o.t), answer: keep.findIndex((o) => o.k === answer) });
      }
    });
  }
  try { cache.put('bank', JSON.stringify(bank), 60); } catch (e) { /* ngân hàng quá lớn: bỏ qua bộ đệm */ }
  return bank;
}

function findRow(sh, col, value) {
  const last = sh.getLastRow();
  if (last < 2) return 0;
  const vals = sh.getRange(2, col + 1, last - 1, 1).getValues();
  for (let i = 0; i < vals.length; i++) if (String(vals[i][0]) === value) return i + 2;
  return 0;
}

const readRow = (sh, row) => sh.getRange(row, 1, 1, NCOL).getValues()[0];
const isDone = (r) => typeof r[C.FINISH] === 'number' && r[C.FINISH] > 0;

function examView(r) {
  return {
    state: 'running', token: r[C.TOKEN], name: r[C.NAME], unit: r[C.UNIT],
    endsAt: deadline(r[C.START]), serverNow: Date.now(), answers: JSON.parse(r[C.ANS] || '{}'),
    questions: JSON.parse(r[C.PAPER]).map((q) => ({ id: q.id, content: q.content, options: q.options })),
  };
}

// Chấm điểm và ghi kết quả; chỉ nhận đáp án gửi kèm nếu còn trong thời gian cho phép
function finishRow(sh, row, extra) {
  const r = readRow(sh, row);
  if (!isDone(r)) {
    const paper = JSON.parse(r[C.PAPER]);
    const answers = JSON.parse(r[C.ANS] || '{}');
    const now = Date.now();
    if (extra && now <= deadline(r[C.START]) + GRACE_MS)
      paper.forEach((q) => { const v = extra[q.id]; if (v != null && isFinite(v)) answers[q.id] = Number(v); });
    const score = paper.reduce((s, q) => s + (answers[q.id] === q.answer ? 1 : 0), 0);
    const end = Math.min(now, deadline(r[C.START]));
    sh.getRange(row, C.OUT + 1, 1, 8).setValues([[fmt(end), score, paper.length, (end - r[C.START]) / 1000,
      r[C.START], end, r[C.PAPER], JSON.stringify(answers)]]);
    CacheService.getScriptCache().remove('lb');
  }
  return readRow(sh, row);
}

function result(sh, r) {
  const rows = finishedRows(sh);
  const sec = r[C.SEC], score = r[C.SCORE];
  const rank = rows.filter((x) => x.score > score || (x.score === score && x.sec < sec)).length + 1;
  return { state: 'done', name: r[C.NAME], unit: r[C.UNIT], score: score, total: r[C.TOTAL],
           durationMs: Math.round(sec * 1000), rank: rank, participants: rows.length };
}

function finishedRows(sh) {
  const last = sh.getLastRow();
  if (last < 2) return [];
  return sh.getRange(2, 1, last - 1, C.FINISH + 1).getValues().filter(isDone)
    .map((r) => ({ name: r[C.NAME], unit: r[C.UNIT], score: r[C.SCORE], total: r[C.TOTAL], sec: r[C.SEC], at: r[C.FINISH] }));
}

// ---------- Các hành động ----------
function actConfig() {
  const bank = getBank().length;
  return { title: CONFIG.TITLE, units: CONFIG.UNITS, numQuestions: Math.min(CONFIG.NUM_QUESTIONS, bank),
           durationMin: CONFIG.DURATION_MIN, bank: bank };
}

const DUP = 'Thông tin này (họ tên, ngày sinh, đơn vị) đã tham gia thi. Mỗi người chỉ được thi một lần.';

function actStart(req) {
  // bỏ ký tự = + - @ đứng đầu để Google Sheets không hiểu tên là công thức
  const name = clean(req.name).replace(/^[=+\-@\s]+/, ''), unit = clean(req.unit), dob = String(req.dob || '');
  if (name.length < 2 || name.length > 80) throw httpError(400, 'Vui lòng nhập họ và tên.');
  if (CONFIG.UNITS.indexOf(unit) < 0) throw httpError(400, 'Vui lòng chọn đơn vị.');
  const d = new Date(dob);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dob) || isNaN(d) || d > new Date() || d.getFullYear() < 1900)
    throw httpError(400, 'Ngày sinh không hợp lệ.');

  const sh = attemptsSheet();
  const ident = 'k|' + norm(name) + '|' + dob + '|' + norm(unit);
  const old = findRow(sh, C.IDENT, ident);
  if (old) {
    const r = readRow(sh, old);
    if (isDone(r)) throw httpError(409, DUP);
    if (Date.now() > deadline(r[C.START]) + GRACE_MS) { finishRow(sh, old, null); throw httpError(409, DUP); }
    return examView(r); // làm tiếp bài đang dở
  }

  const bank = getBank();
  if (!bank.length) throw httpError(503, 'Ngân hàng câu hỏi đang trống.');
  const paper = shuffle(bank).slice(0, CONFIG.NUM_QUESTIONS).map((q) => ({
    id: q.id, content: q.content, answer: q.answer,
    options: shuffle(q.options.map((text, value) => ({ value: value, text: text }))),
  }));
  const now = Date.now();
  const row = sh.getLastRow() + 1;
  const rec = new Array(NCOL).fill('');
  rec[C.TOKEN] = Utilities.getUuid().replace(/-/g, '');
  rec[C.IDENT] = ident; rec[C.NAME] = name; rec[C.DOB] = dob; rec[C.UNIT] = unit;
  rec[C.IN] = fmt(now); rec[C.TOTAL] = paper.length; rec[C.START] = now;
  rec[C.PAPER] = JSON.stringify(paper); rec[C.ANS] = '{}';
  const range = sh.getRange(row, 1, 1, NCOL);
  range.setNumberFormats([FORMATS]);   // đặt định dạng TRƯỚC khi ghi giá trị
  range.setValues([rec]);
  return examView(rec);
}

function lookup(req) {
  const sh = attemptsSheet();
  const row = findRow(sh, C.TOKEN, String(req.token || ''));
  if (!row) throw httpError(404, 'Không tìm thấy bài thi.');
  return { sh: sh, row: row };
}

function actAnswer(req) {
  const t = lookup(req);
  const r = readRow(t.sh, t.row);
  if (isDone(r) || Date.now() > deadline(r[C.START]) + GRACE_MS) throw httpError(409, 'Bài thi đã kết thúc.');
  const qid = Number(req.qid), value = Number(req.value);
  if (!JSON.parse(r[C.PAPER]).some((q) => q.id === qid)) throw httpError(400, 'Câu hỏi không hợp lệ.');
  const answers = JSON.parse(r[C.ANS] || '{}');
  answers[qid] = value;
  t.sh.getRange(t.row, C.ANS + 1).setValue(JSON.stringify(answers));
  return { ok: true };
}

function actFinish(req) {
  const t = lookup(req);
  const r = finishRow(t.sh, t.row, req.answers && typeof req.answers === 'object' ? req.answers : null);
  return result(t.sh, r);
}

function actLeaderboard() {
  const cache = CacheService.getScriptCache();
  const hit = cache.get('lb');
  if (hit) return JSON.parse(hit);
  const sh = attemptsSheet();
  const rows = finishedRows(sh).sort((a, b) => b.score - a.score || a.sec - b.sec || a.at - b.at);
  const now = Date.now(), last = sh.getLastRow();
  let running = 0;
  if (last >= 2) sh.getRange(2, C.START + 1, last - 1, 2).getValues().forEach((v) => {
    if (!(typeof v[1] === 'number' && v[1] > 0) && typeof v[0] === 'number' && v[0] > now - CONFIG.DURATION_MIN * 60000 - GRACE_MS) running++;
  });
  const n = rows.length;
  const out = {
    rows: rows.slice(0, 300).map((x) => ({ name: x.name, unit: x.unit, score: x.score, total: x.total, durationMs: Math.round(x.sec * 1000) })),
    stats: { finished: n, running: running, avg: n ? rows.reduce((s, x) => s + x.score, 0) / n : 0, best: n ? rows[0].score : 0 },
  };
  cache.put('lb', JSON.stringify(out), 10);
  return out;
}
