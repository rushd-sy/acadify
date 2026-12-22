# UI-25: The delete confirmation dialog looks and behaves differently from every other dialog

| Field       | Value                  |
| ----------- | ---------------------- |
| Area        | Modals                 |
| Size        | **M**                  |
| Priority    | **P0** · rank #5 of 33 |
| Depends on  | UI-24 (soft)           |
| Ships alone | Yes                    |
| Assignee    | Adel                   |

## Brief

"Add/Edit" dialogs have a soft blurred backdrop, a close ✕, brand-coloured buttons and smaller titles. The **delete confirmation** has a dark flat backdrop, no ✕, a stock grey "Cancel", a bright red "Delete" and a bigger title. It's also used for **"Remove from section"**, where the button still says "Delete", which suggests the student will be deleted from the system.

## Technical details

- `src/dashboard/src/components/ui/delete-modal.tsx:42-85` is a hand-rolled overlay:
  - :43 `fixed inset-0 z-50 … bg-black/40` (no `Dialog` primitive, so no focus trap, no `Esc` handling, no `aria-modal`, no return focus)
  - :57 error box `border-red-200 bg-red-50 text-red-600`
  - :63-76 raw `<button>`s: `bg-gray-200 hover:bg-gray-300` and `bg-red-500 hover:bg-red-600`
  - Confirm label is hardcoded to `common.actions.delete`. The props (`:5-14`) have `title` and `message` but no `confirmLabel`.
- Other dialogs use `components/ui/dialog.tsx` (Radix) through `components/ui/form-dialog.tsx`.
- "Remove" usages: `pages/sections/section-details-page.tsx:738-761` (title `removeFromSection`, button "Delete"), and exam section unassign in `pages/exams/exam-details-page.tsx:~378`.
- Screenshot comparison: Grades → Delete vs Grades → Add Grade.

## Proposed solution

1. Rewrite `DeleteModal` on `Dialog` / `DialogContent` / `DialogHeader` / `DialogFooter` + `Button` (`variant="outline"` Cancel, `variant="destructive"` Confirm). Keep the current props API so all callers keep working.
2. Add an optional `confirmLabel?: string` prop (default `common.actions.delete`) and pass `t('common.actions.remove')` from the remove flows.
3. Show the error with `text-destructive`. Show a `Spinner` inside the confirm button while loading, and disable both buttons.

## Acceptance criteria

- The delete dialog looks the same as `FormDialog` (backdrop, ✕, typography, buttons) and supports Esc and focus trapping.
- Remove flows say "Remove".
- No `gray-` or `red-` utilities in the file.

## Estimated complexity

**M**: one component, about 9 callers to smoke-test.

## Dependencies

Soft UI-24.
