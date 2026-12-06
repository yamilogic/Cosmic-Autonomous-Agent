import http from 'node:http';
import { openAgencyDb } from './db.js';
import { AgencyStore } from './store.js';

const PORT = Number(process.env.AGENCY_PORT || 47400);
const DB_PATH = process.env.AGENCY_DB_PATH || `${process.env.HOME}/.agency-engine/agency.db`;

const db = openAgencyDb(DB_PATH);
const store = new AgencyStore(db);

function json(res: http.ServerResponse, status: number, data: unknown): void {
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,POST,PATCH,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type,Authorization',
  });
  res.end(JSON.stringify(data));
}

async function readBody(req: http.IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  if (chunks.length === 0) return {};
  return JSON.parse(Buffer.concat(chunks).toString('utf8')) as Record<string, unknown>;
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    json(res, 204, {});
    return;
  }

  const url = new URL(req.url || '/', `http://127.0.0.1:${PORT}`);
  const path = url.pathname;

  try {
    if (req.method === 'GET' && path === '/api/health') {
      return json(res, 200, { ok: true, db: DB_PATH });
    }

    if (req.method === 'GET' && path === '/api/projects') {
      return json(res, 200, { projects: store.listProjects() });
    }

    if (req.method === 'POST' && path === '/api/projects') {
      const body = await readBody(req);
      const project = store.createProject({
        name: String(body.name || 'Untitled Project'),
        repository_path: String(body.repository_path || process.cwd()),
        objective: String(body.objective || ''),
        director_thread_id: body.director_thread_id ? String(body.director_thread_id) : null,
      });
      return json(res, 201, { project });
    }

    const statusMatch = path.match(/^\/api\/projects\/([^/]+)\/status$/);
    if (req.method === 'GET' && statusMatch) {
      return json(res, 200, store.getAgencyStatus(statusMatch[1]));
    }

    const phasesMatch = path.match(/^\/api\/projects\/([^/]+)\/phases$/);
    if (phasesMatch) {
      if (req.method === 'GET') return json(res, 200, { phases: store.listPhases(phasesMatch[1]) });
      if (req.method === 'POST') {
        const b = await readBody(req);
        const phase = store.createPhase({
          project_id: phasesMatch[1],
          code: String(b.code || 'P00'),
          title: String(b.title || 'Phase'),
          goal: String(b.goal || ''),
          order_index: Number(b.order_index ?? 0),
        });
        return json(res, 201, { phase });
      }
    }

    const acceptMatch = path.match(/^\/api\/phases\/([^/]+)\/accept$/);
    if (req.method === 'POST' && acceptMatch) {
      const b = await readBody(req);
      return json(res, 200, store.acceptPhase(acceptMatch[1], String(b.approver || 'director')));
    }

    const gatesMatch = path.match(/^\/api\/phases\/([^/]+)\/gates$/);
    if (req.method === 'GET' && gatesMatch) {
      return json(res, 200, { gates: store.listGates(gatesMatch[1]) });
    }

    const gateUpdateMatch = path.match(/^\/api\/phases\/([^/]+)\/gates\/([^/]+)$/);
    if (req.method === 'POST' && gateUpdateMatch) {
      const b = await readBody(req);
      const gate = store.updateGate(
        gateUpdateMatch[1],
        gateUpdateMatch[2],
        (b.status as 'passed' | 'failed' | 'not_applicable' | 'blocked') || 'passed',
        String(b.evidence || ''),
        String(b.checked_by || 'qa_lead'),
      );
      return json(res, 200, { gate });
    }

    const ticketsMatch = path.match(/^\/api\/projects\/([^/]+)\/tickets$/);
    if (ticketsMatch) {
      if (req.method === 'GET') {
        const phaseId = url.searchParams.get('phase_id') || undefined;
        return json(res, 200, { tickets: store.listTickets(ticketsMatch[1], phaseId) });
      }
      if (req.method === 'POST') {
        const b = await readBody(req);
        const ticket = store.createTicket({
          project_id: ticketsMatch[1],
          phase_id: String(b.phase_id),
          title: String(b.title || 'Untitled Ticket'),
          objective: String(b.objective || ''),
          assigned_role: String(b.assigned_role || 'backend_engineer'),
          priority: (b.priority as 'low' | 'medium' | 'high' | 'critical') || 'medium',
          acceptance_criteria: Array.isArray(b.acceptance_criteria) ? b.acceptance_criteria.map(String) : [],
        });
        return json(res, 201, { ticket });
      }
    }

    const ticketStatusMatch = path.match(/^\/api\/tickets\/([^/]+)\/status$/);
    if (req.method === 'PATCH' && ticketStatusMatch) {
      const b = await readBody(req);
      const ticket = store.updateTicketStatus(
        ticketStatusMatch[1],
        b.status as 'backlog' | 'ready' | 'in_progress' | 'review' | 'qa' | 'rework' | 'blocked' | 'done',
      );
      return json(res, 200, { ticket });
    }

    const findingsMatch = path.match(/^\/api\/projects\/([^/]+)\/findings$/);
    if (req.method === 'GET' && findingsMatch) {
      return json(res, 200, { findings: store.listFindings(findingsMatch[1]) });
    }

    const createFindingMatch = path.match(/^\/api\/tickets\/([^/]+)\/findings$/);
    if (req.method === 'POST' && createFindingMatch) {
      const b = await readBody(req);
      const result = store.recordFindingAndRepair({
        ticket_id: createFindingMatch[1],
        category: (b.category as 'qa' | 'security' | 'performance' | 'code_review' | 'docs') || 'qa',
        severity: (b.severity as 'low' | 'medium' | 'high' | 'critical') || 'medium',
        summary: String(b.summary || 'Defect detected'),
        details: String(b.details || ''),
      });
      return json(res, 201, result);
    }

    const eventsMatch = path.match(/^\/api\/projects\/([^/]+)\/events$/);
    if (req.method === 'GET' && eventsMatch) {
      const afterId = Number(url.searchParams.get('after_id') || 0);
      return json(res, 200, { events: store.listEvents(eventsMatch[1], afterId) });
    }

    json(res, 404, { error: 'Not found' });
  } catch (err) {
    json(res, 500, { error: err instanceof Error ? err.message : String(err) });
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`agency-engine-core listening on http://127.0.0.1:${PORT}`);
});
