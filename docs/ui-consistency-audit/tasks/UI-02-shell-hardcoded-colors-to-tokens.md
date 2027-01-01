# UI-02: The sidebar and app shell use hardcoded hex colours instead of theme tokens

| Field       | Value                                                    |
| ----------- | -------------------------------------------------------- |
| Area        | Layout / theming                                         |
| Size        | **M**                                                    |
| Priority    | **P3** · rank #29 of 33                                  |
| Depends on  | none                                                     |
| Blocks      | none (makes any future theme or dark-mode work possible) |
| Ships alone | Yes                                                      |
| assignee            | Mohammad                                                         |

## Brief

The sidebar's colours are typed in as raw hex values instead of coming from the app's theme. It looks right today, but any brand change has to be found and edited by hand, and dark mode isn't possible.

## Technical details

- `src/dashboard/src/layout/LeftNavbar.tsx:43-96` has about 19 hardcoded colours, for example `bg-[#55504A] text-[#F7F3EC]` (:43), `border-[#DCD2C0]/30` (:45), `bg-[#B5603A]` (:46) and `text-[#F7F3EC]` (:51).
- `src/dashboard/src/layout/SharedLayout.css:11-12`: `.shared-layout__sidebar { border-inline-end: 1px solid #dcd2c0; background-color: #55504a; }`.
- The theme already defines sidebar tokens in `src/dashboard/src/index.css:109-116` (`--sidebar`, `--sidebar-foreground`, `--sidebar-primary`, `--sidebar-accent`, `--sidebar-border`…), but nothing uses them.
- The layout is plain CSS (`SharedLayout.css`, BEM classes), while every other component uses Tailwind. `src/dashboard/src/style.css` is empty and nothing imports it.

## Proposed solution

1. Map every hex in `LeftNavbar.tsx` and `SharedLayout.css` to the existing `--sidebar-*` tokens (Tailwind: `bg-sidebar`, `text-sidebar-foreground`, `border-sidebar-border`, `bg-sidebar-primary`…). Adjust the token values in `index.css` if needed so the result looks the same as now.
2. Optional, in the same PR if small: replace `SharedLayout.css` with Tailwind classes in `SharedLayout.tsx`, then delete the CSS file and the empty `style.css`.
3. Compare screenshots before and after in EN and AR. There should be no visual change.

## Acceptance criteria

- `grep -n "#[0-9a-fA-F]\{6\}" src/dashboard/src/layout` returns nothing.
- The sidebar looks pixel-identical, or the change is approved by design.

## Estimated complexity

**M**: mechanical, but needs careful visual QA of active, hover and focus states.

## Dependencies

None. Same file as UI-03 (icons), so the merge is trivial. Either order works.
