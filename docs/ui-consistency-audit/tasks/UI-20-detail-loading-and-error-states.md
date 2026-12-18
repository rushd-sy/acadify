# UI-20: Detail pages show loading and "not found" states in three different ways

| Field       | Value                   |
| ----------- | ----------------------- |
| Area        | Details / States        |
| Size        | **S**                   |
| Priority    | **P1** · rank #13 of 33 |
| Depends on  | **UI-19**               |
| Ships alone | Yes                     |

## Brief

While a detail page loads, Students and Teachers show a big line of text, while Sections and Exams show a spinner. When something isn't found, you get large red text, small red text with a back button, or a theme-coloured message, depending on the page. The Section page even says _"Student not found"_ when a **section** is missing.

## Technical details

Paths under `src/dashboard/src/pages/`:
| Page | Loading | Error / not found |
|---|---|---|
| `student/students-details-page.tsx` | 2xl text | :95 `mt-20 text-center text-2xl text-red-600` |
| `teacher/teachers-details-page.tsx` | 2xl text | :87 same as student |
| `exams/exam-details-page.tsx` | `<Spinner/>` :173-174 | :182 `text-red-600` + Back button :185 |
| `sections/section-details-page.tsx` | `<Spinner/>` :264-265 | :272 `text-destructive`, **wrong key** :273 `pages.sections.studentNotFound` |
| `teacher-feedback/teacher-feedback-details-page.tsx` | n/a | :21 `text-2xl text-red-600` |

## Proposed solution

- Loading: centered `<Spinner />` in the content area, on every page.
- Error / not found: one small shared block (e.g. `components/ui/page-state.tsx` exporting `PageError`) with an icon, a `text-destructive` message and a "Back to <list>" button, the same as the UI-19 back link. Before adding the file, check whether an existing empty-state in `DataTable` can be reused.
- Fix the key: `pages.sections.notFound`. Add it to both locales.

## Acceptance criteria

- All 5 detail pages show the same spinner while loading and the same not-found block for `/x/999999`.
- No `text-red-*` left in detail pages.

## Estimated complexity

**S**

## Dependencies

**Hard: UI-19**, because the back target and the header frame come from it.
