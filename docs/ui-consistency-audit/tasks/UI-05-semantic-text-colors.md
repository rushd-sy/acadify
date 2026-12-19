# UI-05: Secondary text uses raw grey utilities instead of theme tokens

| Field       | Value                   |
| ----------- | ----------------------- |
| Area        | Theming                 |
| Size        | **M**                   |
| Priority    | **P3** · rank #28 of 33 |
| Depends on  | none                    |
| Ships alone | Yes                     |

## Brief

Labels, helper text and empty-state text use generic Tailwind greys, which have a cool blue-grey tint. The rest of the app uses the warm brand palette, so these spots look slightly off-brand, and the colour can't be changed centrally.

## Technical details

- 48 occurrences of `text-gray-*` / `border-gray-*` / `bg-gray-*` under `src/dashboard/src` (`grep -rn "gray-" src/dashboard/src | wc -l`).
- Heaviest: `components/exam/exam-section-card.tsx` (~20), `pages/home-page.tsx`, the detail pages (field labels such as "First Name" render in slate-grey, visible on `/students/:id`), `components/ui/data-table/data-table-pagination.tsx`, `components/ui/data-table/sortable-header.tsx`.
- Also `text-red-600` for errors (`students-details-page.tsx:95`, `teachers-details-page.tsx:87`, `exam-details-page.tsx:182,326`, `teacher-feedback-details-page.tsx:21`), while `section-details-page.tsx:272` correctly uses `text-destructive`.
- shadcn tokens already exist: `text-muted-foreground`, `text-foreground`, `border-border`, `bg-muted`, `text-destructive`.

## Proposed solution

Replace mechanically:
| From | To |
|---|---|
| `text-gray-400/500/600` | `text-muted-foreground` |
| `text-gray-700/800/900` | `text-foreground` |
| `border-gray-*` | `border-border` (or remove; `border` already uses the token) |
| `bg-gray-50/100` | `bg-muted` |
| `text-red-*` (error text) | `text-destructive` |

Leave `components/ui/delete-modal.tsx` alone; UI-25 rewrites it.

## Acceptance criteria

- `grep -rnE "(text|bg|border)-(gray|slate|red)-[0-9]" src/dashboard/src --include=*.tsx | grep -v delete-modal` is empty.
- Visual check: labels and muted text use the warm palette.

## Estimated complexity

**M**: wide but mechanical. It can be split per folder (pages/, components/exam, components/ui) if parallelism is needed.

## Dependencies

None. Expect small textual conflicts with UI-20/UI-21 on the detail pages, so rebase as needed.
