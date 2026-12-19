# UI-16: The shared DataTable has no built-in search, so only one list can be searched

| Field       | Value                                 |
| ----------- | ------------------------------------- |
| Area        | Shared components                     |
| Size        | **M**                                 |
| Priority    | **P1** · rank #15 of 33               |
| Depends on  | none                                  |
| Blocks      | **UI-17**                             |
| Ships alone | Yes (no visible change until adopted) |

## Brief

Only Teacher Feedback, and the tables inside a section, have a search box, and each one builds its own. To give every list the same search, the shared table component needs to support it once.

## Technical details

- `src/dashboard/src/components/ui/data-table/` (`data-table.tsx`, `types.ts`, `utils.ts`, `sortable-header.tsx`) **already supports sorting** (`column.sortable`, `types.ts:10`; sorting logic in `utils.ts:108-113`), but has no search or filter.
- Hand-rolled search today:
  - `pages/teacher-feedback/teacher-feedback-page.tsx:37` (`searchQuery` state, manual filter, custom empty state at :167-170)
  - `pages/sections/section-details-page.tsx` (two separate searches for teachers and students)
  - `pages/exams/exam-details-page.tsx:301-306`: a raw `<input>` (see UI-31)
- Placeholders vary ("Search by student, author, or summary…", "Search teachers by name…", "Filter sections…") and so does placement: above the table, beside the section title, or beside a button.

## Proposed solution

Keep it small:

1. Add an optional `search?: { placeholder: string; getText: (row) => string }` prop to `DataTable`. When it's set, render a shared `Input` toolbar above the table (with a search icon at the start, so it works in RTL) and filter rows client-side, case-insensitively.
2. Show a shared "No results for '…'" empty state with a clear button. Reuse the Teacher Feedback copy (`pages.feedback.emptySearch`) generalised to `common.table.noResults`.
3. Migrate **Teacher Feedback** in the same PR as the proof-of-use. Its behaviour should stay the same.
4. Skip server-side search and pagination for now. Data volumes are small. Add them when a list goes past a few hundred rows.

## Acceptance criteria

- `DataTable` with `search` renders the input, filters rows and shows the shared no-results state.
- Teacher Feedback uses it, and its local filter code is deleted.
- Unit test: filtering and the no-results case.

## Estimated complexity

**M**

## Dependencies

None. **Blocks UI-17.**
