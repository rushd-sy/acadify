# UI-11: "Add" and "Create" are mixed, and dialogs end in a generic "Submit"

| Field       | Value                  |
| ----------- | ---------------------- |
| Area        | Copy / i18n            |
| Size        | **S**                  |
| Priority    | **P1** · rank #9 of 33 |
| Depends on  | none                   |
| Ships alone | Yes                    |
| assign      | m0az                   |

## Brief

The main button says **"Add Student"**, **"Add Teacher"**, **"Add Section"** and **"Add Grade"**, but **"Create Curriculum"** and **"Create Exam"**. Clicking "Add Grade" opens a dialog titled **"Create Grade"** whose confirm button says **"Submit"**. Edit buttons vary too: "Edit", "Edit Section", and "Edit Exam" with a pencil icon.

## Technical details

- List page actions (`src/dashboard/src/pages/…`):
  - `.add`: `students-page.tsx:108`, `teachers-page.tsx:113`, `grades-page.tsx:95`, `sections-page.tsx:129`
  - `.create`: `curriculums-page.tsx:112`, `exams/exams-page.tsx:171`
- Dialog titles and submit labels come from each `components/<entity>/<entity>-modal.tsx` and `-form.tsx`. The grade dialog renders "Create Grade" / "Cancel" / "Submit".
- Detail pages: `students-details-page.tsx:157` "Edit", `teachers-details-page.tsx:146` "Edit", `section-details-page.tsx:387` "Edit Section", `exam-details-page.tsx:268` "Edit Exam" + `Pencil` icon.

## Proposed solution

Copy rules (EN; AR follows the same pattern):
| Context | Label |
|---|---|
| List primary action | `Add <Entity>` |
| Create dialog title | `Add <Entity>` |
| Edit dialog title | `Edit <Entity>` |
| Dialog confirm (create) | `Add` · (edit) `Save changes` |
| Detail page edit button | `Edit` (no icon, or icon on **all**; pick one) |

Use one key family: `pages.<entity>.add`, `forms.<entity>.titleCreate/titleEdit`, `common.actions.save`. Remove the `.create` keys once nothing references them.

## Acceptance criteria

- All six list pages use `Add …`. Dialog titles match the button that opened them. No dialog shows "Submit".
- EN and AR translation files have no orphaned keys.

## Estimated complexity

**S**: copy plus key renames across about 10 files.

## Dependencies

None. The detail-page Edit button label overlaps with UI-19; whichever lands second follows this table.
