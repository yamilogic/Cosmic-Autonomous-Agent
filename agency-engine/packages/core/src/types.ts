export type PhaseStatus =
  | 'draft'
  | 'planning'
  | 'awaiting_approval'
  | 'ready'
  | 'in_progress'
  | 'review'
  | 'rework'
  | 'blocked'
  | 'awaiting_director'
  | 'accepted';

export type TicketStatus =
  | 'backlog'
  | 'ready'
  | 'in_progress'
  | 'review'
  | 'qa'
  | 'rework'
  | 'blocked'
  | 'done';

export type GateStatus = 'pending' | 'passed' | 'failed' | 'not_applicable' | 'blocked';

export interface Project {
  id: string;
  name: string;
  repository_path: string;
  objective: string;
  status: 'active' | 'paused' | 'completed';
  director_thread_id: string | null;
  created_at: string;
}

export interface Phase {
  id: string;
  project_id: string;
  code: string;
  title: string;
  goal: string;
  order_index: number;
  status: PhaseStatus;
  created_at: string;
}

export interface Ticket {
  id: string;
  project_id: string;
  phase_id: string;
  epic_id: string | null;
  title: string;
  objective: string;
  assigned_role: string;
  reviewer_role: string;
  status: TicketStatus;
  priority: 'low' | 'medium' | 'high' | 'critical';
  dependencies: string[];
  acceptance_criteria: string[];
  worktree_ref: string | null;
  haarness_thread_id: string | null;
  repair_attempts: number;
  max_repairs: number;
  created_at: string;
  updated_at: string;
}

export interface QualityGate {
  id: string;
  phase_id: string;
  gate_code: string;
  name: string;
  status: GateStatus;
  evidence: string | null;
  checked_by: string | null;
  updated_at: string;
}

export interface Finding {
  id: string;
  ticket_id: string;
  phase_id: string;
  category: 'qa' | 'security' | 'performance' | 'code_review' | 'docs';
  severity: 'low' | 'medium' | 'high' | 'critical';
  summary: string;
  details: string;
  resolved: boolean;
  created_at: string;
}

export interface AgencyEvent {
  id: number;
  project_id: string;
  event_type: string;
  payload: string;
  created_at: string;
}
