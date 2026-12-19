# UI-32: Button groups round the wrong corner in Arabic

| Field       | Value                   |
| ----------- | ----------------------- |
| Area        | RTL                     |
| Size        | **XS**                  |
| Priority    | **P3** · rank #33 of 33 |
| Depends on  | none                    |
| Ships alone | Yes                     |

## Brief

In Arabic, the layout mirrors correctly almost everywhere. The one exception is button groups: the last select in a group gets its rounded corner on the right, which is the start edge in RTL, so the group looks broken.

## Technical details

- `src/dashboard/src/components/ui/button-group.tsx:8` contains `…[&>[data-slot=select-trigger]:last-of-type]:rounded-r-lg`. This is a physical direction.
- RTL audit otherwise clean: no other `ml-/mr-/pl-/pr-/left-/right-/text-left/text-right` in app code (the `dialog.tsx:64` centring is direction-neutral).

## Proposed solution

`rounded-r-lg` → `rounded-e-lg`.

## Acceptance criteria

- In `dir="rtl"`, the outer corners of a button group are rounded on both ends.

## Estimated complexity

**XS**

## Dependencies

None.
