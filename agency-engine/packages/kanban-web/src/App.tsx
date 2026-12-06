import { useEffect, useState } from 'react';

const API = 'http://127.0.0.1:47400/api';
const COLUMNS = ['backlog', 'ready', 'in_progress', 'review', 'qa', 'rework', 'blocked', 'done'] as const;

interface Project { id: string; name: string; objective: string; status: string; }
interface Phase { id: string; code: string; title: string; status: string; }
interface Ticket {
  id: string; phase_id: string; title: string; assigned_role: string;
  status: string; priority: string; repair_attempts: number; max_repairs: number;
}
interface Gate { id: string; gate_code: string; name: string; status: string; }

export function App() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [projectId, setProjectId] = useState<string>('');
  const [phases, setPhases] = useState<Phase[]>([]);
  const [phaseId, setPhaseId] = useState<string>('');
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [gates, setGates] = useState<Gate[]>([]);
  const [newProjName, setNewProjName] = useState('');
  const [error, setError] = useState('');

  async function loadProjects() {
    try {
      const res = await fetch(`${API}/projects`);
      const data = await res.json();
      setProjects(data.projects || []);
      if (!projectId && data.projects?.[0]?.id) setProjectId(data.projects[0].id);
      setError('');
    } catch {
      setError('Cannot reach agency-engine-core at http://127.0.0.1:47400');
    }
  }

  async function loadProjectData(pid: string) {
    if (!pid) return;
    const [pRes, tRes] = await Promise.all([
      fetch(`${API}/projects/${pid}/phases`).then((r) => r.json()),
      fetch(`${API}/projects/${pid}/tickets`).then((r) => r.json()),
    ]);
    setPhases(pRes.phases || []);
    setTickets(tRes.tickets || []);
    if (!phaseId && pRes.phases?.[0]?.id) setPhaseId(pRes.phases[0].id);
  }

  async function loadGates(phId: string) {
    if (!phId) return;
    const gRes = await fetch(`${API}/phases/${phId}/gates`).then((r) => r.json());
    setGates(gRes.gates || []);
  }

  useEffect(() => {
    loadProjects();
    const timer = setInterval(loadProjects, 4000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    loadProjectData(projectId);
    const timer = setInterval(() => loadProjectData(projectId), 3000);
    return () => clearInterval(timer);
  }, [projectId]);

  useEffect(() => {
    loadGates(phaseId);
  }, [phaseId]);

  async function createProject() {
    if (!newProjName.trim()) return;
    const res = await fetch(`${API}/projects`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: newProjName.trim(), repository_path: '.', objective: 'Autonomous delivery' }),
    });
    const data = await res.json();
    setNewProjName('');
    setProjectId(data.project.id);
    loadProjects();
  }

  async function acceptPhase() {
    if (!phaseId) return;
    const res = await fetch(`${API}/phases/${phaseId}/accept`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ approver: 'human' }),
    });
    const data = await res.json();
    if (!data.accepted) setError(data.reason || 'Phase not ready');
    else setError('');
    loadProjectData(projectId);
  }

  const visibleTickets = phaseId ? tickets.filter((t) => t.phase_id === phaseId) : tickets;

  return (
    <div className="app">
      <div className="topbar">
        <h1>Agency Engine — Live Kanban</h1>
        <div className="row">
          <select value={projectId} onChange={(e) => { setProjectId(e.target.value); setPhaseId(''); }}>
            {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          <input placeholder="New project name..." value={newProjName} onChange={(e) => setNewProjName(e.target.value)} />
          <button className="primary" onClick={createProject}>Create Project</button>
          {phaseId && <button className="primary" onClick={acceptPhase}>Accept Phase</button>}
        </div>
      </div>

      {error && <div style={{ color: '#f85149', marginBottom: 12 }}>{error}</div>}

      <div className="phases">
        {phases.map((ph) => (
          <div key={ph.id} className={`phase-pill ${ph.id === phaseId ? 'active' : ''}`} onClick={() => setPhaseId(ph.id)}>
            <div className="meta"><span>{ph.code}</span><span className="badge">{ph.status}</span></div>
            <div style={{ fontWeight: 600, marginTop: 4, fontSize: 13 }}>{ph.title}</div>
          </div>
        ))}
      </div>

      <div className="board">
        {COLUMNS.map((col) => (
          <div key={col} className="col">
            <h3>{col.replace('_', ' ')} ({visibleTickets.filter((t) => t.status === col).length})</h3>
            {visibleTickets.filter((t) => t.status === col).map((t) => (
              <div key={t.id} className="card">
                <div className="card-title">{t.title}</div>
                <div className="meta">
                  <span>{t.assigned_role}</span>
                  <span>{t.repair_attempts > 0 ? `repairs ${t.repair_attempts}/${t.max_repairs}` : t.priority}</span>
                </div>
              </div>
            ))}
          </div>
        ))}
      </div>

      {gates.length > 0 && (
        <>
          <h3 style={{ fontSize: 14, marginBottom: 8 }}>Phase Quality Gates (G01–G13)</h3>
          <div className="gates">
            {gates.map((g) => (
              <div key={g.id} className="gate">
                <span><strong>{g.gate_code}</strong> {g.name}</span>
                <span className={`badge status-${g.status}`}>{g.status}</span>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
