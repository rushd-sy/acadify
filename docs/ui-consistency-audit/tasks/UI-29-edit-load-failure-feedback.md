# UI-29: "Couldn't load this item for editing" is handled differently on each list

| Field       | Value                   |
| ----------- | ----------------------- |
| Area        | Lists / Error states    |
| Size        | **S**                   |
| Priority    | **P2** · rank #21 of 33 |
| Depends on  | **UI-28**               |
| Ships alone | Yes                     |

## Brief

Choosing **Edit** on a row first loads that record. If loading fails, Exams shows a red banner with a "✕" character at the top of the page, while Students, Teachers and Sections show nothing: the click seems to do nothing. Teacher Feedback is the only list with a "Retry" button.

## Technical details

Paths under `src/dashboard/src/pages/`:

- Console only: `student/students-page.tsx:141`, `teacher/teachers-page.tsx:147`, `sections/sections-page.tsx:70`.
- Custom banner: `exams/exams-page.tsx:179-189`, a red box with a literal `✕` glyph and its own colours.
- List-load error with Retry: only `teacher-feedback/teacher-feedback-page.tsx:152`.

## Proposed solution

- Edit-load failures: call `toast.error(...)` (from UI-28) in all four pages and delete the Exams banner block.
- List-load failures: use the Teacher Feedback pattern (message + Retry) as the standard empty/error state of `DataTable`, through an `error` + `onRetry` prop, and use it on every list.

## Acceptance criteria

- Simulating a 500 on GET `/<entity>/:id` from the Edit action shows the same toast on all lists.
- Simulating a 500 on the list GET shows the same error + Retry state on all lists.

## Estimated complexity

**S**

## Dependencies

**Hard: UI-28.**
