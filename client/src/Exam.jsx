import { useEffect, useRef, useState } from 'react';
import { api, fmtTime } from './api.js';

// Trình duyệt không lưu gì: toàn bộ bài làm nằm trên máy chủ.
// Lỡ tải lại trang thì nhập lại đúng thông tin để làm tiếp.
export default function Exam({ cfg }) {
  const [data, setData] = useState(null);
  const reset = () => setData(null);

  if (!data) return <StartForm cfg={cfg} onStart={(d) => setData({ ...d, endsAt: Date.now() + (d.endsAt - d.serverNow) })} />;
  if (data.state === 'done') return <Result r={data} onReset={reset} />;
  return <Running st={data} onDone={setData} />;
}

function StartForm({ cfg, onStart }) {
  const [f, setF] = useState({ name: '', dob: '', unit: '' });
  const [err, setErr] = useState('');
  const [dup, setDup] = useState(false);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => { setF({ ...f, [k]: e.target.value }); setErr(''); setDup(false); };

  async function submit(e) {
    e.preventDefault();
    setBusy(true); setErr('');
    try { onStart(await api('start', f)); }
    catch (x) { setErr(x.message); setDup(x.status === 409); setBusy(false); }
  }

  return (
    <>
      <section className="hero">
        <div className="wrap hero-in">
          <div>
            <p className="eyebrow">Cuộc thi trực tuyến</p>
            <h1>{cfg?.title || 'Thi trắc nghiệm'}</h1>
            <p className="lead">Nhập thông tin cá nhân để bắt đầu. Kết quả và thứ hạng được ghi nhận ngay sau khi bạn nộp bài.</p>
            <dl className="facts">
              <div><dt>Số câu</dt><dd>{cfg?.numQuestions ?? '—'}</dd></div>
              <div><dt>Thời gian</dt><dd>{cfg?.durationMin ?? '—'}′</dd></div>
              <div><dt>Số lần thi</dt><dd>1</dd></div>
            </dl>
          </div>

          <form className="card" onSubmit={submit}>
            <h2>Thông tin thí sinh</h2>
            <label>Họ và tên
              <input value={f.name} onChange={set('name')} placeholder="Nguyễn Văn A" required maxLength={80} autoComplete="name" />
            </label>
            <label>Ngày sinh
              <input type="date" value={f.dob} onChange={set('dob')} required max={new Date().toISOString().slice(0, 10)} />
            </label>
            <label>Đơn vị
              <select value={f.unit} onChange={set('unit')} required>
                <option value="" disabled>-- Chọn đơn vị --</option>
                {(cfg?.units || []).map((u) => <option key={u} value={u}>{u}</option>)}
              </select>
            </label>
            {err && <div className={dup ? 'alert warn' : 'alert'} role="alert">{dup && <strong>Đã có bài thi. </strong>}{err}</div>}
            <button className="btn" disabled={busy || !cfg?.bank}>{busy ? 'Đang chuẩn bị…' : 'Vào thi'}</button>
            {cfg && !cfg.bank && <p className="muted small">Chưa có câu hỏi trong ngân hàng.</p>}
          </form>
        </div>
      </section>

      <section className="rules">
        <div className="wrap rules-in">
          <figure className="photo">
            <img src="/nen.jpg" alt="Chủ tịch Hồ Chí Minh làm việc" />
            <figcaption>Chủ tịch Hồ Chí Minh làm việc (Ảnh: TTXVN)</figcaption>
          </figure>
          <div>
            <h2>Thể lệ</h2>
            <ol className="rule-list">
              <li>Mỗi người (họ tên, ngày sinh, đơn vị) chỉ được thi <strong>một lần</strong>.</li>
              <li>Thứ tự câu hỏi và các đáp án được <strong>xáo ngẫu nhiên</strong> cho từng thí sinh.</li>
              <li>Hết giờ, bài làm được <strong>nộp tự động</strong>. Lỡ tải lại trang, nhập lại đúng thông tin để làm tiếp.</li>
            </ol>
          </div>
        </div>
      </section>
    </>
  );
}

