# UI-22: Teacher details shows less than the Teachers list

| Field       | Value                   |
| ----------- | ----------------------- |
| Area        | Details / Content       |
| Size        | **XS**                  |
| Priority    | **P2** · rank #24 of 33 |
| Depends on  | UI-19 (soft)            |
| Ships alone | Yes                     |

## Brief

The Teachers list shows each teacher's **Degree**, but opening a teacher hides it. The details page should show at least what the list shows.

## Technical details

- `src/dashboard/src/pages/teacher/teachers-page.tsx`: columns Name, Email, **Degree**.
- `src/dashboard/src/pages/teacher/teachers-details-page.tsx`: fields First Name, Last Name, Phone Number, Email only. No `degree` anywhere in the file.

## Proposed solution

Add a "Degree" field to the details grid, with the same label key as the list column.

Optional follow-up for product: show the teacher's assigned sections and curricula, and the student's sections, marks and feedback. That's a feature, not a consistency fix, so it isn't in scope here.

## Acceptance criteria

- Teacher details shows Degree in EN and AR.

## Estimated complexity

**XS**

## Dependencies

Soft UI-19.
