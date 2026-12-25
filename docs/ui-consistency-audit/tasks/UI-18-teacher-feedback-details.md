# UI-18: The Teacher Feedback details page is a placeholder that nothing links to

| Field       | Value                      |
| ----------- | -------------------------- |
| Area        | Teacher Feedback           |
| Size        | **M**                      |
| Priority    | **P1** · rank #14 of 33    |
| Depends on  | UI-19 (soft), UI-09 (soft) |
| Ships alone | Yes                        |
| Assignee    | Adel                       |

## Brief

Clicking a feedback row does nothing, unlike every other list that has a details page. If you type the URL by hand (`/teacher-feedback/1`), you get a card that says _"Details view for feedback #1 is ready for implementation."_ The list also shows each summary in full, which makes rows very tall.

## Technical details

- `src/dashboard/src/pages/teacher-feedback/teacher-feedback-page.tsx`: no `onRowClick` and no actions column. Rows have `cursor: auto`. Every other list with a details route uses `onRowClick={(x) => navigate(...)}` (e.g. `students-page.tsx:124`).
- `src/dashboard/src/pages/teacher-feedback/teacher-feedback-details-page.tsx:38` renders the `pages.feedback.detailsPlaceholder` string (`translation.json:290`).
- The route exists in `App.tsx:50-53`.
- The Summary column wraps without limit (rows of 3–5 lines at 1280px).

## Proposed solution

1. List: add `onRowClick={(f) => navigate(`/teacher-feedback/${f.id}`)}`, plus a row menu with "View" to match UI-15. Clamp the summary to 2 lines (`line-clamp-2`).
2. Details: fetch the feedback with the existing `teacher-feedback.service.ts` and show Student (linked), Author (linked), Curriculum, Created at (`formatDateTime` from UI-09) and the full summary, using the shared detail layout (UI-19).
3. Remove the placeholder translation key.

**Product decision needed:** should feedback be editable or deletable here? If so, the update DTO from #253 is already defined. Otherwise the page is read-only.

## Acceptance criteria

- Clicking a feedback row opens a real details page with the fields above, in EN and AR.
- List rows are at most 2 summary lines tall.

## Estimated complexity

**M**

## Dependencies

- Soft **UI-19**: build the page with the shared detail layout. If UI-19 hasn't landed, copy the Student details structure and accept a small migration later.
- Soft **UI-09**: date helper.
