# UI-28: No confirmation after saving or deleting

| Field       | Value                    |
| ----------- | ------------------------ |
| Area        | Feedback / Notifications |
| Size        | **M**                    |
| Priority    | **P1** · rank #11 of 33  |
| Depends on  | none                     |
| Blocks      | **UI-29**                |
| Ships alone | Yes                      |

## Brief

When you add, edit or delete a record, the dialog closes and nothing tells you it worked. When something fails outside a dialog, you often see nothing at all. A short "Student added" or "Couldn't delete exam" message is a standard expectation, and the app has no shared way to show one.

## Technical details

- No toast or notification library or component: `components/ui/` has no `sonner`/`toast`, and `src/dashboard/package.json` has `radix-ui` but no toast usage.
- Success handlers close the modal and refetch silently (e.g. every `*-modal.tsx` `onSuccess`).
- Background failures are often only `console.error`: `pages/sections/section-details-page.tsx:109,135,163,185,207,231`, `pages/exams/exams-page.tsx:49,78`, `pages/exams/exam-details-page.tsx:85,92`.

## Proposed solution

1. Add shadcn's `sonner` component (`components/ui/sonner.tsx`, one new dependency, the shadcn standard). Mount `<Toaster richColors position="bottom-right" dir={i18n.dir()} />` once in `SharedLayout`. Mirror the position in RTL.
2. Call `toast.success(t('common.toasts.created', { entity }))` / `updated` / `deleted` in the create/update/delete success paths of every entity modal and `useDeleteModal`.
3. Call `toast.error(getApiErrorMessage(err))` (reusing `lib/api-error.util.ts`) wherever a failure is currently only logged.

## Acceptance criteria

- Each create, update and delete shows a success toast in EN and AR.
- Failures that were console-only now show an error toast.
- Toasts respect RTL.

## Estimated complexity

**M**: small component, many call sites. Could be split into "install + mount + delete flows" and "create/update flows".

## Dependencies

None. **Blocks UI-29.**
