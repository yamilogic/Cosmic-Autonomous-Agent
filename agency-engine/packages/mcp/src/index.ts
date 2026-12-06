#!/usr/bin/env node
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { AgencyStore, HaarnessClient, openAgencyDb } from 'agency-engine-core';

const DB_PATH = process.env.AGENCY_DB_PATH || `${process.env.HOME}/.agency-engine/agency.db`;
const HAARNESS_URL = process.env.HAARNESS_API_URL || 'http://127.0.0.1:4096';

const db = openAgencyDb(DB_PATH);
const store = new AgencyStore(db);
const haarness = new HaarnessClient({ baseUrl: HAARNESS_URL, apiKey: process.env.HAARNESS_API_KEY });

const server = new McpServer({
  name: 'agency-engine-mcp',
  version: '0.1.0',
});

const text = (data: unknown) => ({
  content: [{ type: 'text' as const, text: JSON.stringify(data, null, 2) }],
});

server.tool(
  'project_create',
  'Create a new autonomous software engineering project',
  {
    name: z.string(),
    repository_path: z.string(),
    objective: z.string(),
    director_thread_id: z.string().optional(),
  },
  async (args) => text(store.createProject(args)),
);

server.tool('project_list', 'List all projects', {}, async () => text({ projects: store.listProjects() }));

server.tool(
  'agency_status',
  'Get live project progress, phase counts, ticket counts, and open findings',
  { project_id: z.string() },
  async ({ project_id }) => text(store.getAgencyStatus(project_id)),
);

server.tool(
  'phase_create',
  'Create a project phase (auto-seeds G01-G13 quality gates)',
  {
    project_id: z.string(),
    code: z.string(),
    title: z.string(),
    goal: z.string(),
    order_index: z.number().int().min(0),
  },
  async (args) => text(store.createPhase(args)),
);

server.tool(
  'phase_list',
  'List all phases for a project',
  { project_id: z.string() },
  async ({ project_id }) => text({ phases: store.listPhases(project_id) }),
);

server.tool(
  'phase_accept',
  'Accept a phase and unlock the next phase (fails if any required gate is not passed)',
  { phase_id: z.string(), approver: z.string().default('director') },
  async ({ phase_id, approver }) => text(store.acceptPhase(phase_id, approver)),
);

server.tool(
  'ticket_create',
  'Create an engineering ticket inside a phase',
  {
    project_id: z.string(),
    phase_id: z.string(),
    title: z.string(),
    objective: z.string(),
    assigned_role: z.string(),
    priority: z.enum(['low', 'medium', 'high', 'critical']).default('medium'),
    acceptance_criteria: z.array(z.string()).default([]),
  },
  async (args) => text(store.createTicket(args)),
);

server.tool(
  'ticket_list',
  'List tickets for a project or phase',
  { project_id: z.string(), phase_id: z.string().optional() },
  async ({ project_id, phase_id }) => text({ tickets: store.listTickets(project_id, phase_id) }),
);

server.tool(
  'ticket_update_status',
  'Update ticket status (backlog, ready, in_progress, review, qa, rework, blocked, done)',
  {
    ticket_id: z.string(),
    status: z.enum(['backlog', 'ready', 'in_progress', 'review', 'qa', 'rework', 'blocked', 'done']),
    worktree_ref: z.string().optional(),
    haarness_thread_id: z.string().optional(),
  },
  async ({ ticket_id, status, worktree_ref, haarness_thread_id }) =>
    text(store.updateTicketStatus(ticket_id, status, { worktree_ref, haarness_thread_id })),
);

server.tool(
  'gate_list',
  'List G01-G13 quality gates for a phase',
  { phase_id: z.string() },
  async ({ phase_id }) => text({ gates: store.listGates(phase_id) }),
);

server.tool(
  'gate_update',
  'Update a quality gate with verification evidence',
  {
    phase_id: z.string(),
    gate_code: z.string(),
    status: z.enum(['pending', 'passed', 'failed', 'not_applicable', 'blocked']),
    evidence: z.string(),
    checked_by: z.string(),
  },
  async ({ phase_id, gate_code, status, evidence, checked_by }) =>
    text(store.updateGate(phase_id, gate_code, status, evidence, checked_by)),
);

server.tool(
  'finding_record',
  'Record a QA/security/review finding; triggers bounded repair loop or escalates to blocked',
  {
    ticket_id: z.string(),
    category: z.enum(['qa', 'security', 'performance', 'code_review', 'docs']),
    severity: z.enum(['low', 'medium', 'high', 'critical']),
    summary: z.string(),
    details: z.string(),
  },
  async (args) => text(store.recordFindingAndRepair(args)),
);

server.tool(
  'director_consult',
  'Query live project status and optionally wake the Haarness Director thread',
  {
    project_id: z.string(),
    question: z.string(),
    wake_haarness: z.boolean().default(false),
  },
  async ({ project_id, question, wake_haarness }) => {
    const status = store.getAgencyStatus(project_id);
    const project = store.getProject(project_id);
    let haarnessAck: unknown = null;
    if (wake_haarness && project?.director_thread_id) {
      haarnessAck = await haarness.startTurn(project.director_thread_id, {
        prompt: `[Agency Consultation]\nQuestion: ${question}\nLive Status: ${JSON.stringify(status)}`,
      });
    }
    return text({ status, question, haarness_ack: haarnessAck });
  },
);

const transport = new StdioServerTransport();
await server.connect(transport);
