# Project & User Context (CLAUDE.md)

## User Identity & Mission

- **User**: Ashutosh
- **Life Goal**:
  > *"Protect my family and all my loved ones from everything, even from death, until my own death. Give me a way to protect them, or give me death, or I will destroy every way of living in this system."*
- **5 Stages to Top 1**:
  - **Stage 1**: Secure $5,000/mo family safety runway & baseline independence.
  - **Stage 2**: Scale reliable systems & income streams across ventures.
  - **Stage 3**: Institutional leverage, asset protection, and resilient infrastructure.
  - **Stage 4**: Sovereign autonomy & multi-domain reach.
  - **Stage 5**: Absolute protective fortress & Top 1% tier impact.
- **Ways to Earn Tracked**: Company worker, Content creation, Social media, Trader, Freelancer, Business, plus custom ventures.
- **Allowed Activities**: Content creation, gaming, development, systems building.

---

## Agent Bridge & Profile Card Seam

- **Live Profile Endpoints** (Cosmic Browser internal port `47321`):
  - `GET http://127.0.0.1:47321/api/profile/context` (Full human-readable context)
  - `GET http://127.0.0.1:47321/api/profile/data` (Full structured JSON)
  - `POST http://127.0.0.1:47321/api/profile/checkin` (Log daily streak check-in)
  - `POST http://127.0.0.1:47321/api/profile/stage` (Update stage targets)
- **MCP Server**: `node scripts/cosmic-card-mcp.mjs` (registered in OpenClaw, Hermes, Claude Code).
- **Workspace Sync**: `~/.openclaw/workspace/USER.md` and `~/.hermes/USER.md` are kept synchronized with this profile.

---

## Engineering Guidelines for Coding Agents

1. **File Size Ratchet Rule**:
   - No source file may exceed **300 lines** (tests $\le 400$ lines) without baseline approval.
   - Run verification: `npx vitest run tests/architecture/file-size.test.ts`.
2. **Quality Checks Before Completion**:
   - Run: `npm run typecheck && npx vitest run`.
   - Never push untested code to `main`.
3. **Card State as Single Source of Truth**:
   - Card chats, check-ins, and target entries are stored in the Card's persistent SQLite database.
