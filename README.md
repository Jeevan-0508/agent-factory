# Agent Factory

[![CI](https://github.com/Jeevan-0508/agent-factory/actions/workflows/validate.yml/badge.svg?branch=main)](https://github.com/Jeevan-0508/agent-factory/actions/workflows/validate.yml) [![Pages](https://github.com/Jeevan-0508/agent-factory/actions/workflows/pages.yml/badge.svg?branch=main)](https://github.com/Jeevan-0508/agent-factory/actions/workflows/pages.yml) [![License: Apache-2.0](https://img.shields.io/badge/License-Apache%202.0-blue.svg)](LICENSE)

Agent Factory is an evidence-constrained catalog and local-first orchestration workspace for 100 specialist roles. The role names are navigation labels — `zeus-risk-manager`, `shiva-erm-manager`, `vishnu-solution-architect`, and `horus-hr-manager` — while each capability is defined by an explicit job contract, prompt, boundary, deliverable, and runtime status.

## Start with the execution boundary

The public [GitHub Pages dashboard](https://jeevan-0508.github.io/agent-factory/) is a static showcase. It does not execute agents, call providers, expose SQLite, or display private runtime telemetry. The local loopback runtime is the execution plane: it keeps authorization, approval, budgets, tool allowlists, cancellation, recovery, and audit evidence on the operator's machine.

The default provider is `deterministic-local`: it makes no network calls and needs no provider credentials. Real Codex or Paperclip execution is not enabled by default. See the [installation guide](docs/installation.md), [runtime API](docs/runtime-api.md), and [security model](docs/security-model.md) for the detailed boundaries.

## Minimal approval-gated path

From the repository root:

```text
npm install
npm run start:local
```

Open `http://127.0.0.1:8787/dashboard/`, establish the local session, and select **Execution console**. Create a deterministic local task or bounded workflow, then follow the approval path:

```text
DRAFT → VALIDATED → AWAITING_APPROVAL → APPROVED → RUNNING → terminal
```

The corresponding task API sequence is `POST /api/v1/tasks`, `POST /api/v1/tasks/:id/validate`, `POST /api/v1/tasks/:id/request-approval`, `POST /api/v1/tasks/:id/approve`, and `POST /api/v1/tasks/:id/execute`. Inspect `GET /api/v1/tasks/:id/events` for persisted audit evidence. The approval binds to an immutable plan hash; client requests cannot supply their own execution grants.

## Optional Paperclip bridge

Paperclip is an optional, server-side bridge and is disabled unless it is explicitly configured. When enabled, the current bridge is read-only: it supports authenticated health and discovery of the bound company, agents, dashboard, and cost summary. It does not create tasks, cancel work, or execute arbitrary provider operations. The local runtime remains the execution authority, and the bridge is not required for the approval-gated path above. See [provider adapters](docs/provider-adapters.md) for the exact configuration and route boundary.

**[Documentation](docs/role-catalog.md)** · **[Architecture](docs/architecture.md)** · **[Security & governance](docs/security-model.md)**

## The public dashboard

The live GitHub Pages dashboard is a static showcase. It includes the complete eight-experience explorer, search, role profiles, Prompt Studio, workflow design/export, evaluation evidence, Agent Galaxy, Mythology Atlas, governance documentation, and an optional [Council of Entities cinematic opening](docs/divine-council.md). It does not execute agents, call providers, expose SQLite, or display private runtime telemetry.

## Eight universes

Each experience changes composition, typography, interaction language, and how the same registry is discovered — not just the color palette.

| Universe | Discovery language | Visual evidence |
| --- | --- | --- |
| Command Center | Governed operations and truth signals | [desktop](tests/e2e/visual.spec.mjs-snapshots/command-center-visual-desktop.png) |
| Minimal Studio | Editorial index and quiet comparison | [desktop](tests/e2e/visual.spec.mjs-snapshots/minimal-studio-visual-desktop.png) |
| Cyberpunk Neon | High-energy signal routing | [desktop](tests/e2e/visual.spec.mjs-snapshots/cyberpunk-neon-visual-desktop.png) |
| Glass Universe | Layered observatory panels | [desktop](tests/e2e/visual.spec.mjs-snapshots/glass-universe-visual-desktop.png) |
| Agent Galaxy | Evidence-backed capability constellation | [desktop](tests/e2e/visual.spec.mjs-snapshots/agent-galaxy-visual-desktop.png) |
| Mythology Atlas | Cultural reference and role encyclopedia | [desktop](tests/e2e/visual.spec.mjs-snapshots/mythology-atlas-visual-desktop.png) |
| Retro Terminal | Keyboard-first catalog shell | [desktop](tests/e2e/visual.spec.mjs-snapshots/retro-terminal-visual-desktop.png) |
| Neo-Brutalist Lab | Direct contract comparison | [desktop](tests/e2e/visual.spec.mjs-snapshots/neo-brutalist-lab-visual-desktop.png) |

### Gallery

![Command Center](tests/e2e/visual.spec.mjs-snapshots/command-center-visual-desktop.png)
![Minimal Studio](tests/e2e/visual.spec.mjs-snapshots/minimal-studio-visual-desktop.png)
![Cyberpunk Neon](tests/e2e/visual.spec.mjs-snapshots/cyberpunk-neon-visual-desktop.png)
![Glass Universe](tests/e2e/visual.spec.mjs-snapshots/glass-universe-visual-desktop.png)
![Agent Galaxy](tests/e2e/visual.spec.mjs-snapshots/agent-galaxy-visual-desktop.png)
![Mythology Atlas](tests/e2e/visual.spec.mjs-snapshots/mythology-atlas-visual-desktop.png)
![Retro Terminal](tests/e2e/visual.spec.mjs-snapshots/retro-terminal-visual-desktop.png)
![Neo-Brutalist Lab](tests/e2e/visual.spec.mjs-snapshots/neo-brutalist-lab-visual-desktop.png)

Mobile evidence is retained beside the desktop snapshots in `tests/e2e/visual.spec.mjs-snapshots/`, including all eight experiences.

## Architecture

```mermaid
flowchart LR
  Registry["100-role catalog<br/>mythic IDs, capabilities, prompts"] --> Dashboard["Eight-experience dashboard"]
  Dashboard --> Explore["Search · profiles · Prompt Studio"]
  Dashboard --> Design["Workflow designer · Agent Galaxy"]
  Dashboard --> Governance["Evaluation · governance · evidence"]
  Dashboard --> Local["Optional loopback runtime"]
  Local --> Auth["Session + approval gates"]
  Auth --> Engine["Deterministic local engine"]
  Engine --> SQLite["SQLite audit + checkpoints"]
  Engine -. "No GitHub Pages backend" .-> Dashboard
```

Lifecycle: `DRAFT → VALIDATED → AWAITING_APPROVAL → APPROVED → RUNNING → terminal`.

## What is implemented

- 100 catalog roles with stable IDs, mythic aliases, families, prompts, capabilities, deliverables, boundaries, and runtime metadata.
- Eight genuinely different presentation universes over one shared catalog and persisted browser state.
- Optional Council of Entities opening with procedural WebGL geometry, supplied clean ensemble artwork, fictional archetype signals, reduced-motion support, mobile layout, and a non-WebGL fallback.
- Prompt Studio with copyable reusable prompts and role constraints.
- Workflow designer with explicit roles, outputs, gates, feasibility, JSON copy, and export.
- Agent Galaxy edges derived from shared catalog capabilities or explicit workflow adjacency; decorative connections are not presented as evidence.
- Mythology Atlas with a visible rule that codename is not capability.
- V4.1 local runtime with server-controlled authorization, approval transitions, cancellation, timeout, recovery checkpoints, graph validation, audit evidence, and a kill switch.
- V5 OLYMPUS organization builder with seven templates, workspace isolation, reporting-line cycle checks, catalog-backed membership, projects, objectives, export/import, and activity evidence.
- OLYMPUS Engineering Council roster using real catalog role IDs, with a documented ten-stage engineering workflow.
- Bounded GOD LOOP control plane with durable approval-gated runs, hard iteration/concurrency/time/spending limits, non-recursive delegation rules, stop reasons, and evidence events.
- Deterministic task-routing preview that selects the minimum catalog-backed specialist set without pretending delegation occurred.
- Versioned engineering knowledge store with independent approval and reversible reversion.
- Honest benchmark definitions and a completion matrix that separates verified behavior from unavailable real-execution evidence.
- Native project-scoped specialist delegation is verified in the current Codex session for bounded investigation, repair, and cross-review; autonomous recursive GOD LOOP execution and benchmark superiority remain unproven.
- Optional Paperclip bridge with server-side secret handling, exact documented read-only discovery routes, version gating, timeouts, redacted errors, and deterministic mock fixtures.
- Security, catalog, runtime, browser, accessibility, and visual regression coverage in CI.

## Honest limitations

- GitHub Pages is static-only. Backend-dependent execution, SQLite persistence, live tool calls, and private telemetry require the local runtime.
- 30 roles are typed runtime profiles; 70 remain registry-only until separately promoted by the host.
- No provider call or paid service is enabled by default.
- Legal, HR, risk, EU AI Act, and governance roles support structured research and issue spotting; they are not counsel, regulators, auditors, or accountable decision-makers.
- Exactly-once execution is not promised for non-idempotent external operations; inspect the workflow recovery documentation before relying on retries.

## Quick start

```text
npm install
npm test
npm run validate
npm run build:site
npm run test:security
npm run test:runtime
npm run test:e2e
npm run test:e2e:runtime
```

For the local runtime, run `npm run start:local` and open `http://127.0.0.1:8787/dashboard/`. The public dashboard is intentionally separate from that loopback execution surface.

## Documentation map

- [Role catalog](docs/role-catalog.md) · [Prompt library](docs/prompt-library.md) · [Governance](docs/governance.md)
- [Architecture](docs/architecture.md) · [Workflow lifecycle](docs/workflow-lifecycle.md) · [Runtime API](docs/runtime-api.md)
- [Security model](docs/security-model.md) · [Database schema](docs/database-schema.md) · [Evaluation methodology](docs/evaluation-methodology.md)
- [OLYMPUS builder](docs/olympus.md) · [Engineering Council](docs/engineering-council.md) · [Bounded GOD LOOP](docs/god-loop.md)
- [Completion matrix](docs/completion-matrix.md) · [Installation](docs/installation.md) · [Provider adapters](docs/provider-adapters.md)
- [Execution proof](docs/execution-proof.md)
- [Council of Entities opening](docs/divine-council.md)
- [V5 integration assessment](docs/v5-integration-assessment.md) · [V5 architecture decision](docs/v5-architecture-decision.md) · [V5 threat model](docs/v5-threat-model.md)
- [Visual comparison](docs/visual-comparison-v4.md) · [Execution adapter investigation](docs/v5-execution-adapter.md)

## Community testing

Try the [independent reproduction challenge](docs/COMMUNITY_TESTING.md) and share reproducible results, including failures. Contributions and technical criticism are welcome.

## License

Agent Factory is released under the [Apache License 2.0](LICENSE).

You may use, study, modify, and distribute the project — including in commercial products — provided that you preserve the license and attribution notices, document substantial changes, and comply with the license’s patent and redistribution terms. The license includes an express patent grant and a clear no-warranty boundary.

The license covers the source code and original project documentation. Third-party names, logos, mythology references, dependencies, and linked standards remain subject to their own rights and licenses. The catalog’s role prompts are provided as reusable engineering materials, not as legal, regulatory, medical, HR, financial, or security advice. No license grants permission to use a mythological tradition, person, community, or trademark as an endorsement.

## Naming and cultural care

Mythic names are labels for navigation and thematic identity. They do not imply religious authority, cultural ownership, or capabilities beyond the documented role contract.

## Author

Built by [Jeevan-0508](https://github.com/Jeevan-0508). The source repository is public by design; the runtime remains local-first and evidence-constrained.
