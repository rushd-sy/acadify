# UI-12: Sections show a raw grade ID ("1") instead of the grade name

| Field       | Value                          |
| ----------- | ------------------------------ |
| Area        | Lists / Details / Data display |
| Size        | **S**                          |
| Priority    | **P0** · rank #2 of 33         |
| Depends on  | none                           |
| Ships alone | Yes                            |
| Assignee            | Mohammad                               |

## Brief

On the Sections list and the Section details overview, the **Grade** column shows `1`, `2`, `3`, which are database IDs, where it should say "10th Grade". Users can't work out what the number means.

## Technical details

- `src/dashboard/src/pages/sections/sections-page.tsx:119` renders `section.gradeId`.
- `src/dashboard/src/pages/sections/section-details-page.tsx:414` renders `section.gradeId` in the "Section Overview" block.
- `SectionDto` (`src/dtos/src/section/section.dto.ts:8`) only exposes `gradeId!: number`. There's no grade name.
- The backend repository (`src/service/src/section/data/section.repository.ts`) already uses Prisma `include` for teachers and students, so including `grade` is cheap.

## Proposed solution

Option A (recommended, one request, correct everywhere):

1. Backend: include `grade: { select: { id, name } }` in the section queries, and map `gradeName` (or `grade: { id, name }`) into `SectionDto`.
2. DTOs: add the optional field. It's backward compatible.
3. Frontend: render `section.grade?.name ?? '—'` in both places.

Option B (frontend only): `gradeService.list()` once, build a `Map<id, name>`, and look up names. It's faster to ship but costs an extra request on each page.

## Acceptance criteria

- `/sections` and `/sections/:id` show grade names. No numeric grade IDs are visible.
- An old API with no `grade` field falls back to `—`, not a crash.

## Estimated complexity

**S** (A: about 3 small changes across service, dtos and dashboard; B: frontend only)

## Dependencies

None. Option A spans backend and frontend, but because the field is additive it can ship as backend-first then frontend, or as one PR.
