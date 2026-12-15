import { useEffect, useState } from 'react';
import { api } from './api.js';
import Exam from './Exam.jsx';
import Leaderboard from './Leaderboard.jsx';

const useHash = () => {
  const [h, setH] = useState(location.hash.slice(1) || '/');
  useEffect(() => {
    const f = () => setH(location.hash.slice(1) || '/');
    addEventListener('hashchange', f);
    return () => removeEventListener('hashchange', f);
  }, []);
  return h;
};

export default function App() {
  const route = useHash();
  const [cfg, setCfg] = useState(null);
  useEffect(() => { api('config').then((c) => { setCfg(c); document.title = c.title; }).catch(() => {}); }, []);

  return (
    <>
      <header className="top">
        <div className="wrap top-in">
          <a href="#/" className="brand"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#d9a521" d="M12 1.5l3.1 7.2 7.8.7-5.9 5.2 1.8 7.6L12 18l-6.8 4.2 1.8-7.6L1.1 9.4l7.8-.7z"/></svg><span>{cfg?.title || 'Thi trắc nghiệm'}</span></a>
          <nav>
            <a href="#/" className={route === '/' ? 'on' : ''}>Làm bài thi</a>
            <a href="#/ranking" className={route === '/ranking' ? 'on' : ''}>Bảng xếp hạng</a>
          </nav>
        </div>
      </header>
      <main>
        {route === '/ranking' ? <div className="wrap"><Leaderboard /></div> : <Exam cfg={cfg} />}
      </main>
      <footer className="foot">Cuộc thi tìm hiểu 80 năm Ngày Toàn quốc kháng chiến (19/12/1946 - 19/12/2026)</footer>
    </>
  );
}
