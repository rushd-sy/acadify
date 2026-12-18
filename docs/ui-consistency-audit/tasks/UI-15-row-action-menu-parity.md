# UI-15: Row "…" menus offer different items and labels on each page

| Field       | Value                   |
| ----------- | ----------------------- |
| Area        | Lists / Interaction     |
| Size        | **XS**                  |
| Priority    | **P2** · rank #17 of 33 |
| Depends on  | none                    |
| Ships alone | Yes                     |

## Brief

In the "…" menu on each table row, Exams offers **View details / Edit / Delete**, while Students, Teachers and Sections offer only **Edit / Delete**, even though their rows also open a details page. Inside a section, the same action is called **"View profile"** for teachers and **"View"** for students.

## Technical details

| Page (`src/dashboard/src/pages/…`)                         | Row click | Menu items                            |
| ---------------------------------------------------------- | --------- | ------------------------------------- |
| `student/students-page.tsx:124,132,146`                    | → details | Edit, Delete                          |
| `teacher/teachers-page.tsx:129,137,152`                    | → details | Edit, Delete                          |
| `sections/sections-page.tsx:145,151,155`                   | → details | Edit, Delete                          |
| `exams/exams-page.tsx:201,207,211,215`                     | → details | **View details**, Edit, Delete        |
| `sections/section-details-page.tsx:471,480,484` (teachers) | → teacher | **View profile**, Remove from section |
| `sections/section-details-page.tsx:528,537,541` (students) | → student | **View**, Remove from section         |
| `curriculums-page.tsx`, `grades-page.tsx`                  | none      | Edit, Delete                          |

## Proposed solution

Rule: **if a row is clickable, its menu starts with `common.actions.view`.** This helps keyboard and screen-reader users, who can't discover row clicks. Add it to Students, Teachers and Sections, and change "View details" and "View profile" to the same `view` key. Remove the now-unused `viewDetails` and `viewProfile` keys from both locales.

## Acceptance criteria

- Every clickable list row has "View" as its first menu item, with the same label everywhere.

## Estimated complexity

**XS**

## Dependencies

None. `section-details-page.tsx` is a hotspot file (see README).
