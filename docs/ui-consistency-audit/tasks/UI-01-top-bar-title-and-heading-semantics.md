# UI-01: Top bar always says "Dashboard", and every page has two `<h1>`s

| Field       | Value                  |
| ----------- | ---------------------- |
| Area        | Layout / shell         |
| Size        | **S**                  |
| Priority    | **P0** · rank #4 of 33 |
| Depends on  | none                   |
| Blocks      | none                   |
| Ships alone | Yes                    |
| Assignee            | Mohammad                       |

## Brief

The bar at the top of every screen reads **"Dashboard"**, whether you're on Students, Exams or a section. It never tells you where you are. It is also an `<h1>`, so every page ends up with two main headings. The notification bell next to it looks clickable but does nothing.

## Technical details

- `src/dashboard/src/layout/UpperNavbar.tsx:19` renders `<h1 className="text-lg font-semibold">{t('common.dashboard')}</h1>` as a fixed string.
- Each page also renders its own `<h1>` through `PageHeader` or `CardTitle`. A DOM probe on every list page found two H1s: `H1:Dashboard|18px/600` and `H1:<Page>|24px/700`. That breaks heading hierarchy for screen readers.
- `UpperNavbar.tsx:24-30`: the bell `Button` has an `aria-label` but no `onClick`, popover or route. The app has no notifications feature.
- Verified on every authenticated route in EN and AR (AR shows "لوحة التحكم").

## Proposed solution

1. Work out the section title from the route. One option is a `const TITLES: Record<string, string>` keyed by the first path segment (`/students` → `navigation.students`). The other is to reuse the `NAVBAR_ELEMENTS` array in `LeftNavbar.tsx` (export it), which avoids a second list.
2. Render the title as a `<p>` or `<span>` with the same styling, not an `<h1>`. The page's own heading stays the only `<h1>`.
3. Hide the bell until a notifications feature exists. Remove it, or render it only when a feature flag is set. Don't ship a dead control.

## Acceptance criteria

- On `/students`, `/students/:id`, `/exams/:id` and the other routes, the top bar shows the matching section name in EN and AR.
- `document.querySelectorAll('h1').length === 1` on every authenticated page.
- No visible notification bell, or the bell has a working action.

## Estimated complexity

**S**: one file plus an exported constant, no backend.

## Dependencies

None. Touches `LeftNavbar.tsx` only if `NAVBAR_ELEMENTS` is exported, which is a trivial merge alongside UI-02 and UI-03.
