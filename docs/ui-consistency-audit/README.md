# UI Consistency Audit: Dashboard

**Date:** 2026-12-18 · **Scope:** `src/dashboard` (every authenticated route, the login page and the 404 page, in EN and AR) · **Baseline commit:** `90a425d`

## How this was produced

1. The app was run locally with seeded data and every route was walked in Chrome DevTools: `/login`, `/home`, the 7 list pages, the 5 detail pages, the create and delete dialogs, Arabic/RTL and 404. Screenshots were taken and a DOM probe compared headings, buttons, inputs, table columns, row behaviour and vertical offsets across pages.
2. A code-level review of `pages/`, `components/`, `layout/`, `hooks/` and `i18n/` found the places where the same concept is implemented in different ways.
3. Every finding was checked against the code before it was written up. File and line references are relative to the repo root unless a task says otherwise.

## Task format

Each file in [`tasks/`](./tasks) is a self-contained ticket:

- **Brief**: what's wrong, in plain language.
- **Technical details**: exact files and lines, the current behaviour, and evidence.
- **Proposed solution**: the target pattern and the smallest change that reaches it.
- **Acceptance criteria**: how to check it's done.
- **Estimated complexity**: T-shirt size. XS ≈ under 1h · S ≈ half a day · M ≈ 1–2 days · L ≈ 3+ days.
- **Dependencies**: _hard_ means it must merge first; _soft_ means it's easier after, but not required.

Every task can be deployed on its own. **UI-19** is the one deliberate _grouped_ task, because doing it in parts would leave a third detail-page layout in production for a while.

## Priority order (urgency × consistency impact)

Each task file also carries a **Priority** row (`P0`–`P3` and its rank).

**How tasks were ranked**, in this order:

1. **Urgency.** Does the UI show _wrong or misleading_ information, lead to a dead end, or create an accessibility or destructive-action risk?
2. **Consistency impact.** How many screens are affected, and how visible is it? A problem on every page outranks one on a single page.
3. **Effort.** Among similar impact, cheaper first, so quick wins land early.
4. Hard dependencies are respected. Within a level, a blocked task is ranked after the task that blocks it.

| Level  | Meaning                                                                                                            |
| ------ | ------------------------------------------------------------------------------------------------------------------ |
| **P0** | Wrong or misleading data, dead ends, or risky wording. Fix first.                                                  |
| **P1** | Inconsistencies across the whole app that users notice on many screens. These have the biggest consistency payoff. |
| **P2** | Visible but limited to one page or one component.                                                                  |
| **P3** | Mostly invisible: code health, theme plumbing, rare edge cases. Pick up opportunistically.                         |

