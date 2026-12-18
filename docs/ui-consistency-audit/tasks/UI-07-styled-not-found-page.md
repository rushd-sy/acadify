# UI-07: The 404 page is a bare, unstyled heading with no way back

| Field       | Value                   |
| ----------- | ----------------------- |
| Area        | Error states            |
| Size        | **XS**                  |
| Priority    | **P2** · rank #20 of 33 |
| Depends on  | none                    |
| Ships alone | Yes                     |

## Brief

Any unknown URL, including the Terms and Privacy links on the login page, shows a plain browser-default heading "Page not found (404)." There's no layout, no styling and no button back into the app.

## Technical details

- `src/dashboard/src/pages/error-page.tsx:6` renders only `<div><h1>Page not found (404).</h1></div>`. The DOM probe on `/does-not-exist` confirmed `#root` contains just that.
- The route `<Route path="*" element={<ErrorPage />} />` (`App.tsx:60`) sits outside both `AuthLayout` and `SharedLayout`, so no shell or theme is applied.
- The string is hardcoded English. It isn't in `translation.json`, so it never shows in Arabic.

## Proposed solution

- Center a `Card` (same look as the login card) with an i18n title and description and a `Button` "Back to home" that links to `/home`. If the user isn't authenticated, the existing guard redirects to `/login`.
- Add `errors.notFound.title`, `errors.notFound.description` and `errors.notFound.cta` to the `en` and `ar` translations.

## Acceptance criteria

- `/does-not-exist` shows a styled, translated page with a working link back.

## Estimated complexity

**XS**

## Dependencies

None.
