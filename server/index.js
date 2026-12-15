import express from 'express';
import crypto from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { db, norm, clean, insertQuestions } from './db.js';
import { parseQuestions } from './importer.js';

const PORT = Number(process.env.PORT) || 3000;
const NUM_QUESTIONS = Number(process.env.NUM_QUESTIONS) || 10;
const DURATION_MIN = Number(process.env.DURATION_MIN) || 10;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'admin123';
const TITLE = process.env.EXAM_TITLE || 'Tìm hiểu 80 năm Ngày Toàn quốc kháng chiến';

const UNITS = [...Array(7)].map((_, i) => `Đội ${i + 1} - PV01`).concat('TTTTCH - PV01');

const app = express();
app.use(express.json({ limit: '5mb' }));

const pick = (a, n) => {
  a = [...a];
  for (let i = a.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a.slice(0, n);
};

app.get('/api/config', (_req, res) => {
  const bank = db.prepare('SELECT COUNT(*) c FROM questions').get().c;
  res.json({ title: TITLE, units: UNITS, numQuestions: Math.min(NUM_QUESTIONS, bank), durationMin: DURATION_MIN, bank });
});

const GRACE_MS = 5000;
const deadline = (a) => a.started_at + DURATION_MIN * 60_000;
const shuffle = (arr) => pick(arr, arr.length);

// Đề thi gửi cho trình duyệt: không kèm đáp án đúng
const examView = (a) => ({
  state: 'running', token: a.token, name: a.name, unit: a.unit,
  endsAt: deadline(a), serverNow: Date.now(), answers: JSON.parse(a.answers),
  questions: JSON.parse(a.paper).map(({ id, content, options }) => ({ id, content, options })),
});

function finish(a) {
  if (!a.finished_at) {
    const answers = JSON.parse(a.answers);
    const score = JSON.parse(a.paper).reduce((s, q) => s + (answers[q.id] === q.answer ? 1 : 0), 0);
    const now = Math.min(Date.now(), deadline(a));
    db.prepare('UPDATE attempts SET finished_at=?, score=?, duration_ms=? WHERE id=?').run(now, score, now - a.started_at, a.id);
  }
  const f = db.prepare('SELECT * FROM attempts WHERE id=?').get(a.id);
  const rank = db.prepare(`SELECT COUNT(*)+1 r FROM attempts WHERE finished_at IS NOT NULL
    AND (score > ? OR (score = ? AND duration_ms < ?))`).get(f.score, f.score, f.duration_ms).r;
  const participants = db.prepare('SELECT COUNT(*) c FROM attempts WHERE finished_at IS NOT NULL').get().c;
  return { state: 'done', name: f.name, unit: f.unit, score: f.score, total: f.total, durationMs: f.duration_ms, rank, participants };
}

const DUP = 'Thông tin này (họ tên, ngày sinh, đơn vị) đã tham gia thi. Mỗi người chỉ được thi một lần.';

// Vào thi: tạo bài mới; nếu bài của chính người này đang làm dở thì làm tiếp
app.post('/api/start', (req, res) => {
  const name = clean(req.body.name), unit = clean(req.body.unit), dob = String(req.body.dob || '');
  if (name.length < 2 || name.length > 80) return res.status(400).json({ error: 'Vui lòng nhập họ và tên.' });
  if (!UNITS.includes(unit)) return res.status(400).json({ error: 'Vui lòng chọn đơn vị.' });
  const d = new Date(dob);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dob) || isNaN(d) || d > new Date() || d.getFullYear() < 1900)
    return res.status(400).json({ error: 'Ngày sinh không hợp lệ.' });

  const ident = `${norm(name)}|${dob}|${norm(unit)}`;
  const old = db.prepare('SELECT * FROM attempts WHERE ident=?').get(ident);
  if (old) {
    if (old.finished_at) return res.status(409).json({ error: DUP });
    if (Date.now() > deadline(old) + GRACE_MS) { finish(old); return res.status(409).json({ error: DUP }); }
    return res.json(examView(old)); // làm tiếp bài đang dở
  }

  const all = db.prepare('SELECT id, content, options, answer FROM questions').all();
  if (!all.length) return res.status(503).json({ error: 'Ngân hàng câu hỏi đang trống.' });
  const paper = pick(all, NUM_QUESTIONS).map((q) => {
    const opts = JSON.parse(q.options);
    return { id: q.id, content: q.content, answer: q.answer, options: shuffle(opts.map((text, value) => ({ value, text }))) };
  });
  const token = crypto.randomBytes(16).toString('hex');
  db.prepare('INSERT INTO attempts (token,name,dob,unit,ident,started_at,total,paper) VALUES (?,?,?,?,?,?,?,?)')
    .run(token, name, dob, unit, ident, Date.now(), paper.length, JSON.stringify(paper));
  res.json(examView(db.prepare('SELECT * FROM attempts WHERE token=?').get(token)));
});

