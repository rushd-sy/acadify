# UI-24: Three unused delete dialogs are still in the codebase

| Field       | Value                                                |
| ----------- | ---------------------------------------------------- |
| Area        | Modals / Code hygiene                                |
| Size        | **XS**                                               |
| Priority    | **P3** · rank #30 of 33                              |
| Depends on  | none                                                 |
| Blocks      | UI-25 (soft: avoids someone "fixing" the wrong file) |
| Ships alone | Yes                                                  |
| Assignee    | Adel                                                 |

## Brief

There are three old delete dialogs with their own "Yes/No" wording that nothing uses. They make it look as if the app has several delete patterns, and a developer could restyle the wrong one.

## Technical details

Zero importers (verified with `grep -rl` across `src/dashboard/src`):

- `src/dashboard/src/components/grade/delete-grade-modal.tsx`
- `src/dashboard/src/components/exam/delete-exam-modal.tsx`
- `src/dashboard/src/components/curriculum/delete-curriculum-modal.tsx`

The live pattern everywhere is `components/ui/delete-modal.tsx` + `hooks/use-delete-modal.ts`.

## Proposed solution

Delete the three files. Remove any translation keys that only they used (check the "Yes"/"No"-style keys in both locales).

## Acceptance criteria

- The files are gone, `pnpm --filter dashboard build` and lint pass, and the locales have no orphaned keys.

## Estimated complexity

**XS**

## Dependencies

None.
