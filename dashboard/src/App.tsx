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
    </div>
  );
}
