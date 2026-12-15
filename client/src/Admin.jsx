import { useEffect, useState } from 'react';
import { api, fmtTime } from './api.js';

const dmy = (s) => s.split('-').reverse().join('/');
const csvCell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;

export default function Admin() {
  const [pw, setPw] = useState(sessionStorage.getItem('adm') || '');
  const [ok, setOk] = useState(false);
  const [err, setErr] = useState('');
  const [tab, setTab] = useState('results');

  const login = async (e) => {
    e?.preventDefault();
    try { await api('/admin/login', { method: 'POST', admin: pw }); sessionStorage.setItem('adm', pw); setOk(true); setErr(''); }
    catch (x) { setErr(x.message); setOk(false); }
  };
  useEffect(() => { if (pw) login(); /* eslint-disable-next-line */ }, []);

  if (!ok)
    return (
      <form className="card narrow" onSubmit={login}>
        <h2>Quản trị</h2>
        <label>Mật khẩu<input type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoFocus /></label>
        {err && <div className="alert">{err}</div>}
        <button className="btn">Đăng nhập</button>
      </form>
    );

  return (
    <div>
      <div className="head"><h1>Quản trị</h1>
        <div className="tabs">
          <button className={tab === 'results' ? 'on' : ''} onClick={() => setTab('results')}>Kết quả</button>
          <button className={tab === 'bank' ? 'on' : ''} onClick={() => setTab('bank')}>Ngân hàng câu hỏi</button>
        </div>
      </div>
      {tab === 'results' ? <Results pw={pw} /> : <Bank pw={pw} />}
    </div>
  );
}

function Results({ pw }) {
  const [rows, setRows] = useState([]);
  const load = () => api('/admin/attempts', { admin: pw }).then(setRows);
  useEffect(() => { load(); }, []);
  const del = async (r) => {
    if (!confirm(`Xóa bài thi của ${r.name}? Người này sẽ được thi lại.`)) return;
    await api('/admin/attempts/' + r.id, { method: 'DELETE', admin: pw }); load();
  };
  const exportCsv = () => {
    const head = ['Họ tên', 'Ngày sinh', 'Đơn vị', 'Điểm', 'Tổng câu', 'Thời gian', 'Trạng thái'];
    const lines = rows.map((r) => [r.name, dmy(r.dob), r.unit, r.score ?? '', r.total, r.durationMs ? fmtTime(r.durationMs) : '', r.finishedAt ? 'Đã nộp' : 'Chưa nộp'].map(csvCell).join(','));
    const url = URL.createObjectURL(new Blob(['﻿' + [head.map(csvCell).join(','), ...lines].join('\n')], { type: 'text/csv' }));
    Object.assign(document.createElement('a'), { href: url, download: 'ket-qua-thi.csv' }).click();
  };
  return (
    <>
      <div className="row end"><span className="muted">{rows.length} lượt thi</span><button className="btn ghost" onClick={exportCsv}>Xuất CSV</button></div>
      <div className="tablewrap card flush">
        <table>
          <thead><tr><th>Họ và tên</th><th>Ngày sinh</th><th>Đơn vị</th><th className="r">Điểm</th><th className="r">Thời gian</th><th>Trạng thái</th><th /></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}><td>{r.name}</td><td>{dmy(r.dob)}</td><td>{r.unit}</td>
                <td className="r">{r.score ?? '—'}/{r.total}</td><td className="r">{r.durationMs ? fmtTime(r.durationMs) : '—'}</td>
                <td>{r.finishedAt ? 'Đã nộp' : 'Chưa nộp'}</td>
                <td className="r"><button className="link danger" onClick={() => del(r)}>Xóa</button></td></tr>
            ))}
            {!rows.length && <tr><td colSpan="7" className="empty">Chưa có lượt thi.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}

function Bank({ pw }) {
  const [qs, setQs] = useState([]);
  const [text, setText] = useState('');
  const [fmt, setFmt] = useState('csv');
  const [replace, setReplace] = useState(false);
  const [msg, setMsg] = useState(null);
  const load = () => api('/admin/questions', { admin: pw }).then(setQs);
  useEffect(() => { load(); }, []);

  const onFile = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    setFmt(f.name.toLowerCase().endsWith('.json') ? 'json' : 'csv');
    setText(await f.text());
  };
  const doImport = async () => {
    try {
      const r = await api('/admin/import', { method: 'POST', admin: pw, body: { text, format: fmt, replace } });
      setMsg({ ok: true, t: `Đã thêm ${r.added} câu.` + (r.errors.length ? ' Bỏ qua: ' + r.errors.join('; ') : '') });
      setText(''); load();
    } catch (x) { setMsg({ ok: false, t: x.message + (x.data?.errors?.length ? ' — ' + x.data.errors.slice(0, 3).join('; ') : '') }); }
  };
  const del = async (id) => { await api('/admin/questions/' + id, { method: 'DELETE', admin: pw }); load(); };

  return (
    <div className="two">
      <section className="card">
        <h2>Nhập câu hỏi</h2>
        <p className="muted small">CSV: <code>Câu hỏi, A, B, C, D, Đáp án</code> (Đáp án là A/B/C/D hoặc 1–4; dòng đầu là tiêu đề, lưu UTF-8). Hoặc JSON: <code>[{'{'}"content","options":[],"answer":0{'}'}]</code>.</p>
        <input type="file" accept=".csv,.json,.txt" onChange={onFile} />
        <label>Hoặc dán nội dung
          <textarea rows="7" value={text} onChange={(e) => setText(e.target.value)} />
        </label>
        <div className="row">
          <select value={fmt} onChange={(e) => setFmt(e.target.value)}><option value="csv">CSV</option><option value="json">JSON</option></select>
          <label className="check"><input type="checkbox" checked={replace} onChange={(e) => setReplace(e.target.checked)} /> Thay thế toàn bộ ngân hàng cũ</label>
        </div>
        {msg && <div className={'alert ' + (msg.ok ? 'okmsg' : '')}>{msg.t}</div>}
        <button className="btn" disabled={!text.trim()} onClick={doImport}>Nhập vào ngân hàng</button>
      </section>
      <section className="card">
        <h2>Hiện có {qs.length} câu</h2>
        <ol className="qlist">
          {qs.map((q) => (
            <li key={q.id}>
              <div>{q.content}<div className="muted small">Đáp án đúng: {String.fromCharCode(65 + q.answer)}. {q.options[q.answer]}</div></div>
              <button className="link danger" onClick={() => del(q.id)}>Xóa</button>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