const byToken = (req, res) => {
  const a = db.prepare('SELECT * FROM attempts WHERE token=?').get(String(req.body.token || ''));
  if (!a) res.status(404).json({ error: 'Không tìm thấy bài thi.' });
  return a;
};

// Lưu từng đáp án ngay khi chọn
app.post('/api/answer', (req, res) => {
  const a = byToken(req, res); if (!a) return;
  if (a.finished_at || Date.now() > deadline(a) + GRACE_MS) return res.status(409).json({ error: 'Bài thi đã kết thúc.' });
  const qid = Number(req.body.qid), value = Number(req.body.value);
  if (!JSON.parse(a.paper).some((q) => q.id === qid)) return res.status(400).json({ error: 'Câu hỏi không hợp lệ.' });
  const answers = JSON.parse(a.answers); answers[qid] = value;
  db.prepare('UPDATE attempts SET answers=? WHERE id=?').run(JSON.stringify(answers), a.id);
  res.json({ ok: true });
});

app.post('/api/finish', (req, res) => { const a = byToken(req, res); if (a) res.json(finish(a)); });

app.get('/api/leaderboard', (_req, res) => {
  const rows = db.prepare(`SELECT name, unit, score, total, duration_ms durationMs FROM attempts
    WHERE finished_at IS NOT NULL ORDER BY score DESC, duration_ms ASC, finished_at ASC LIMIT 300`).all();
  const stats = db.prepare(`SELECT COUNT(*) finished, COALESCE(AVG(score),0) avg, COALESCE(MAX(score),0) best
    FROM attempts WHERE finished_at IS NOT NULL`).get();
  const running = db.prepare('SELECT COUNT(*) c FROM attempts WHERE finished_at IS NULL AND started_at > ?')
    .get(Date.now() - DURATION_MIN * 60_000 - 10_000).c;
  res.json({ rows, stats: { ...stats, running } });
});

// ---------- Quản trị ----------
const admin = (req, res, next) => {
  const a = Buffer.from(String(req.get('x-admin-password') || '')), b = Buffer.from(ADMIN_PASSWORD);
  if (a.length === b.length && crypto.timingSafeEqual(a, b)) return next();
  res.status(401).json({ error: 'Sai mật khẩu quản trị.' });
};
app.post('/api/admin/login', admin, (_req, res) => res.json({ ok: true }));
app.get('/api/admin/attempts', admin, (_req, res) => res.json(db.prepare(
  `SELECT id, name, dob, unit, score, total, duration_ms durationMs, finished_at finishedAt FROM attempts ORDER BY started_at DESC`).all()));
app.delete('/api/admin/attempts/:id', admin, (req, res) => {
  db.prepare('DELETE FROM attempts WHERE id=?').run(Number(req.params.id)); res.json({ ok: true });
});
app.get('/api/admin/questions', admin, (_req, res) => res.json(
  db.prepare('SELECT id, content, options, answer FROM questions ORDER BY id').all().map((q) => ({ ...q, options: JSON.parse(q.options) }))));
app.delete('/api/admin/questions/:id', admin, (req, res) => {
  db.prepare('DELETE FROM questions WHERE id=?').run(Number(req.params.id)); res.json({ ok: true });
});
app.post('/api/admin/import', admin, (req, res) => {
  try {
    const { questions, errors } = parseQuestions(String(req.body.text || ''), req.body.format === 'json' ? 'json' : 'csv');
    if (!questions.length) return res.status(400).json({ error: 'Không đọc được câu hỏi nào.', errors });
    insertQuestions(questions, !!req.body.replace);
    res.json({ added: questions.length, errors });
  } catch (e) { res.status(400).json({ error: 'File không đúng định dạng: ' + e.message }); }
});

const dist = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'client', 'dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.get(/^\/(?!api).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));
}
app.use((err, _req, res, _next) => { console.error(err); res.status(500).json({ error: 'Lỗi máy chủ.' }); });
app.listen(PORT, () => console.log(`Chạy tại http://localhost:${PORT}  (quản trị: /#/admin)`));
