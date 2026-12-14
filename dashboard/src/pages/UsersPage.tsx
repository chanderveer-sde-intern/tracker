import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { createUser, deleteUser, errorMessage, getUsers } from '../api';
import type { ProjectUser } from '../api';
import { formatDateTime } from '../format';
import { useProjects } from '../ProjectContext';

export function UsersPage() {
  const { projects } = useProjects();
  const [users, setUsers] = useState<ProjectUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [projectId, setProjectId] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const data = await getUsers();
      setUsers(data);
      setError(null);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!projectId && projects.length > 0) {
      setProjectId(projects[0].id);
    }
  }, [projects, projectId]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password || !projectId) return;
    setSaving(true);
    setFormError(null);
    try {
      await createUser({ email: email.trim(), password, projectId });
      setEmail('');
      setPassword('');
      await load();
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const remove = async (u: ProjectUser) => {
    if (!window.confirm(`Remove user ${u.email}? They will no longer be able to log in.`)) return;
    try {
      await deleteUser(u.id);
      await load();
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Users</h1>
          <p className="muted">
            Create project-scoped user accounts. Users must change their temporary password on first login.
          </p>
        </div>
      </div>

      <section className="card">
        <h2>New user</h2>
        <form className="row" onSubmit={submit}>
          <input
            type="email"
            placeholder="user@company.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
          <input
            type="password"
            placeholder="Temporary password (min 8 chars)"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            minLength={8}
            required
          />
          <select
            className="grow"
            value={projectId}
            onChange={(e) => setProjectId(e.target.value)}
            required
          >
            {projects.length === 0 && <option value="">Create a project first</option>}
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.projectKey})
              </option>
            ))}
          </select>
          <button disabled={saving || !email.trim() || password.length < 8 || !projectId}>
            {saving ? 'Creating...' : 'Create user'}
          </button>
        </form>
        {formError && <p className="error">{formError}</p>}
      </section>

      {error && <p className="error">{error}</p>}

      {loading ? (
        <p className="muted">Loading users...</p>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Email</th>
                <th>Assigned project</th>
                <th>Project key</th>
                <th>Password status</th>
                <th>Created</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id}>
                  <td>{u.email}</td>
                  <td>{u.project.name}</td>
                  <td>
                    <code>{u.project.projectKey}</code>
                  </td>
                  <td>
                    <span className={`badge ${u.mustChangePassword ? 'warn-badge' : 'active'}`}>
                      {u.mustChangePassword ? 'Pending change' : 'Active'}
                    </span>
                  </td>
                  <td>{formatDateTime(u.createdAt)}</td>
                  <td className="actions-cell">
                    <button className="danger small" onClick={() => remove(u)}>
                      Delete
                    </button>
                  </td>
                </tr>
              ))}
              {users.length === 0 && (
                <tr>
                  <td colSpan={6} className="muted">
                    No users yet. Create one above and assign a project.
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

