# Acadify — Agent Instructions

## Purpose and authority

- Implement only the requested scope. Preserve existing behavior unless explicitly changed.
- Explicit approved requirements govern behavior; architecture decisions govern structure; current working code supplies implementation patterns. Surface material conflicts instead of guessing.
- Read relevant code before proposing or implementing changes. Do not treat incomplete scaffolds or existing defects as reference implementations.
- Treat merged code and accepted review decisions as evidence, not infallible rules. Open PRs and review suggestions are provisional; inspect their status and relevance before adopting them.
- Prefer the smallest maintainable solution. Avoid speculative abstractions, dependencies, and unrelated refactors.

## Repository map

- `src/service`: NestJS backend, Prisma, PostgreSQL, RabbitMQ (`src/service/src/messaging`).
- `src/dashboard`: React, Vite, Tailwind CSS, shadcn/ui.
- `src/dtos`: shared TypeScript contracts and validation DTOs.
- `src/service/prisma/schema.prisma`: persistence schema; migrations live alongside it.
- `docs/ARDs/service-architecture.md`: backend architecture decision.
- `.github/workflows/ci.yml`: CI checks (with Postgres and RabbitMQ services); package manifests define actual commands.
- Use current paths and manifests rather than stale README examples.

## Backend

- Follow the existing domain-oriented module structure: `api`, `services`, `data`, `domain`, `mappers`, and module registration as applicable.
- Controllers handle HTTP concerns, input validation, authentication and delegation.
- Services coordinate use cases; domain objects enforce domain invariants where appropriate.
- Repositories own persistence queries and transactions through PrismaService.
- Use mappers for persistence/domain/DTO conversion consistent with the target module.
- Match existing endpoint contracts, HTTP methods, status codes and exception conventions. Do not normalize unrelated routes.
- Authentication is not authorization. For protected data or mutations, check actor, ownership and relevant assignments. If role infrastructure is missing, flag the gap and obtain a scope decision; never silently grant access.
- Preserve guards and authorization boundaries. Derive mutation actor IDs from authenticated requests, not client-provided audit fields.
- Validate identifiers, inputs, missing records and relevant business constraints. Use domain exception filters where the module already follows that pattern.
- Reuse the existing RabbitMQ messaging module (`src/service/src/messaging`, `MessagingModule`, `MessagingService`) and its configuration/shutdown patterns for brokered messaging; do not introduce parallel messaging or broker infrastructure.
- Register providers, controllers and module dependencies as required.

## Database

- Inspect schema, constraints, relations and existing migrations before changing persistence.
- Respect `archivedAt` semantics on entities and relevant related records; preserve history and audit fields (`createdBy`, `updatedBy`).
- Distinguish entity IDs from user IDs; Student and Teacher use `userId` as their primary key in the current schema.
- Use transactions for operations that must succeed atomically; consider concurrent writes and database constraints.
- Check temporal membership where relevant (e.g. exam date versus section assignment dates). Inspect SQL migrations for constraints not represented in Prisma schema, including active-only unique indexes.
- Fetch only necessary data; use explicit Prisma select for sensitive user relations; keep query shapes and mapper payload types aligned. Avoid unnecessary relation expansion and N+1 queries.
- Use deterministic ordering with tie-breakers where needed; assess pagination for growing lists without introducing it unapproved.
- For optional archived relations, explicitly establish whether to omit, null or retain historical data.
- Do not copy hard-delete or reactivation behavior without verifying its intended semantics.
- Create migrations only when required by approved scope; never rewrite applied migrations casually.
- Never reset, clear, seed, or migrate a shared/production database without explicit authorization.

## Shared DTOs

- Reuse existing contracts from `dtos`; add or extend them only when needed.
- Preserve compatibility for existing consumers. Prefer focused query/detail contracts over unnecessary expansion of widely used DTOs.
- Every HTTP input DTO must have appropriate runtime validation decorators, including nested/batch validation, uniqueness and size bounds where relevant. Check the global ValidationPipe and actual serialization.
- Follow existing class-validator/class-transformer conventions; verify runtime query parsing rather than assuming TypeScript types validate HTTP input.
- Verify numeric precision and JSON wire types (e.g. Decimal, Date, null vs omitted); normalize at the appropriate boundary and reuse existing helpers.
- Export new public DTOs through the relevant barrel files. Never expose secrets or password hashes.
- Check both backend and dashboard consumers when contracts change.

