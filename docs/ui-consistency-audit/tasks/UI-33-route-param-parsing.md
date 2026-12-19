# UI-33: Invalid IDs in the URL are handled differently on each detail page

| Field       | Value                        |
| ----------- | ---------------------------- |
| Area        | Details / Routing            |
| Size        | **XS**                       |
| Priority    | **P3** · rank #31 of 33      |
| Depends on  | none (pairs well with UI-20) |
| Ships alone | Yes                          |

## Brief

Typing a bad address like `/students/abc` or `/sections/abc` behaves differently from `/teachers/abc` or `/exams/abc`. The pages read the ID from the URL in two different ways, so users get different error messages for the same mistake.

## Technical details

Paths under `src/dashboard/src/pages/`:

- `useNumericParam('id')` (shared hook `hooks/use-numeric-param.ts`): `teacher/teachers-details-page.tsx:23`, `exams/exam-details-page.tsx:29`, `teacher-feedback/teacher-feedback-details-page.tsx:17`.
- Raw `useParams` + manual parsing: `student/students-details-page.tsx:21`, `sections/section-details-page.tsx:48` (+ `common.messages.invalidId` at :97).

## Proposed solution

Switch the student and section details pages to `useNumericParam('id')` and delete the manual parsing.

## Acceptance criteria

- `/students/abc`, `/teachers/abc`, `/sections/abc`, `/exams/abc` and `/teacher-feedback/abc` all show the same invalid-ID state (and, after UI-20, the same not-found block).

## Estimated complexity

**XS**

## Dependencies

None.
