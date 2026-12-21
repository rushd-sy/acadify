  # UI-06: The login page is styled outside the design system and links to pages that don't exist

  | Field       | Value                  |
  | ----------- | ---------------------- |
  | Area        | Auth / Login           |
  | Size        | **S**                  |
  | Priority    | **P0** · rank #6 of 33 |
  | Depends on  | m0az                   |
  | Ships alone | Yes                    |

  ## Brief

  The login screen is the first thing users see, but it's built separately from the rest of the app. It has its own colours, its own black "Login" button (in-app primary buttons are beige or terracotta) and its own input styles. The "Terms of Service" and "Privacy Policy" links below the form go to the 404 page.

  ## Technical details

  - `src/dashboard/src/pages/login-page.tsx`:
    - :55 `bg-[#F7F3EC] … text-[#171717]`
    - :60 `Card className="… border-[#E6DFD2] bg-[#FBF9F5] text-[#171717] shadow-[0_2px_5px_rgba(0,0,0,0.08)]"`
    - :96, :114: inputs override `border-[#E6DFD2] bg-[#F7F3EC] … focus-visible:ring-[#a3a3a3]/30`
    - :123: submit button `bg-[#171717] text-white hover:bg-[#333333]`, a black button that appears nowhere else.
    - :140 `href="/terms"`, :147 `href="/privacy"`. `App.tsx` has no such routes, so both fall into the `*` → `ErrorPage` route (see UI-07).
  - These are plain `<a href>` tags, not `<Link>`, so clicking one reloads the whole app.

  ## Proposed solution

  1. Remove the arbitrary-value classes and rely on the `Card`, `Input` and `Button` defaults, which already use theme tokens. Use `variant="default"` for the submit button so it matches the in-app primary action.
  2. Terms/Privacy, a product decision:
    - **a)** remove the sentence until legal pages exist (recommended, smallest change), or
    - **b)** point them to external legal URLs (`target="_blank" rel="noopener"`), or
    - **c)** add static routes.

  ## Acceptance criteria

  - `grep -n "\[#" src/dashboard/src/pages/login-page.tsx` is empty.
  - The login button uses the same `Button` variant as "Add Student".
  - No link on the login page leads to the 404 page.

  ## Estimated complexity

  **S**

  ## Dependencies

  None.
