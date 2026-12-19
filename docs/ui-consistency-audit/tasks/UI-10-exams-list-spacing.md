# UI-10: The Exams list sits lower on the page than every other list

| Field       | Value                   |
| ----------- | ----------------------- |
| Area        | Lists                   |
| Size        | **XS**                  |
| Priority    | **P2** · rank #19 of 33 |
| Depends on  | none                    |
| Ships alone | Yes                     |

## Brief

On the Exams page there's an extra gap between the page header and the table. On every other list page the table starts right under the header, so switching between pages makes the content jump.

## Technical details

- `src/dashboard/src/pages/exams/exams-page.tsx:166,192` wraps the header and the table in extra containers with `mt-8`.
- The other lists render `<DataTable>` directly after `<PageHeader>`: `curriculums-page.tsx:117`, `grades-page.tsx:103`, `students-page.tsx:116`, `teachers-page.tsx:121`, `sections-page.tsx:137`, `teacher-feedback-page.tsx:146`.
- Measured: the table header row is at y≈331px on Exams and y≈281px elsewhere (1280×800 viewport).

## Proposed solution

Remove the extra `mt-8` wrapper in `exams-page.tsx` so it follows the same structure as `students-page.tsx`. Keep the error banner, which UI-29 handles.

## Acceptance criteria

The table header sits at the same vertical offset on all list pages.

## Estimated complexity

**XS**

## Dependencies

None. Same file as UI-13, UI-17 and UI-29, so small merges are expected.