| Rank | ID                                                             | Title                                                      | Size | Level | Why here                                                                                     |
| ---- | -------------------------------------------------------------- | ---------------------------------------------------------- | ---- | ----- | -------------------------------------------------------------------------------------------- |
| 1    | [UI-23](tasks/UI-23-section-details-fake-student-number.md)    | Fabricated student numbers                                 | XS   | P0    | Shows invented identifiers that staff may copy into records. Trivial to remove.              |
| 2    | [UI-12](tasks/UI-12-sections-show-grade-name.md)               | Sections show grade ID                                     | S    | P0    | Meaningless "1/2/3" on a list and a detail page.                                             |
| 3    | [UI-13](tasks/UI-13-exams-show-curriculum-name.md)             | Exams show curriculum ID                                   | S    | P0    | Same problem on the Exams list and details; Teacher Feedback already shows names.            |
| 4    | [UI-01](tasks/UI-01-top-bar-title-and-heading-semantics.md)    | Top bar always "Dashboard", double `<h1>`, dead bell       | S    | P0    | Wrong title on **every** page, an a11y heading issue, and a control that does nothing.       |
| 5    | [UI-25](tasks/UI-25-rebuild-delete-modal-on-dialog.md)         | Delete modal off-brand / not a11y / "Delete" for "Remove"  | M    | P0    | Destructive action with misleading wording and no focus trap. Used by about 9 flows.         |
| 6    | [UI-06](tasks/UI-06-login-page-design-system.md)               | Login off design system, dead legal links                  | S    | P0    | First screen every user sees; two links go to the 404 page.                                  |
| 7    | [UI-19](tasks/UI-19-shared-detail-page-layout.md)              | One detail-page layout + back link (grouped)               | L    | P1    | Largest consistency payoff: 5 pages, 2 layouts, no back navigation. Unblocks 20, 21, 22, 18. |
| 8    | [UI-04](tasks/UI-04-consistent-page-surface-and-container.md)  | White vs beige page surfaces                               | M    | P1    | Background switches between screens. Touches every page root, so land it early.              |
| 9    | [UI-11](tasks/UI-11-primary-action-and-dialog-wording.md)      | "Add" vs "Create" / "Submit" / Edit labels                 | S    | P1    | Wording mismatch on 6 lists and every dialog.                                                |
| 10   | [UI-21](tasks/UI-21-destructive-delete-and-section-delete.md)  | Delete not destructive on details; no section delete       | S    | P1    | Delete looks identical to Edit on 3 pages.                                                   |
| 11   | [UI-28](tasks/UI-28-toast-feedback-for-mutations.md)           | No save/delete feedback                                    | M    | P1    | Every mutation is silent. Unblocks UI-29.                                                    |
| 12   | [UI-09](tasks/UI-09-shared-date-time-formatter.md)             | Four date formats                                          | S    | P1    | Same data looks different across 4 screens.                                                  |
| 13   | [UI-20](tasks/UI-20-detail-loading-and-error-states.md)        | Loading/error states differ; wrong "student not found" key | S    | P1    | 3 styles across 5 pages; wrong message on Sections. Needs UI-19.                             |
| 14   | [UI-18](tasks/UI-18-teacher-feedback-details.md)               | Feedback details placeholder, unreachable                  | M    | P1    | The only list without drill-down, and a "ready for implementation" page reachable by URL.    |
| 15   | [UI-16](tasks/UI-16-data-table-search.md)                      | Shared DataTable search                                    | M    | P1    | Enabler for UI-17; no visible change by itself.                                              |
| 16   | [UI-17](tasks/UI-17-adopt-search-and-sort-on-all-lists.md)     | Search/sort on all lists                                   | M    | P1    | Gives all 6 lists the same interaction. Needs UI-16.                                         |
| 17   | [UI-15](tasks/UI-15-row-action-menu-parity.md)                 | Row menu parity                                            | XS   | P2    | Quick win across 4 tables.                                                                   |
| 18   | [UI-14](tasks/UI-14-grades-remove-id-column.md)                | Grades ID column                                           | XS   | P2    | Quick win, one page.                                                                         |
| 19   | [UI-10](tasks/UI-10-exams-list-spacing.md)                     | Exams list spacing                                         | XS   | P2    | Visible layout jump, one page.                                                               |
| 20   | [UI-07](tasks/UI-07-styled-not-found-page.md)                  | Unstyled 404                                               | XS   | P2    | Rarely seen, but jarring and untranslated. Partly hidden once UI-06 removes the dead links.  |
| 21   | [UI-29](tasks/UI-29-edit-load-failure-feedback.md)             | Edit/list load failure handling                            | S    | P2    | Only on failures. Needs UI-28.                                                               |
| 22   | [UI-26](tasks/UI-26-section-details-dialogs-to-form-dialog.md) | Section one-off dialogs                                    | S    | P2    | Two dialogs on one page.                                                                     |
| 23   | [UI-27](tasks/UI-27-form-submit-pending-states.md)             | Form pending states                                        | XS   | P2    | Brief moment during saving, all forms.                                                       |
| 24   | [UI-22](tasks/UI-22-teacher-details-missing-degree.md)         | Teacher details hides Degree                               | XS   | P2    | Content gap on one page.                                                                     |
| 25   | [UI-03](tasks/UI-03-distinct-sidebar-icons.md)                 | Duplicate sidebar icons                                    | XS   | P2    | Small visual polish.                                                                         |
| 26   | [UI-30](tasks/UI-30-hardcoded-strings-and-placeholders.md)     | Placeholders / hardcoded strings                           | XS   | P2    | Only visible in empty form fields.                                                           |
| 27   | [UI-31](tasks/UI-31-exam-details-raw-search-input.md)          | Raw input on Exam details                                  | XS   | P2    | One input.                                                                                   |
| 28   | [UI-05](tasks/UI-05-semantic-text-colors.md)                   | Grey/red utilities → tokens                                | M    | P3    | Subtle tint difference; mainly maintainability.                                              |
| 29   | [UI-02](tasks/UI-02-shell-hardcoded-colors-to-tokens.md)       | Shell hex → tokens                                         | M    | P3    | No visual change; enables theming later.                                                     |
| 30   | [UI-24](tasks/UI-24-remove-dead-delete-modals.md)              | Dead delete modals                                         | XS   | P3    | Invisible to users. Do it right before UI-25 (soft dependency).                              |
| 31   | [UI-33](tasks/UI-33-route-param-parsing.md)                    | Param parsing                                              | XS   | P3    | Only hand-typed bad URLs.                                                                    |
| 32   | [UI-08](tasks/UI-08-duplicate-root-route.md)                   | Duplicate `/` route                                        | XS   | P3    | Redirect hop on the bare URL.                                                                |
| 33   | [UI-32](tasks/UI-32-button-group-rtl-radius.md)                | Button-group RTL corner                                    | XS   | P3    | Edge case in Arabic only.                                                                    |

