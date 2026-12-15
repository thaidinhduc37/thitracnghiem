import { useEffect, useState } from 'react';
import { api } from './api.js';
import Exam from './Exam.jsx';
import Leaderboard from './Leaderboard.jsx';
import Admin from './Admin.jsx';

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
  useEffect(() => { api('/config').then((c) => { setCfg(c); document.title = c.title; }).catch(() => {}); }, []);

  return (
    <>
      <header className="top">
        <div className="wrap top-in">
          <a href="#/" className="brand">{cfg?.title || 'Thi trắc nghiệm'}</a>
          <nav>
            <a href="#/" className={route === '/' ? 'on' : ''}>Làm bài thi</a>
            <a href="#/ranking" className={route === '/ranking' ? 'on' : ''}>Bảng xếp hạng</a>
          </nav>
        </div>
      </header>
      <main className="wrap">
        {route === '/ranking' ? <Leaderboard />
          : route === '/admin' ? <Admin />
          : <Exam cfg={cfg} />}
      </main>
      <footer className="wrap foot">
        <a href="#/admin">Quản trị</a>
      </footer>
    </>
  );
}
