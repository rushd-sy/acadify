# UI-14: The Grades table exposes internal IDs

| Field       | Value                   |
| ----------- | ----------------------- |
| Area        | Lists                   |
| Size        | **XS**                  |
| Priority    | **P2** · rank #18 of 33 |
| Depends on  | none                    |
| Ships alone | Yes                     |

## Brief

Grades is the only list whose first column is a database **ID** (`1, 2, 3`). It also labels the name column **"Grade Name"** where every other list says **"Name"**.

## Technical details

- `src/dashboard/src/pages/grades-page.tsx`: columns `ID`, `Grade Name`, `Actions` (probe: `ths: ["ID","Grade Name","Actions"]`).
- Every other list starts with `Name` or `Title` and hides IDs.

## Proposed solution

Remove the `id` column and rename the header to the shared `common.fields.name` key, or whichever key Curriculums uses for "Name".

## Acceptance criteria

- Grades columns: `Name | Actions`.

## Estimated complexity

**XS**

## Dependencies

None.
