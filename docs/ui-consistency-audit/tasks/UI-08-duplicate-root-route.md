# UI-08: Two routes are declared for `/`, so one redirect never runs

| Field       | Value                   |
| ----------- | ----------------------- |
| Area        | Routing                 |
| Size        | **XS**                  |
| Priority    | **P3** · rank #32 of 33 |
| Depends on  | none                    |
| Ships alone | Yes                     |

## Brief

Opening the bare site address always goes to the login page, even for someone who is already logged in. That costs a redirect hop and can flash the login screen.

## Technical details

`src/dashboard/src/App.tsx:56-58`:

```tsx
<Route path="/" element={<Navigate to="/login" replace />} />
<Route path="/" element={<Navigate to="/home" replace />} />
```

React Router matches the first one, so the `/home` redirect is dead code.

## Proposed solution

Keep a single `/` route that redirects based on auth state, e.g. `<Navigate to={user ? '/home' : '/login'} replace />` using `useAuth()`. Or keep only `/home` if `SharedLayout` already redirects anonymous users to `/login`. Check the guard and pick the one-liner.

## Acceptance criteria

- Only one `path="/"` route exists.
- A logged-in user visiting `/` lands on `/home` with no flash of the login page. A logged-out user lands on `/login`.

## Estimated complexity

**XS**

## Dependencies

None.
