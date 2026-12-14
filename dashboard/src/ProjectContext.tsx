import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { errorMessage, getProjects } from './api';
import type { Project } from './api';
import { useAuth } from './AuthContext';

interface ProjectState {
  projects: Project[];
  selectedId: string; // '' means all projects
  select: (id: string) => void;
  refresh: () => Promise<void>;
  loading: boolean;
  error: string | null;
}

const STORAGE_KEY = 'tracker.projectId';
const Ctx = createContext<ProjectState | null>(null);

function readStored(): string {
  try {
    return localStorage.getItem(STORAGE_KEY) ?? '';
  } catch {
    return '';
  }
}

export function ProjectProvider({ children }: { children: ReactNode }) {
  const { token, role } = useAuth();
  const [projects, setProjects] = useState<Project[]>([]);
  const [selectedId, setSelectedId] = useState<string>(readStored);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const list = await getProjects();
      setProjects(list);
      setError(null);
      // A stored selection may point at a project that no longer exists
      setSelectedId((cur) => (cur && !list.some((p) => p.id === cur) ? '' : cur));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setLoading(false);
    }
  }, []);

  // Projects are admin data: only load them once logged in as admin, and forget them on logout
  useEffect(() => {
    if (token && role === 'admin') {
      void refresh();
    } else {
      setProjects([]);
      setLoading(false);
    }
  }, [token, role, refresh]);

  const select = useCallback((id: string) => {
    setSelectedId(id);
    try {
      localStorage.setItem(STORAGE_KEY, id);
    } catch {
      /* storage unavailable: selection just won't persist */
    }
  }, []);

  const value = useMemo(
    () => ({ projects, selectedId, select, refresh, loading, error }),
    [projects, selectedId, select, refresh, loading, error],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useProjects(): ProjectState {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useProjects must be used inside ProjectProvider');
  return ctx;
}