**Quick wins.** If you have spare capacity, these XS tasks are cheap and can be picked from any level at any time without disturbing the order: UI-23, UI-15, UI-14, UI-10, UI-24 (do it right before UI-25).

**Ranking and parallel waves.** Rank is the order to _start_ work in. The waves below show what _can_ run in parallel. If several people are free, hand out tasks top-down within the current wave.

## Inventory

| ID                                                             | Title                                                        | Area           | Size     | Hard deps | Soft deps    |
| -------------------------------------------------------------- | ------------------------------------------------------------ | -------------- | -------- | --------- | ------------ |
| [UI-01](tasks/UI-01-top-bar-title-and-heading-semantics.md)    | Top bar always says "Dashboard"; two `<h1>`s; dead bell      | Layout         | S        | none      | none         |
| [UI-02](tasks/UI-02-shell-hardcoded-colors-to-tokens.md)       | Sidebar/shell hardcoded hex → theme tokens                   | Theming        | M        | none      | none         |
| [UI-03](tasks/UI-03-distinct-sidebar-icons.md)                 | Duplicate sidebar icons                                      | Navigation     | XS       | none      | none         |
| [UI-04](tasks/UI-04-consistent-page-surface-and-container.md)  | White vs beige page surfaces; per-page padding               | Layout         | M        | none      | none         |
| [UI-05](tasks/UI-05-semantic-text-colors.md)                   | `text-gray-*`/`text-red-*` → semantic tokens                 | Theming        | M        | none      | none         |
| [UI-06](tasks/UI-06-login-page-design-system.md)               | Login page off design system; dead Terms/Privacy links       | Auth           | S        | none      | none         |
| [UI-07](tasks/UI-07-styled-not-found-page.md)                  | Unstyled, untranslated 404 page                              | Errors         | XS       | none      | none         |
| [UI-08](tasks/UI-08-duplicate-root-route.md)                   | Duplicate `/` route                                          | Routing        | XS       | none      | none         |
| [UI-09](tasks/UI-09-shared-date-time-formatter.md)             | Four different date formats                                  | Formatting     | S        | none      | none         |
| [UI-10](tasks/UI-10-exams-list-spacing.md)                     | Exams list offset lower than other lists                     | Lists          | XS       | none      | none         |
| [UI-11](tasks/UI-11-primary-action-and-dialog-wording.md)      | "Add" vs "Create", "Submit", Edit labels                     | Copy           | S        | none      | none         |
| [UI-12](tasks/UI-12-sections-show-grade-name.md)               | Sections show grade ID instead of name                       | Data display   | S        | none      | none         |
| [UI-13](tasks/UI-13-exams-show-curriculum-name.md)             | Exams show "Curriculum ID" / "Curriculum #3"                 | Data display   | S        | none      | none         |
| [UI-14](tasks/UI-14-grades-remove-id-column.md)                | Grades table exposes IDs                                     | Lists          | XS       | none      | none         |
| [UI-15](tasks/UI-15-row-action-menu-parity.md)                 | Row menus differ (View / View details / View profile)        | Lists          | XS       | none      | none         |
| [UI-16](tasks/UI-16-data-table-search.md)                      | DataTable has no shared search                               | Shared comp.   | M        | none      | none         |
| [UI-17](tasks/UI-17-adopt-search-and-sort-on-all-lists.md)     | Search and sort only on some lists                           | Lists          | M (6×XS) | **UI-16** | UI-12        |
| [UI-18](tasks/UI-18-teacher-feedback-details.md)               | Feedback details is a placeholder and unreachable            | Feedback       | M        | none      | UI-19, UI-09 |
| [UI-19](tasks/UI-19-shared-detail-page-layout.md)              | Two detail-page layouts, no back link (**grouped**)          | Details        | L        | none      | UI-11        |
| [UI-20](tasks/UI-20-detail-loading-and-error-states.md)        | Three loading/error styles; wrong "student not found" key    | Details        | S        | **UI-19** | UI-33        |
| [UI-21](tasks/UI-21-destructive-delete-and-section-delete.md)  | Delete not destructive on details; no delete on section      | Details        | S        | none      | UI-19        |
| [UI-22](tasks/UI-22-teacher-details-missing-degree.md)         | Teacher details hides Degree                                 | Details        | XS       | none      | UI-19        |
| [UI-23](tasks/UI-23-section-details-fake-student-number.md)    | Fabricated student numbers in section details                | Data integrity | XS       | none      | none         |
| [UI-24](tasks/UI-24-remove-dead-delete-modals.md)              | Three unused delete modals                                   | Modals         | XS       | none      | none         |
| [UI-25](tasks/UI-25-rebuild-delete-modal-on-dialog.md)         | Delete modal off-brand, not a11y, says "Delete" for "Remove" | Modals         | M        | none      | UI-24        |
| [UI-26](tasks/UI-26-section-details-dialogs-to-form-dialog.md) | Section add-student/assign-teacher dialogs are one-offs      | Modals         | S        | none      | none         |
| [UI-27](tasks/UI-27-form-submit-pending-states.md)             | Black spinner on buttons; Cancel enabled while saving        | Forms          | XS       | none      | none         |
| [UI-28](tasks/UI-28-toast-feedback-for-mutations.md)           | No success/error feedback after save or delete               | Feedback       | M        | none      | none         |
| [UI-29](tasks/UI-29-edit-load-failure-feedback.md)             | Edit-load and list-load failures handled differently         | Errors         | S        | **UI-28** | none         |
| [UI-30](tasks/UI-30-hardcoded-strings-and-placeholders.md)     | Untranslated text, `test@gmail.com` placeholders             | i18n           | XS       | none      | none         |
| [UI-31](tasks/UI-31-exam-details-raw-search-input.md)          | Raw `<input>` on Exam details                                | Forms          | XS       | none      | none         |
| [UI-32](tasks/UI-32-button-group-rtl-radius.md)                | `rounded-r-lg` breaks button groups in RTL                   | RTL            | XS       | none      | none         |
| [UI-33](tasks/UI-33-route-param-parsing.md)                    | Two ways of parsing `:id` → different invalid-ID UX          | Routing        | XS       | none      | none         |