## Dashboard

- Use the shared Axios client (`src/dashboard/src/lib/api-client.ts`) and feature services; preserve credential handling.
- Follow existing React hooks and React Router patterns; do not introduce a new state or fetching framework without approval.
- Reuse PageHeader, DataTable, RowActionsMenu, DeleteModal, useDeleteModal and existing feature modals when appropriate.
- Match nearby UI styling, accessibility, navigation and interaction patterns.
- Handle loading, error, empty and submitting states; prevent duplicate submissions and stale updates where relevant.
- Use existing i18next translations for new/changed user-facing text; maintain en/ar keys, placeholders and relevant plural forms. Respect RTL/LTR, logical CSS, localized numbers and input behavior.
- For async edits, distinguish draft, in-flight, confirmed and failed states; verify retry, close/discard and late responses. Do not claim cancellation of an already submitted write.
- For keyboard workflows, verify focus after selection/save, filtered-list boundaries and accessible controls.
- Keep API contracts typed using shared DTOs; avoid duplicated types and unnecessary requests.

## Reference selection

- Start with the target module, its consumers and the nearest completed analogous feature.
- Candidate references: Student/Curriculum for CRUD; Exam/Section for relationships and domain rules; Students/Exams for listings; Section/Exam details for detail pages; Auth for authentication.
- These are starting points, not mandatory templates. Prefer a more relevant, complete implementation when available.
- Copy intent and conventions, not defects. Keep complexity proportional to the task.

## Decision authority

- Before modifying code, check for missing requirements, contradictions, blockers and material unresolved technical or business decisions.
- Decide routine implementation details independently: names, local helpers, component reuse and equivalent query choices.
- Make safe, scoped improvements or pattern deviations when justified; report meaningful deviations and reasons.
- Ask before changing approved business behavior, introducing major dependencies or architecture, breaking existing contracts, changing authorization semantics, or making destructive/major schema changes.
- For material unresolved decisions, present numbered questions with feasible options, trade-offs and a recommended option, and wait for answers before implementing the affected scope.
- If no material decisions or blockers exist, proceed without unnecessary approval loops; if a new material ambiguity emerges during implementation, pause the affected work and ask before proceeding.

## Working tree and validation

- Inspect git status before edits; preserve unrelated user changes. Never revert or overwrite them.
- Check current branch, intended PR base and dependent changes. Do not assume open PRs are merged. Preserve unrelated shared UI, seed and lockfile changes; do not introduce them for local convenience.
- Do not commit, push, merge, deploy or switch branches without explicit authorization.
- Use pnpm and existing scripts. Inspect `.github/workflows/ci.yml` and package manifests before execution; root `pnpm test` is a placeholder (`echo "No tests yet"`), so run package-level test commands (e.g., `pnpm --filter service test` and `test:e2e`).
- Build shared DTOs before dependent packages when needed; generate Prisma client if required.
- Run proportionate non-destructive checks on affected packages: formatting, lint, type/build and relevant existing tests where practical. Note CI also runs `pnpm prettier --check .`, `dtos` build, `service`/`dashboard` lint and build, and RabbitMQ-backed messaging e2e tests (requiring Postgres and RabbitMQ services).
- Both `service` and `dtos` lint scripts currently use `--fix` (and root `pnpm lint` runs across all packages); prefer non-mutating checks or explicitly scoped files, and avoid repository-wide formatting changes.
- Follow the existing testing patterns and coverage of the target module. Add or update relevant unit and integration tests when warranted by the change. Honor explicit testing requirements and never weaken existing tests or CI checks.- Remove newly introduced unused exports/helpers and duplicated validation; avoid unrelated cleanup.
- Review the final diff against the request. Report checks actually run, failures and skipped checks honestly.

## Workflow routing

- Use `feature-planner` for exploratory ideas, requirements discussions and ticket generation. Planning is read-only unless explicitly requested otherwise.
- Use `task-implementer` for approved tickets and substantial implementation tasks.
- Small unambiguous changes may be implemented directly under these rules.
- Load only the relevant skill and files; expand context only when evidence is missing.
- Keep reports concise: outcome, meaningful decisions/deviations, verification and remaining blockers.
