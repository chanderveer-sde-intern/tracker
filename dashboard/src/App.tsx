<<<<<<< Updated upstream
import { useEffect, useState } from 'react';

const API = import.meta.env.VITE_API_URL ?? 'http://localhost:4000';

interface Project {
  id: string;
  name: string;
  projectKey: string;
  createdAt: string;
}

export function App() {
  const [health, setHealth] = useState('checking...');
  const [projects, setProjects] = useState<Project[]>([]);
  const [name, setName] = useState('');

  const load = async () => {
    const res = await fetch(`${API}/projects`);
    setProjects(await res.json());
  };

  useEffect(() => {
    fetch(`${API}/health`)
      .then((r) => r.json())
      .then((d) => setHealth(d.status))
      .catch(() => setHealth('unreachable'));
    load().catch(() => undefined);
  }, []);

  const create = async () => {
    if (!name.trim()) return;
    await fetch(`${API}/projects`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name }),
    });
    setName('');
    load();
  };

  return (
    <div style={{ fontFamily: 'system-ui', maxWidth: 720, margin: '2rem auto', padding: '0 1rem' }}>
      <h1>Tracker Dashboard</h1>
      <p>
        API status: <strong>{health}</strong>
      </p>

      <h2>Projects</h2>
      <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Project name" />
        <button onClick={create}>Create</button>
      </div>
      <ul>
        {projects.map((p) => (
          <li key={p.id}>
            {p.name} — <code>{p.projectKey}</code>
          </li>
        ))}
      </ul>
=======
import { Link, NavLink, Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './AuthContext';
import { useProjects } from './ProjectContext';
import { ChangePasswordPage } from './pages/ChangePasswordPage';
import { LoginPage } from './pages/LoginPage';
import { ProjectsPage } from './pages/ProjectsPage';
import { SessionDetailPage } from './pages/SessionDetailPage';
import { SessionsPage } from './pages/SessionsPage';
import { UsersPage } from './pages/UsersPage';

export function App() {
  const { token, email, role, projectName, mustChangePassword, logout } = useAuth();
  const { projects, selectedId, select } = useProjects();

  if (!token) return <LoginPage />;
  if (mustChangePassword) return <ChangePasswordPage forced />;

  const isAdmin = role === 'admin';

  return (
    <div className="shell">
      <header className="topbar">
        <Link to="/sessions" className="brand-wrap">
          <span className="brand-dot" aria-hidden="true" />
          <strong className="brand">Tracker</strong>
          <span className={`role-pill ${isAdmin ? 'admin' : 'user'}`}>
            {isAdmin ? 'Admin' : projectName ?? 'User'}
          </span>
        </Link>

        <nav>
          {isAdmin && <NavLink to="/projects">Projects</NavLink>}
          {isAdmin && <NavLink to="/users">Users</NavLink>}
          <NavLink to="/sessions">Sessions</NavLink>
          {isAdmin && <NavLink to="/deleted-sessions">Deleted Sessions</NavLink>}
          {!isAdmin && <NavLink to="/change-password">Change Password</NavLink>}
        </nav>

        {isAdmin && (
          <label className="project-select">
            <span>Project</span>
            <select value={selectedId} onChange={(e) => select(e.target.value)}>
              <option value="">All projects</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
        )}

        <div className="user-menu">
          <span className="muted user-email">{email}</span>
          <button className="ghost small" onClick={logout}>
            Log out
          </button>
        </div>
      </header>

      <main className="page">
        <Routes>
          <Route path="/" element={<Navigate to="/sessions" replace />} />
          {isAdmin && <Route path="/projects" element={<ProjectsPage />} />}
          {isAdmin && <Route path="/users" element={<UsersPage />} />}
          <Route path="/sessions" element={<SessionsPage />} />
          {isAdmin && <Route path="/deleted-sessions" element={<SessionsPage deletedOnly />} />}
          <Route path="/sessions/:id" element={<SessionDetailPage />} />
          <Route path="/change-password" element={<ChangePasswordPage />} />
          <Route path="*" element={<Navigate to="/sessions" replace />} />
        </Routes>
      </main>
>>>>>>> Stashed changes
    </div>
  );
}
