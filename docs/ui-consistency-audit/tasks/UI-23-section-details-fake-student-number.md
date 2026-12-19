# UI-23: Section details shows invented student numbers

| Field       | Value                    |
| ----------- | ------------------------ |
| Area        | Details / Data integrity |
| Size        | **XS**                   |
| Priority    | **P0** · rank #1 of 33   |
| Depends on  | none                     |
| Ships alone | Yes                      |
| Assignee    | Mohammed Arrata          |

## Brief

The Students table inside a section has a **Number** column (`20230011`, `20230014`…). These numbers aren't stored anywhere. The page makes them up from the internal ID, and they appear on no other screen. Staff might copy them into official documents.

## Technical details

- `src/dashboard/src/pages/sections/section-details-page.tsx:43-44`:
  ```ts
  const getStudentNumber = (student: SectionStudent) =>
    `202300${student.studentId}`;
  ```
  It's used for the Number column and the search placeholder ("Search students by name, email, or number…").
- `model Student` in `src/service/prisma/schema.prisma:10-23` has no number field.

## Proposed solution

- **Now:** remove the column, the helper and "number" from the search placeholder and matcher, in both locales.
- **Later (product):** if schools need student numbers, add a real `studentNumber` field (DB → DTO → Students list, details and form). That's a separate feature ticket.

## Acceptance criteria

- No fabricated identifiers are rendered anywhere.

## Estimated complexity

**XS**

## Dependencies

None. `section-details-page.tsx` is a hotspot (see README).
