# UI-26: "Add student" and "Assign teacher" on a section use one-off dialogs

| Field       | Value                   |
| ----------- | ----------------------- |
| Area        | Modals / Forms          |
| Size        | **S**                   |
| Priority    | **P2** · rank #22 of 33 |
| Depends on  | none                    |
| Ships alone | Yes                     |

## Brief

Inside a section, the "Add Student" and "Assign Teacher" pop-ups are built by hand. Their spacing, button placement, error message and loading behaviour differ from the app's other forms.

## Technical details

- `src/dashboard/src/pages/sections/section-details-page.tsx:563-736` has two inline `<Dialog>` blocks with their own state, `formError` rendering (:614, :710) and submit buttons that swap their label for a spinner (:631, :732).
- All other create/edit forms go through `components/ui/form-dialog.tsx`, either directly or via `components/<entity>/<entity>-modal.tsx`.
- The page file is ~760 lines, which makes it a merge hotspot.

## Proposed solution

Extract `components/section/add-student-to-section-modal.tsx` and `assign-teacher-to-section-modal.tsx` built on `FormDialog`, following the pattern in `components/grade/grade-modal.tsx`. Move the related state and handlers out of the page. There's no behaviour change.

## Acceptance criteria

- Both dialogs look and behave like the Add Grade dialog (layout, ✕, Cancel/Confirm, inline error, pending state).
- `section-details-page.tsx` shrinks by about 170 lines.

## Estimated complexity

**S**

## Dependencies

None. Coordinate with other tasks touching `section-details-page.tsx` (see README hotspots).
