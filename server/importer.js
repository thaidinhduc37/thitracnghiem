// Đọc ngân hàng câu hỏi từ JSON hoặc CSV.
// JSON: [{ "content": "...", "options": ["A","B","C","D"], "answer": 0 }]  (answer: 0-based hoặc chữ A/B/C/D)
// CSV : Câu hỏi, A, B, C, D, Đáp án   (dòng đầu là tiêu đề)

function parseCsv(text) {
  text = text.replace(/^﻿/, '');
  const first = text.split(/\r?\n/, 1)[0];
  const sep = (first.match(/;/g) || []).length > (first.match(/,/g) || []).length ? ';' : ',';
  const rows = [];
  let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === sep) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.some((x) => x.trim())) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x.trim())) rows.push(row);
  return rows;
}

function toIndex(a, n) {
  if (typeof a === 'number') return a;
  const s = String(a).trim().toUpperCase();
  if (/^[A-Z]$/.test(s)) return s.charCodeAt(0) - 65;
  const k = Number(s);
  return Number.isInteger(k) ? k - 1 : -1; // CSV/văn bản: số 1..n
}

export function parseQuestions(text, format) {
  const out = [], errors = [];
  let raw = [];
  if (format === 'json') {
    const data = JSON.parse(text);
    raw = (Array.isArray(data) ? data : data.questions || []).map((q, i) => ({
      line: i + 1,
      content: q.content ?? q.question ?? q.cau_hoi,
      options: q.options ?? q.choices,
      answer: q.answer ?? q.dap_an,
      jsonNumeric: typeof (q.answer ?? q.dap_an) === 'number',
    }));
  } else {
    const rows = parseCsv(text);
    rows.shift();
    raw = rows.map((r, i) => ({
      line: i + 2,
      content: r[0],
      options: r.slice(1, -1).filter((x) => x.trim() !== ''),
      answer: r[r.length - 1],
    }));
  }
  for (const r of raw) {
    const content = String(r.content ?? '').trim();
    const options = (r.options || []).map((o) => String(o).trim()).filter(Boolean);
    const answer = r.jsonNumeric ? r.answer : toIndex(r.answer ?? '', options.length);
    if (!content || options.length < 2 || !(answer >= 0 && answer < options.length))
      errors.push(`Dòng ${r.line}: thiếu nội dung, đáp án hoặc đáp án đúng không hợp lệ`);
    else out.push({ content, options, answer });
  }
  return { questions: out, errors };
}
