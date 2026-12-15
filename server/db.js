import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = path.dirname(fileURLToPath(import.meta.url));
const file = process.env.DB_FILE || path.join(dir, 'data', 'thi.db');
fs.mkdirSync(path.dirname(file), { recursive: true });

export const db = new Database(file);
db.pragma('journal_mode = WAL');
db.pragma('busy_timeout = 5000');

db.exec(`
CREATE TABLE IF NOT EXISTS questions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  content TEXT NOT NULL,
  options TEXT NOT NULL,          -- JSON array các đáp án
  answer INTEGER NOT NULL         -- chỉ số đáp án đúng (bắt đầu từ 0)
);
CREATE TABLE IF NOT EXISTS attempts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  token TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  dob TEXT NOT NULL,
  unit TEXT NOT NULL,
  ident TEXT NOT NULL UNIQUE,     -- họ tên + ngày sinh + đơn vị đã chuẩn hóa: chặn thi lần 2
  started_at INTEGER NOT NULL,
  finished_at INTEGER,
  score INTEGER,
  total INTEGER NOT NULL,
  duration_ms INTEGER
);
CREATE INDEX IF NOT EXISTS idx_rank ON attempts (finished_at, score DESC, duration_ms ASC);
`);

// Thêm cột lưu đề thi + đáp án đã chọn (cho DB tạo từ bản cũ)
const cols = db.prepare("SELECT name FROM pragma_table_info('attempts')").all().map((c) => c.name);
if (!cols.includes('paper')) db.exec("ALTER TABLE attempts ADD COLUMN paper TEXT NOT NULL DEFAULT '[]'");
if (!cols.includes('answers')) db.exec("ALTER TABLE attempts ADD COLUMN answers TEXT NOT NULL DEFAULT '{}'");

// Bỏ dấu, hạ chữ thường, gộp khoảng trắng để so trùng chính xác hơn
export const norm = (s) =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

export const clean = (s) => String(s ?? '').normalize('NFC').replace(/\s+/g, ' ').trim();

export function insertQuestions(list, replace = false) {
  const ins = db.prepare('INSERT INTO questions (content, options, answer) VALUES (?, ?, ?)');
  db.transaction(() => {
    if (replace) db.prepare('DELETE FROM questions').run();
    for (const q of list) ins.run(q.content, JSON.stringify(q.options), q.answer);
  })();
}

if (db.prepare('SELECT COUNT(*) c FROM questions').get().c === 0) {
  const seed = path.join(dir, 'data', 'questions.seed.json');
  if (fs.existsSync(seed)) insertQuestions(JSON.parse(fs.readFileSync(seed, 'utf8')));
}
