import { useEffect, useState } from 'react';
import { api, fmtTime } from './api.js';

export default function Leaderboard() {
  const [d, setD] = useState(null);
  const [q, setQ] = useState('');
  useEffect(() => {
    const load = () => api('leaderboard').then(setD).catch(() => {});
    load();
    const id = setInterval(load, 15000);
    return () => clearInterval(id);
  }, []);
  if (!d) return <p className="muted pad">Đang tải…</p>;
  const rows = d.rows.map((r, i) => ({ ...r, rank: i + 1 }))
    .filter((r) => !q || (r.name + ' ' + r.unit).toLowerCase().includes(q.toLowerCase()));

  return (
    <div className="page">
      <div className="head">
        <div><p className="eyebrow">Cập nhật tự động</p><h1>Bảng xếp hạng</h1></div>
        <input className="search" placeholder="Tìm theo tên hoặc đơn vị" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <dl className="facts stats">
        <div><dt>Đã hoàn thành</dt><dd>{d.stats.finished}</dd></div>
        <div><dt>Đang làm bài</dt><dd>{d.stats.running}</dd></div>
        <div><dt>Điểm trung bình</dt><dd>{d.stats.avg.toFixed(1)}</dd></div>
        <div><dt>Điểm cao nhất</dt><dd>{d.stats.best}</dd></div>
      </dl>
      <div className="tablewrap card flush">
        <table>
          <thead><tr><th>Hạng</th><th>Họ và tên</th><th>Đơn vị</th><th className="r">Điểm</th><th className="r">Thời gian</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.rank} className={r.rank === 1 && !q ? 'top1' : ''}>
                <td className="rank"><span className={'badge' + (r.rank <= 3 && !q ? ' b' + r.rank : '')}>{r.rank}</span></td><td><strong>{r.name}</strong></td><td>{r.unit}</td>
                <td className="r"><strong>{r.score}</strong>/{r.total}</td><td className="r">{fmtTime(r.durationMs)}</td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan="5" className="empty">Chưa có kết quả.</td></tr>}
          </tbody>
        </table>
      </div>
      <p className="muted small">Xếp theo điểm cao nhất, nếu bằng điểm thì ai làm nhanh hơn xếp trên.</p>
    </div>
  );
}
