# UI-27: Form "saving" states are inconsistent

| Field       | Value                   |
| ----------- | ----------------------- |
| Area        | Forms                   |
| Size        | **XS**                  |
| Priority    | **P2** · rank #23 of 33 |
| Depends on  | none                    |
| Ships alone | Yes                     |

## Brief

While a form is saving, the primary button shows a **black** spinner on a coloured button, which is hard to see and off-palette. Only the Section form also disables "Cancel" while saving. In the other forms you can cancel mid-save and leave the request running.

## Technical details

- `<Spinner className="text-black" />` in `src/dashboard/src/components/curriculum/curriculum-form.tsx:161`, `section/section-form.tsx:266`, `grade/grade-form.tsx:137`, `exam/exam-form.tsx:348`, and the student and teacher forms.
- Cancel disabled while pending only in `components/section/section-form.tsx:259` (`disabled={isPending}`).

## Proposed solution

- Drop `className="text-black"` so the spinner inherits `currentColor` from the button. This could go in `Spinner` defaults, but the simplest fix is removing the override.
- Add `disabled={isPending}` to Cancel in every form.

## Acceptance criteria

- The spinner colour matches the button text in all six forms. Cancel is disabled while saving everywhere.

## Estimated complexity

**XS**

## Dependencies

None.
