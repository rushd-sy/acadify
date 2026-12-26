# UI-19: Detail pages use two different layouts, and none has a back link (grouped task)

| Field       | Value                                                                                                             |
| ----------- | ----------------------------------------------------------------------------------------------------------------- |
| Area        | Details / Layout                                                                                                  |
| Size        | **L** (grouped)                                                                                                   |
| Priority    | **P1** · rank #7 of 33                                                                                            |
| Depends on  | none                                                                                                              |
| Blocks      | UI-20 (hard), UI-21, UI-22 and UI-18 (soft)                                                                       |
| Ships alone | Yes, as one PR. Kept as a group because splitting it would leave the app with three layouts while it's half done. |
| Assignee    | Adel                                                                                                              |

## Brief

Opening a student, teacher or exam shows a **centered card** with the title in the middle and Edit/Delete at the bottom right. Opening a section shows a **left-aligned page header** with "Edit Section" at the top right, like a list page. There's no breadcrumb or "← Back" link on any of them, so users rely on the browser back button or the sidebar.

## Technical details

Paths under `src/dashboard/src/pages/`:
| Page | Pattern | Title | Actions | Back |
|---|---|---|---|---|
| `student/students-details-page.tsx:114-165` | Card, centered `CardTitle` | "Student Details" (generic) | footer: Edit, Delete | none |
| `teacher/teachers-details-page.tsx:102-156` | Card, centered | "Teacher Details" (generic) | footer: Edit, Delete | none |
| `exams/exam-details-page.tsx:195-276` | Card, centered | exam title | footer: Edit Exam (icon), Delete | only in error state (:185) |
| `teacher-feedback/teacher-feedback-details-page.tsx:28-48` | Card, centered | "Teacher Feedback Details" | footer: Back | Back button |
| `sections/section-details-page.tsx:375-395` | custom `<header>`, left-aligned | section name | top-right: Edit Section | none |

The list pages all use `components/ui/page-header.tsx` (left title + description + top-right action), so the Section details pattern matches the rest of the app. The card pattern is the odd one out.

## Proposed solution

1. Extend `PageHeader` with an optional `backTo?: { href: string; label: string }`. It renders a small `← Back to Students` link above the title, using `ArrowLeft` with the `rtl:rotate-180` class. Don't create a new component if the prop is enough.
2. Every detail page uses `PageHeader` with:
   - **title = the entity's name** ("Rose Streich", "Computer Science – Quiz"), not "Student Details"
   - description = the entity type or a one-line summary
   - actions at the top right, in this order: `Edit` (secondary), `Delete` (destructive; see UI-21)
3. Body: the field grid (label/value) in a `Card` without its own title, reusing the grid from Student details. Section and Exam keep their sub-tables below it.
4. Labels follow UI-11 ("Edit", same icon policy).

## Acceptance criteria

- All 5 detail pages render `PageHeader` with a back link, the entity name as title, and actions at the top right.
- Back links point at the parent list. RTL arrow is flipped.
- No `CardTitle` is used as a page title on detail pages.

## Estimated complexity

**L**: 5 pages plus one shared component, with visual QA in EN and AR. Can be handed out as 1 (PageHeader `backTo`) + 5 (each page) sub-PRs **if** the team accepts a short mixed state.

## Dependencies

None. Blocks UI-20 (hard); UI-21, UI-22 and UI-18 are best done after it (soft).
