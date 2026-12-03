import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { createProject, errorMessage } from '../api';
import { formatDateTime } from '../format';
import { useProjects } from '../ProjectContext';

export function ProjectsPage() {
  const { projects, selectedId, select, refresh, loading, error } = useProjects();
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [origins, setOrigins] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const create = async () => {
    if (!name.trim()) return;
    setSaving(true);
    setFormError(null);
    try {
      const list = origins
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      await createProject(name.trim(), list);
      setName('');
      setOrigins('');
      await refresh();
    } catch (e) {
      setFormError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  const openSessions = (id: string) => {
    select(id);
    navigate('/sessions');
  };

  return (
    <>
      <h1>Projects</h1>

      <section className="card">
        <h2>New project</h2>
        <div className="row">
          <input
            placeholder="Project name"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <input
            className="grow"
            placeholder="Allowed origins, comma separated (optional) e.g. https://app.example.com"
            value={origins}
            onChange={(e) => setOrigins(e.target.value)}
          />
          <button onClick={create} disabled={saving || !name.trim()}>
            {saving ? 'Creating...' : 'Create'}
          </button>
        </div>
        {formError && <p className="error">{formError}</p>}
      </section>

      {error && <p className="error">Could not load projects: {error}</p>}
      {loading ? (
        <p>Loading...</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Name</th>
              <th>Project key</th>
              <th>Sessions</th>
              <th>Allowed origins</th>
              <th>Created</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {projects.map((p) => (
              <tr key={p.id} className={p.id === selectedId ? 'selected' : ''}>
                <td>{p.name}</td>
                <td>
                  <code>{p.projectKey}</code>{' '}
                  <button
                    className="link"
                    onClick={() => navigator.clipboard?.writeText(p.projectKey)}
                  >
                    copy
                  </button>
                </td>
                <td>{p._count?.sessions ?? 0}</td>
                <td>{p.allowedOrigins.length ? p.allowedOrigins.join(', ') : 'any'}</td>
                <td>{formatDateTime(p.createdAt)}</td>
                <td>
                  <button onClick={() => openSessions(p.id)}>View sessions</button>
                </td>
              </tr>
            ))}
            {projects.length === 0 && (
              <tr>
                <td colSpan={6} className="muted">
                  No projects yet. Create one above.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      )}
    </>
  );
}