**Totals:** 33 tasks: 14 × XS, 10 × S, 8 × M, 1 × L.

## Dependency graph

Only hard dependencies are shown; soft ones are listed in the table.

```
UI-16 ──► UI-17
UI-19 ──► UI-20
UI-28 ──► UI-29
```

Everything else is independent.

## Suggested waves (maximum parallelism)

| Wave                           | Tasks                                                                                                  | Notes                                                                               |
| ------------------------------ | ------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------- |
| **1** (start now, in parallel) | 01, 02, 03, 04, 05, 06, 07, 08, 09, 10, 11, 12, 13, 14, 15, 16, 19, 23, 24, 26, 27, 28, 30, 31, 32, 33 | Land **UI-04** and **UI-19** early; they touch many page roots and headers.         |
| **2**                          | 17 (split per page), 20, 29, 25, 21, 22, 18                                                            | Each is unblocked by a wave-1 task. 21, 22 and 18 are better after 19; 25 after 24. |

## Merge hotspots

These files are touched by several tasks. Assign one owner or merge them in sequence to avoid conflicts:
| File | Tasks |
|---|---|
| `src/dashboard/src/pages/sections/section-details-page.tsx` | 05, 12, 15, 19, 20, 21, 23, 26, 33, (25 callers) |
| `src/dashboard/src/pages/exams/exam-details-page.tsx` | 04, 05, 09, 11, 13, 19, 20, 21, 31 |
| `src/dashboard/src/pages/exams/exams-page.tsx` | 04, 09, 10, 11, 13, 17, 29 |
| `src/dashboard/src/layout/LeftNavbar.tsx` | 01 (export only), 02, 03 |
| `src/dashboard/src/i18n/locales/{en,ar}/translation.json` | most tasks; keep key changes additive and resolve conflicts at the end |

## Noted but out of scope

These are feature requests, not consistency fixes, so they're mentioned here and not ticketed:

- Pagination on list pages: the component exists but isn't needed at current data volumes.
- Richer detail pages: a student's sections, marks and feedback; a teacher's assignments.
- A real `studentNumber` field (see UI-23).
- A notifications feature (see UI-01).
- Detail pages for Curriculums and Grades.
