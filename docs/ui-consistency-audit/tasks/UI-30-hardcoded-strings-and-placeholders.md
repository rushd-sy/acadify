# UI-30: Some text isn't translated, and form placeholders use joke or foreign values

| Field       | Value                   |
| ----------- | ----------------------- |
| Area        | i18n / Copy             |
| Size        | **XS**                  |
| Priority    | **P2** · rank #26 of 33 |
| Depends on  | none                    |
| Ships alone | Yes                     |

## Brief

A few pieces of text bypass the translation files, so they stay in English in Arabic mode. Form placeholders suggest `test@gmail.com` and a Syrian phone format to every school, which looks unprofessional.

## Technical details

- Translation coverage is otherwise good: no keys are missing between `en` and `ar`, and the extra Arabic plural forms are expected.
- Hardcoded (paths under `src/dashboard/src/`):
  - `components/student/student-form.tsx:210`, `components/teacher/teacher-form.tsx:212` → `placeholder="test@gmail.com"`
  - `components/student/student-form.tsx:228`, `components/teacher/teacher-form.tsx:230` → `placeholder="+963-xxx-xxx-xxx"`
  - `components/exam/exam-form.tsx:302` → `placeholder="https://example.com/exam.pdf"`
  - `pages/error-page.tsx:6` (covered by UI-07)
  - `layout/LeftNavbar.tsx:51` "Acadify": the brand name. Leaving it untranslated is fine, but keep it in a shared constant.

## Proposed solution

Move the placeholders to translation keys (`forms.placeholders.email` = "name@school.edu", `phone` = "+1 555 000 0000" or a locale-appropriate example, `url`). Product chooses the example values.

## Acceptance criteria

- `grep -rn 'placeholder="' src/dashboard/src --include=*.tsx` only matches `t(...)` expressions.

## Estimated complexity

**XS**

## Dependencies

None.
