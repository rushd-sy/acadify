# UI-04: Some pages are white and others beige, and each page sets its own padding

| Field       | Value                                                                                                      |
| ----------- | ---------------------------------------------------------------------------------------------------------- |
| Area        | Layout                                                                                                     |
| Size        | **M**                                                                                                      |
| Priority    | **P1** · rank #8 of 33                                                                                     |
| Depends on  | none                                                                                                       |
| Blocks      | none (but touches the root element of almost every page, so it's best landed early; see README "hotspots") |
| Ships alone | Yes                                                                                                        |

| assign | m0az |

## Brief

Moving between pages, the content background switches between **white** (Students, Teachers, Sections…) and the brand **beige** (Home, Exam details). Each page also sets its own outer padding and minimum height, so a new page can easily get this wrong too.

## Technical details

- Theme background is `--background` (brand paper/beige), set in `index.css` and applied in `SharedLayout.css`.
- Most pages override it on their root element with `w-full min-h-screen bg-white p-8`:
  - `pages/student/students-page.tsx:103`, `pages/teacher/teachers-page.tsx`, `pages/curriculums-page.tsx:107`, `pages/grades-page.tsx:90`, `pages/sections/sections-page.tsx:124`, `pages/exams/exams-page.tsx:165`
  - `pages/student/students-details-page.tsx:114`, `pages/teacher/teachers-details-page.tsx:102`, `pages/sections/section-details-page.tsx:375`, `pages/teacher-feedback/teacher-feedback-details-page.tsx:28`
- `pages/home-page.tsx` and `pages/exams/exam-details-page.tsx` don't override it, so they show beige. Exam details then puts white `Card`s on beige, unlike every other detail page.
- `min-h-screen` inside a layout that already has a 64px top bar makes pages taller than the viewport.
- (All paths relative to `src/dashboard/src/`.)

## Proposed solution

1. Decide on one content surface; this is a design call. Recommended: white content area with beige shell, which is what most pages already do.
2. Set it **once** on `.shared-layout__content` (or its Tailwind replacement): background, `p-8`, and nothing for min-height.
3. Remove `w-full min-h-screen bg-white p-8` from every page root (and `bg-white` from `CardHeader`s where it only repeats the card background).
4. Check Home and Exam details now look like the rest.

## Acceptance criteria

- No page root has `bg-white`, `min-h-screen` or `p-8`. `grep -rn "min-h-screen bg-white" src/dashboard/src/pages` is empty.
- All authenticated pages share the same background and padding. No vertical scrollbar on short pages (e.g. Curriculums).

## Estimated complexity

**M**: about 12 files, one-line changes each, plus visual QA.

## Dependencies

None. If UI-02 converts `SharedLayout.css` to Tailwind, make this change in whichever version lands second.
