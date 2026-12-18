# UI-21: Delete looks like an ordinary button on detail pages, and sections can't be deleted from their page

| Field       | Value                   |
| ----------- | ----------------------- |
| Area        | Details / Actions       |
| Size        | **S**                   |
| Priority    | **P1** · rank #10 of 33 |
| Depends on  | UI-19 (soft)            |
| Ships alone | Yes                     |

## Brief

On Student, Teacher and Exam details, **Delete** looks exactly like **Edit**: same beige button, right next to it. A destructive action should stand out. The Section details page has no Delete at all, although Sections can be deleted from the list.

## Technical details

- `variant="secondary"` on Delete: `src/dashboard/src/pages/student/students-details-page.tsx:161`, `teacher/teachers-details-page.tsx:152`, `exams/exam-details-page.tsx:273`.
- In the list row menus, Delete uses `variant: 'destructive'`, e.g. `students-page.tsx:147`, so lists and details already disagree.
- `sections/section-details-page.tsx:385-390`: only an "Edit Section" button. The list allows delete (`sections-page.tsx:155`).

## Proposed solution

- Use `variant="destructive"` (or `outline` with destructive text, if design prefers a quieter look) for Delete on every detail page.
- Add Delete to Section details, reusing `useDeleteModal` + `DeleteModal` the same way the Sections list does, and navigate to `/sections` on success.

## Acceptance criteria

- Delete is visibly destructive on all detail pages and matches the list menus.
- A section can be deleted from its details page.

## Estimated complexity

**S**

## Dependencies

Soft **UI-19** (the action placement moves there). Doing it first is fine; the variant change carries over.
