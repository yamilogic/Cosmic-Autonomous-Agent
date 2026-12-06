import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { DEFAULT_GATES } from './db.js';
import type {
  AgencyEvent,
  Finding,
  GateStatus,
  Phase,
  PhaseStatus,
  Project,
  QualityGate,
  Ticket,
  TicketStatus,
} from './types.js';

export class AgencyStore {
  constructor(private readonly db: DatabaseSync) {}

  private now(): string {
    return new Date().toISOString();
  }

  emitEvent(projectId: string, eventType: string, payload: unknown): void {
    this.db
      .prepare(
        'INSERT INTO agency_events (project_id, event_type, payload, created_at) VALUES (?, ?, ?, ?)',
      )
      .run(projectId, eventType, JSON.stringify(payload), this.now());
  }

  createProject(input: {
    name: string;
    repository_path: string;
    objective: string;
    director_thread_id?: string | null;
  }): Project {
    const id = `proj_${randomUUID().slice(0, 8)}`;
    const createdAt = this.now();
    this.db
      .prepare(
        'INSERT INTO projects (id, name, repository_path, objective, status, director_thread_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      )
      .run(
        id,
        input.name,
        input.repository_path,
        input.objective,
        'active',
        input.director_thread_id ?? null,
        createdAt,
      );
    this.emitEvent(id, 'project_created', { name: input.name });
    return this.getProject(id)!;
  }

  listProjects(): Project[] {
    return this.db.prepare('SELECT * FROM projects ORDER BY created_at DESC').all() as unknown as Project[];
  }

  getProject(id: string): Project | null {
    const row = this.db.prepare('SELECT * FROM projects WHERE id = ?').get(id);
    return (row as unknown as Project) ?? null;
  }

  createPhase(input: {
    project_id: string;
    code: string;
    title: string;
    goal: string;
    order_index: number;
    status?: PhaseStatus;
  }): Phase {
    const id = `phase_${randomUUID().slice(0, 8)}`;
    const createdAt = this.now();
    const status = input.status ?? (input.order_index === 0 ? 'ready' : 'draft');
    this.db
      .prepare(
        'INSERT INTO phases (id, project_id, code, title, goal, order_index, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      )
      .run(id, input.project_id, input.code, input.title, input.goal, input.order_index, status, createdAt);

    const insertGate = this.db.prepare(
      'INSERT INTO quality_gates (id, phase_id, gate_code, name, status, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
    );
    for (const g of DEFAULT_GATES) {
      insertGate.run(`gate_${randomUUID().slice(0, 8)}`, id, g.code, g.name, 'pending', createdAt);
    }
    this.emitEvent(input.project_id, 'phase_created', { phase_id: id, code: input.code });
    return this.getPhase(id)!;
  }

  getPhase(id: string): Phase | null {
    const row = this.db.prepare('SELECT * FROM phases WHERE id = ?').get(id);
    return (row as unknown as Phase) ?? null;
  }

  listPhases(projectId: string): Phase[] {
    return this.db
      .prepare('SELECT * FROM phases WHERE project_id = ? ORDER BY order_index ASC')
      .all(projectId) as unknown as Phase[];
  }

  updatePhaseStatus(phaseId: string, status: PhaseStatus): Phase {
    const phase = this.getPhase(phaseId);
    if (!phase) throw new Error(`Phase not found: ${phaseId}`);
    this.db.prepare('UPDATE phases SET status = ? WHERE id = ?').run(status, phaseId);
    this.emitEvent(phase.project_id, 'phase_status_changed', { phase_id: phaseId, status });
    return this.getPhase(phaseId)!;
  }

  createTicket(input: {
    project_id: string;
    phase_id: string;
    title: string;
    objective: string;
    assigned_role: string;
    reviewer_role?: string;
    priority?: 'low' | 'medium' | 'high' | 'critical';
    dependencies?: string[];
    acceptance_criteria?: string[];
    max_repairs?: number;
  }): Ticket {
    const id = `tkt_${randomUUID().slice(0, 8)}`;
    const now = this.now();
    this.db
      .prepare(
        `INSERT INTO tickets (
          id, project_id, phase_id, title, objective, assigned_role, reviewer_role,
          status, priority, dependencies_json, acceptance_criteria_json,
          repair_attempts, max_repairs, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 'backlog', ?, ?, ?, 0, ?, ?, ?)`,
      )
      .run(
        id,
        input.project_id,
        input.phase_id,
        input.title,
        input.objective,
        input.assigned_role,
        input.reviewer_role ?? 'code_reviewer',
        input.priority ?? 'medium',
        JSON.stringify(input.dependencies ?? []),
        JSON.stringify(input.acceptance_criteria ?? []),
        input.max_repairs ?? 3,
        now,
        now,
      );
    this.emitEvent(input.project_id, 'ticket_created', { ticket_id: id, phase_id: input.phase_id });
    return this.getTicket(id)!;
  }

  private mapTicket(row: Record<string, unknown>): Ticket {
    return {
      ...(row as unknown as Ticket),
      dependencies: JSON.parse((row.dependencies_json as string) || '[]'),
      acceptance_criteria: JSON.parse((row.acceptance_criteria_json as string) || '[]'),
    };
  }

  getTicket(id: string): Ticket | null {
    const row = this.db.prepare('SELECT * FROM tickets WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    return row ? this.mapTicket(row) : null;
  }

  listTickets(projectId: string, phaseId?: string): Ticket[] {
    const rows = phaseId
      ? (this.db
          .prepare('SELECT * FROM tickets WHERE project_id = ? AND phase_id = ? ORDER BY created_at ASC')
          .all(projectId, phaseId) as Record<string, unknown>[])
      : (this.db
          .prepare('SELECT * FROM tickets WHERE project_id = ? ORDER BY created_at ASC')
          .all(projectId) as Record<string, unknown>[]);
    return rows.map((r) => this.mapTicket(r));
  }

  updateTicketStatus(
    ticketId: string,
    status: TicketStatus,
    extra?: { worktree_ref?: string; haarness_thread_id?: string },
  ): Ticket {
    const ticket = this.getTicket(ticketId);
    if (!ticket) throw new Error(`Ticket not found: ${ticketId}`);
    const now = this.now();
    this.db
      .prepare(
        `UPDATE tickets SET status = ?, worktree_ref = COALESCE(?, worktree_ref),
         haarness_thread_id = COALESCE(?, haarness_thread_id), updated_at = ? WHERE id = ?`,
      )
      .run(status, extra?.worktree_ref ?? null, extra?.haarness_thread_id ?? null, now, ticketId);
    this.emitEvent(ticket.project_id, 'ticket_status_changed', { ticket_id: ticketId, status });
    return this.getTicket(ticketId)!;
  }

  listGates(phaseId: string): QualityGate[] {
    return this.db
      .prepare('SELECT * FROM quality_gates WHERE phase_id = ? ORDER BY gate_code ASC')
      .all(phaseId) as unknown as QualityGate[];
  }

  updateGate(phaseId: string, gateCode: string, status: GateStatus, evidence: string, checkedBy: string): QualityGate {
    const now = this.now();
    this.db
      .prepare(
        'UPDATE quality_gates SET status = ?, evidence = ?, checked_by = ?, updated_at = ? WHERE phase_id = ? AND gate_code = ?',
      )
      .run(status, evidence, checkedBy, now, phaseId, gateCode);
    const phase = this.getPhase(phaseId);
    if (phase) {
      this.emitEvent(phase.project_id, 'gate_updated', { phase_id: phaseId, gate_code: gateCode, status });
    }
    return this.db
      .prepare('SELECT * FROM quality_gates WHERE phase_id = ? AND gate_code = ?')
      .get(phaseId, gateCode) as unknown as QualityGate;
  }

  acceptPhase(phaseId: string, approver: string): { accepted: boolean; reason?: string; unlocked_phase_id?: string } {
    const phase = this.getPhase(phaseId);
    if (!phase) throw new Error(`Phase not found: ${phaseId}`);
    const gates = this.listGates(phaseId);
    const blocking = gates.filter((g) => g.status !== 'passed' && g.status !== 'not_applicable');
    if (blocking.length > 0) {
      return {
        accepted: false,
        reason: `Blocking gates: ${blocking.map((b) => `${b.gate_code}(${b.status})`).join(', ')}`,
      };
    }
    this.updatePhaseStatus(phaseId, 'accepted');
    const nextPhase = this.db
      .prepare('SELECT * FROM phases WHERE project_id = ? AND order_index = ?')
      .get(phase.project_id, phase.order_index + 1) as unknown as Phase | undefined;
    if (nextPhase && nextPhase.status === 'draft') {
      this.updatePhaseStatus(nextPhase.id, 'ready');
    }
    this.emitEvent(phase.project_id, 'phase_accepted', { phase_id: phaseId, approver });
    return { accepted: true, unlocked_phase_id: nextPhase?.id };
  }

  recordFindingAndRepair(input: {
    ticket_id: string;
    category: Finding['category'];
    severity: Finding['severity'];
    summary: string;
    details: string;
  }): { finding: Finding; escalated: boolean; ticket: Ticket } {
    const ticket = this.getTicket(input.ticket_id);
    if (!ticket) throw new Error(`Ticket not found: ${input.ticket_id}`);
    const id = `fnd_${randomUUID().slice(0, 8)}`;
    const now = this.now();
    this.db
      .prepare(
        'INSERT INTO findings (id, ticket_id, phase_id, category, severity, summary, details, resolved, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)',
      )
      .run(id, ticket.id, ticket.phase_id, input.category, input.severity, input.summary, input.details, now);

    const nextAttempts = ticket.repair_attempts + 1;
    const escalated = input.severity === 'critical' || nextAttempts >= ticket.max_repairs;
    const nextStatus: TicketStatus = escalated ? 'blocked' : 'rework';

    this.db
      .prepare('UPDATE tickets SET repair_attempts = ?, status = ?, updated_at = ? WHERE id = ?')
      .run(nextAttempts, nextStatus, now, ticket.id);

    this.emitEvent(ticket.project_id, escalated ? 'ticket_escalated' : 'ticket_rework', {
      ticket_id: ticket.id,
      finding_id: id,
      attempts: nextAttempts,
    });

    const finding = this.db.prepare('SELECT * FROM findings WHERE id = ?').get(id) as unknown as Finding;
    return { finding: { ...finding, resolved: Boolean(finding.resolved) }, escalated, ticket: this.getTicket(ticket.id)! };
  }

  listFindings(projectId: string): Finding[] {
    const rows = this.db
      .prepare(
        `SELECT f.* FROM findings f JOIN phases p ON f.phase_id = p.id WHERE p.project_id = ? ORDER BY f.created_at DESC`,
      )
      .all(projectId) as Array<Record<string, unknown>>;
    return rows.map((r) => ({ ...(r as unknown as Finding), resolved: Boolean(r.resolved) }));
  }

  listEvents(projectId: string, afterId = 0): AgencyEvent[] {
    return this.db
      .prepare('SELECT * FROM agency_events WHERE project_id = ? AND id > ? ORDER BY id ASC LIMIT 200')
      .all(projectId, afterId) as unknown as AgencyEvent[];
  }

  getAgencyStatus(projectId: string): Record<string, unknown> {
    const project = this.getProject(projectId);
    if (!project) throw new Error(`Project not found: ${projectId}`);
    const phases = this.listPhases(projectId);
    const tickets = this.listTickets(projectId);
    const findings = this.listFindings(projectId).filter((f) => !f.resolved);
    return {
      project,
      phases_total: phases.length,
      phases_accepted: phases.filter((p) => p.status === 'accepted').length,
      tickets_total: tickets.length,
      tickets_done: tickets.filter((t) => t.status === 'done').length,
      tickets_in_progress: tickets.filter((t) => t.status === 'in_progress').length,
      tickets_blocked: tickets.filter((t) => t.status === 'blocked').length,
      open_findings: findings.length,
    };
  }
}
