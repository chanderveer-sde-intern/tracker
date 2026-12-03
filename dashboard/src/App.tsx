import { NavLink, Navigate, Route, Routes } from 'react-router-dom';
import { useProjects } from './ProjectContext';
import { ProjectsPage } from './pages/ProjectsPage';
import { SessionsPage } from './pages/SessionsPage';
import { SessionDetailPage } from './pages/SessionDetailPage';

export function App() {
  const { projects, selectedId, select } = useProjects();

  return (
    <>
      <header className="topbar">
        <strong className="brand">Tracker</strong>
        <nav>
          <NavLink to="/projects">Projects</NavLink>
          <NavLink to="/sessions">Sessions</NavLink>
        </nav>
        <label className="project-select">
          Project
          <select value={selectedId} onChange={(e) => select(e.target.value)}>
            <option value="">All projects</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
      </header>

      <main className="page">
        <Routes>
          <Route path="/" element={<Navigate to="/sessions" replace />} />
          <Route path="/projects" element={<ProjectsPage />} />
          <Route path="/sessions" element={<SessionsPage />} />
          <Route path="/sessions/:id" element={<SessionDetailPage />} />
          <Route path="*" element={<p>Page not found.</p>} />
        </Routes>
      </main>
    </>
  );
}
