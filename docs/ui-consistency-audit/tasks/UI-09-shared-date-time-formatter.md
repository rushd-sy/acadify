# UI-09: Dates are formatted differently on each screen

| Field       | Value                   |
| ----------- | ----------------------- |
| Area        | Formatting / i18n       |
| Size        | **S**                   |
| Priority    | **P1** · rank #12 of 33 |
| Depends on  | none                    |
| Blocks      | UI-18 (soft)            |
| Ships alone | Yes                     |
| Assignee    | Adel                    |

## Brief

The same kind of date looks different depending on where you are. The Exams list shows `10/28/2026`, Exam details shows `Oct 28, 2026`, and Teacher Feedback shows `Nov 1, 2026, 12:45 PM`. Users can't compare dates at a glance, and every developer reinvents the format.

## Technical details

Four ad-hoc formatters, all using `toLocale*` with different options (paths under `src/dashboard/src/`):
| Location | Code | Output (en) |
|---|---|---|
| `pages/exams/exams-page.tsx:122` | `toLocaleDateString(lang)` | `10/28/2026` |
| `pages/exams/exam-details-page.tsx:214` | `toLocaleDateString(lang, {…month:'short'…})` | `Oct 28, 2026` |
| `pages/teacher-feedback/teacher-feedback-page.tsx:14-21` | local `formatDate` → `toLocaleString(lang, {...})` | `Nov 1, 2026, 12:45 PM` |
| `components/exam/exam-section-card.tsx:79,84` | `toLocaleDateString` + `toLocaleTimeString` | varies |

`utils/date.util.ts` exists but only handles `<input type="date">` conversion.

## Proposed solution

Add two helpers to `utils/date.util.ts` using `Intl.DateTimeFormat` (no new dependency):

```ts
export const formatDate = (d: string | Date, lang?: string) =>
  new Intl.DateTimeFormat(lang, { dateStyle: 'medium' }).format(new Date(d));
export const formatDateTime = (d: string | Date, lang?: string) =>
  new Intl.DateTimeFormat(lang, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(d));
```

Replace all four call sites and delete the local `formatDate` in the feedback page. Standard: **date-only → `formatDate`, timestamps → `formatDateTime`.**

## Acceptance criteria

- `grep -rn "toLocale\(Date\|Time\)\?String" src/dashboard/src --include=*.tsx` returns nothing.
- The Exams list and Exam details show the same date string for the same exam, in EN and AR.

## Estimated complexity

**S**

## Dependencies

None. UI-18 (feedback details) should use these helpers.
