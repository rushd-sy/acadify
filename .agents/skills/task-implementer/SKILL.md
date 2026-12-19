---
name: task-implementer
description: Implement approved Acadify tickets or substantial scoped changes using existing backend, frontend and shared DTO patterns. Use when asked to code, fix or deliver a defined task; not for exploratory feature planning.
---

# Task Implementer

Follow repository AGENTS.md. Own the task from investigation through implementation and verification; do not request approval for routine decisions.

## 1. Establish scope

- Read the ticket, acceptance criteria, dependencies and explicit constraints. For a direct task without formal ACs, derive a short internal checklist from the request without expanding scope.
- Inspect git status and preserve unrelated work.
- Inspect the intended branch/base and relevant PR review feedback when accessible. Check whether dependencies are merged, present in the current branch, or still pending; do not silently cherry-pick or merge.
- Verify blocking dependencies exist in the actual code. If missing, report the blocker rather than silently implementing another ticket.
- Identify any material ambiguity during scoping; resolve it in the Pre-implementation review before modifying code.

## 2. Find references

- Locate the target module, affected consumers and one or two relevant completed implementations.
- Inspect schema, DTOs, controllers, services, repositories, domain/mappers, UI and module registration only as applicable.
- Extract conventions for naming, architecture, error handling, authorization, data lifecycle, state and UI.
- Prefer local patterns. Do not copy incomplete scaffolds, bugs or unnecessary complexity.
- Check existing migrations, DTO barrels, shared UI and localization resources before adding equivalents. Treat unresolved review comments as findings to assess, not automatic scope expansion.
- Keep a short internal implementation plan; proceed to the Pre-implementation review before making edits.

## 3. Pre-implementation review (mandatory before edits)

Before modifying any code, review findings from scoping and reference inspection:

- Confirm alignment across the ticket, acceptance criteria, dependencies, relevant source code and existing patterns (including `src/service/src/messaging` when messaging is involved).
- Identify missing requirements, contradictions, blockers and material technical or business decisions.
- Resolve routine implementation details autonomously without requesting unnecessary approval.
- For material unresolved decisions, present numbered questions with feasible options, trade-offs and a recommended option, then wait for the user's answers before implementing the affected scope.
- If no material decisions or blockers exist, proceed directly to implementation; once resolved, continue implementation automatically.
- Do not turn this stage into full feature planning or rewrite the ticket unnecessarily.

## 4. Implement

- Make the smallest coherent end-to-end change satisfying the approved scope.
- Reuse existing components, helpers, services, messaging patterns (`MessagingModule`/`MessagingService`) and contracts before creating new ones.
- Keep behavior compatible and preserve authentication, authorization, validation, audit fields and soft-delete semantics.
- Consider query efficiency, transaction boundaries, race conditions and frontend request/state consistency when relevant.
- For a PR correction, inspect the actual comment and current diff; fix the root cause, distinguish blocking from optional feedback, and explain any disagreement. Do not resolve threads or post reviews without authorization.
- Adapt existing patterns when the task warrants it. Record meaningful deviations and reasons; ask first for decisions outside the authority defined in AGENTS.md.
- If a new material ambiguity appears during implementation, pause the affected work and ask before proceeding.
- Do not add unrelated features, broad refactors, new testing deliverables or dependencies without justification and required approval.

## 5. Verify and correct

- Inspect the diff and trace each AC to actual implementation evidence.
- Apply a risk-based pre-review: input validation and wire types; actor/ownership and archived relations; concurrency and constraints; async failure/retry/close; en/ar parity, RTL and keyboard focus; shared component/seed scope. Check only relevant items.
- Run relevant non-destructive checks using `.github/workflows/ci.yml` and package scripts (root `pnpm test` is a placeholder; run package-level tests such as `pnpm --filter service test`, and `test:e2e` when RabbitMQ/Postgres prerequisites apply). Remember both `service` and `dtos` lint scripts use `--fix`; avoid broad auto-fix runs and destructive database operations.
- Build shared DTOs and generate Prisma client when required; verify affected consumers.
- Run relevant existing tests when practical. Do not claim unexecuted checks passed.
- Fix task-related failures within scope and recheck the affected behavior. Report unrelated failures or unavailable environment prerequisites.
- Ensure no unrelated files or secrets were introduced. Do not commit, push, merge or deploy without explicit authorization.

## 6. Deliver

Respond in the user's language, concisely:

- **Outcome:** implemented, partial or blocked; summarize changes and important files.
- **References and decisions:** relevant existing patterns; meaningful deviations and why (omit deviations section if none).
- **Acceptance criteria:** satisfied, partially verified or unmet, with evidence and limitations. Distinguish code inspection from runtime verification.
- **Review feedback:** if applicable, identify addressed comments and remaining issues with reasons; distinguish verified fixes from proposed follow-ups.
- **Validation:** commands actually run and results; skipped checks and reasons.
- **Manual verification / blockers:** practical steps and remaining issues, if applicable.

Do not repeat the entire ticket or provide an inflated success report.
