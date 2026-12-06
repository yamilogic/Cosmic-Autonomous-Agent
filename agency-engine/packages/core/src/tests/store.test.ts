import test from 'node:test';
import assert from 'node:assert/strict';
import { openAgencyDb } from '../db.js';
import { AgencyStore } from '../store.js';

test('AgencyStore enforces phase gates and bounded repair escalation', () => {
  const db = openAgencyDb(':memory:');
  const store = new AgencyStore(db);

  const project = store.createProject({
    name: 'Test SaaS',
    repository_path: '/tmp/repo',
    objective: 'Build auth',
  });
  const p0 = store.createPhase({ project_id: project.id, code: 'P00', title: 'Discovery', goal: 'Scope', order_index: 0 });
  const p1 = store.createPhase({ project_id: project.id, code: 'P01', title: 'Auth', goal: 'Login', order_index: 1 });

  assert.equal(p0.status, 'ready');
  assert.equal(p1.status, 'draft');

  // Cannot accept phase while gates are pending
  const blockedAccept = store.acceptPhase(p0.id, 'director');
  assert.equal(blockedAccept.accepted, false);

  // Pass all gates -> acceptPhase unlocks P01
  for (const gate of store.listGates(p0.id)) {
    store.updateGate(p0.id, gate.gate_code, 'passed', 'verified', 'qa_lead');
  }
  const okAccept = store.acceptPhase(p0.id, 'director');
  assert.equal(okAccept.accepted, true);
  assert.equal(store.getPhase(p1.id)?.status, 'ready');

  // Bounded repair loop escalates at max_repairs
  const tkt = store.createTicket({
    project_id: project.id,
    phase_id: p1.id,
    title: 'Login API',
    objective: 'Implement /login',
    assigned_role: 'backend_engineer',
    max_repairs: 2,
  });

  const r1 = store.recordFindingAndRepair({
    ticket_id: tkt.id,
    category: 'qa',
    severity: 'medium',
    summary: '500 on bad password',
    details: 'stacktrace',
  });
  assert.equal(r1.escalated, false);
  assert.equal(r1.ticket.status, 'rework');

  const r2 = store.recordFindingAndRepair({
    ticket_id: tkt.id,
    category: 'qa',
    severity: 'medium',
    summary: 'Still failing',
    details: 'stacktrace',
  });
  assert.equal(r2.escalated, true);
  assert.equal(r2.ticket.status, 'blocked');
});
