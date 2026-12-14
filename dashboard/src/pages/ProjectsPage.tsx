import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { API, createProject, deleteProject, errorMessage, updateProject } from '../api';
import type { Project } from '../api';
import { formatDateTime } from '../format';
import { useProjects } from '../ProjectContext';

export function ProjectsPage() {
  const { projects, selectedId, select, refresh, loading, error } = useProjects();
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [origins, setOrigins] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editOrigins, setEditOrigins] = useState('');
  const [updating, setUpdating] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copiedKeyId, setCopiedKeyId] = useState<string | null>(null);

  const parseOrigins = (raw: string) =>
    raw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

  const create = async () => {
    if (!name.trim()) return;
    setSaving(true);
    setFormError(null);
    try {
      await createProject(name.trim(), parseOrigins(origins));
      setName('');
      setOrigins('');
      await refresh();
    } catch (e) {
      setFormError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  const startEdit = (p: Project) => {
    setEditingId(p.id);
    setEditOrigins(p.allowedOrigins.join(', '));
    setFormError(null);
  };

  const saveEdit = async (id: string) => {
    setUpdating(true);
    setFormError(null);
    try {
      await updateProject(id, { allowedOrigins: parseOrigins(editOrigins) });
      setEditingId(null);
      await refresh();
    } catch (e) {
      setFormError(errorMessage(e));
    } finally {
      setUpdating(false);
    }
  };

  const copySnippet = (p: Project) => {
    const snippet = `import { initTracker } from '@chanderveerthakur/tracker-sdk';\n\nexport const tracker = initTracker({\n  projectKey: '${p.projectKey}',\n  endpoint: '${API}',\n});`;
    void navigator.clipboard?.writeText(snippet);
    setCopiedId(p.id);
    window.setTimeout(() => setCopiedId((cur) => (cur === p.id ? null : cur)), 2000);
  };

  const copyKey = (p: Project) => {
    void navigator.clipboard?.writeText(p.projectKey);
    setCopiedKeyId(p.id);
    window.setTimeout(() => setCopiedKeyId((cur) => (cur === p.id ? null : cur)), 2000);
  };

  const remove = async (p: Project) => {
    const ok = window.confirm(
      `Permanently delete project "${p.name}" and ALL its sessions, events, and users from the database? This cannot be undone.`,
    );
    if (!ok) return;
    setDeletingId(p.id);
    try {
      await deleteProject(p.id);
      if (selectedId === p.id) select('');
      await refresh();
    } catch (e) {
      setFormError(errorMessage(e));
    } finally {
      setDeletingId(null);
    }
  };

  const openSessions = (id: string) => {
    select(id);
    navigate('/sessions');
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Projects</h1>
          <p className="muted">Manage tracked applications, project keys, and origin allowlists.</p>
        </div>
      </div>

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
        <p className="muted">Loading...</p>
      ) : (
        <div className="table-wrap">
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
                  <td>
                    <button className="link strong-link" onClick={() => openSessions(p.id)}>
                      {p.name}
                    </button>
                  </td>
                  <td>
                    <code
                      className="clickable-code"
                      title="Click to copy project key"
                      onClick={() => copyKey(p)}
                    >
                      {p.projectKey}
                    </code>{' '}
                    <button className="link" onClick={() => copyKey(p)}>
                      {copiedKeyId === p.id ? 'copied!' : 'copy'}
                    </button>{' '}
                    <button className="link" onClick={() => copySnippet(p)}>
                      {copiedId === p.id ? 'copied snippet!' : 'snippet'}
                    </button>
                  </td>
                  <td>{p._count?.sessions ?? 0}</td>
                  <td>
                    {editingId === p.id ? (
                      <div className="row">
                        <input
                          className="grow"
                          value={editOrigins}
                          placeholder="https://app.example.com, http://localhost:3000"
                          onChange={(e) => setEditOrigins(e.target.value)}
                        />
                        <button
                          className="small"
                          disabled={updating}
                          onClick={() => saveEdit(p.id)}
                        >
                          {updating ? 'Saving...' : 'Save'}
                        </button>
                        <button
                          className="ghost small"
                          disabled={updating}
                          onClick={() => setEditingId(null)}
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <span>{p.allowedOrigins.length ? p.allowedOrigins.join(', ') : 'any'}</span>
                    )}
                  </td>
                  <td>{formatDateTime(p.createdAt)}</td>
                  <td className="actions-cell">
                    {editingId !== p.id && (
                      <button className="ghost small" onClick={() => startEdit(p)}>
                        Edit origins
                      </button>
                    )}
                    <button className="ghost small" onClick={() => openSessions(p.id)}>
                      View sessions
                    </button>
                    <button
                      className="danger small"
                      disabled={deletingId === p.id}
                      onClick={() => remove(p)}
                    >
                      {deletingId === p.id ? 'Deleting...' : 'Delete'}
                    </button>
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
        </div>
      )}
    </>
  );
}
