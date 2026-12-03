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
    </div>
  );
}