function Running({ st, onDone }) {
  const { questions } = st;
  const [ans, setAns] = useState(st.answers || {});
  const [i, setI] = useState(0);
  const [left, setLeft] = useState(() => st.endsAt - Date.now());
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const sent = useRef(false);
  const ansRef = useRef(ans); ansRef.current = ans;
  const q = questions[i];
  const answered = Object.keys(ans).length;

  const send = async () => {
    if (sent.current) return;
    sent.current = true; setBusy(true);
    for (let n = 0; n < 4; n++) {
      try { onDone(await api('finish', { token: st.token, answers: ansRef.current })); return; }
      catch { await new Promise((r) => setTimeout(r, 1500)); }
    }
    sent.current = false; setBusy(false);
    alert('Không gửi được bài. Kiểm tra mạng rồi bấm Nộp bài lại.');
  };
  const sendRef = useRef(send); sendRef.current = send;

  useEffect(() => {
    const id = setInterval(() => {
      const rem = st.endsAt - Date.now();
      setLeft(rem);
      if (rem <= 0) { clearInterval(id); sendRef.current(); }
    }, 250);
    return () => clearInterval(id);
  }, [st.endsAt]);

  const pick = (v) => {
    setAns((a) => ({ ...a, [q.id]: v }));
    api('answer', { token: st.token, qid: q.id, value: v }).catch(() => {});
  };

  return (
    <div className="wrap exam">
      <div className="exam-bar">
        <div><span className="muted">Thí sinh</span> <strong>{st.name}</strong></div>
        <div className={'timer' + (left < 60000 ? ' low' : '')}>{fmtTime(Math.max(0, left))}</div>
      </div>

      <div className="bar"><i style={{ width: (answered / questions.length) * 100 + '%' }} /></div>

      <div className="exam-grid">
        <section className="card q">
          <p className="eyebrow">Câu {i + 1} / {questions.length}</p>
          <h2 className="qtext">{q.content}</h2>
          <div className="opts" role="radiogroup">
            {q.options.map((o, k) => (
              <button key={o.value} type="button" role="radio" aria-checked={ans[q.id] === o.value}
                className={'opt' + (ans[q.id] === o.value ? ' sel' : '')} onClick={() => pick(o.value)}>
                <span className="key">{String.fromCharCode(65 + k)}</span><span>{o.text}</span>
              </button>
            ))}
          </div>
          <div className="nav">
            <button className="btn ghost" disabled={i === 0} onClick={() => setI(i - 1)}>← Câu trước</button>
            {i < questions.length - 1
              ? <button className="btn" onClick={() => setI(i + 1)}>Câu sau →</button>
              : <button className="btn" onClick={() => setConfirm(true)}>Nộp bài</button>}
          </div>
        </section>

        <aside className="card palette">
          <h3>Danh sách câu</h3>
          <div className="cells">
            {questions.map((x, k) => (
              <button key={x.id} onClick={() => setI(k)}
                className={'cell' + (k === i ? ' cur' : '') + (ans[x.id] !== undefined ? ' done' : '')}>{k + 1}</button>
            ))}
          </div>
          <p className="muted small">Đã trả lời {answered}/{questions.length}</p>
          <button className="btn full" onClick={() => setConfirm(true)}>Nộp bài</button>
        </aside>
      </div>

      {confirm && (
        <div className="modal" onClick={() => setConfirm(false)}>
          <div className="dialog" onClick={(e) => e.stopPropagation()}>
            <h3>Nộp bài thi?</h3>
            <p>{answered < questions.length
              ? `Bạn còn ${questions.length - answered} câu chưa trả lời. Sau khi nộp sẽ không thể làm lại.`
              : 'Sau khi nộp sẽ không thể làm lại.'}</p>
            <div className="row">
              <button className="btn ghost" onClick={() => setConfirm(false)}>Quay lại</button>
              <button className="btn" disabled={busy} onClick={send}>{busy ? 'Đang nộp…' : 'Nộp bài'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const AUTO = 30;
function Result({ r, onReset }) {
  const [sec, setSec] = useState(AUTO);
  useEffect(() => {
    const id = setInterval(() => setSec((x) => x - 1), 1000);
    return () => clearInterval(id);
  }, []);
  useEffect(() => { if (sec <= 0) onReset(); }, [sec]);

  return (
    <div className="wrap"><div className="result card">
      <p className="eyebrow">Kết quả bài thi</p>
      <h1>{r.name}</h1>
      <p className="muted">{r.unit}</p>
      <div className="ring" style={{ '--p': (r.score / r.total) * 100 }}><div><span>{r.score}</span><small>/ {r.total} câu đúng</small></div></div>
      <dl className="facts">
        <div><dt>Thứ hạng</dt><dd>{r.rank} / {r.participants}</dd></div>
        <div><dt>Thời gian làm</dt><dd>{fmtTime(r.durationMs)}</dd></div>
      </dl>
      <div className="row center">
        <a className="btn ghost" href="#/ranking" onClick={() => onReset()}>Xem bảng xếp hạng</a>
        <button className="btn" onClick={onReset}>Thí sinh tiếp theo</button>
      </div>
      <p className="muted small">Tự quay về màn hình nhập thông tin sau {Math.max(sec, 0)} giây.</p>
    </div></div>
  );
}
