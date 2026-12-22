# UI-13: Exams show "Curriculum ID 3" and "Curriculum #3" instead of the curriculum name

| Field       | Value                          |
| ----------- | ------------------------------ |
| Area        | Lists / Details / Data display |
| Size        | **S**                          |
| Priority    | **P0** · rank #3 of 33         |
| Depends on  | none                           |
| Ships alone | Yes                            |
| assignee            | Mohammad                               |

## Brief

The Exams table has a **"Curriculum ID"** column full of numbers. Exam details shows **"Curriculum #3"**. Users should see "Computer Science". Teacher Feedback already shows curriculum names, so it's inconsistent within the app.

## Technical details

- `src/dashboard/src/pages/exams/exams-page.tsx:130`: column header `Curriculum ID`, cell `exam.curriculumId`.
- `src/dashboard/src/pages/exams/exam-details-page.tsx`: uses translation `exams.curriculumId` = `"Curriculum #{{id}}"` (`i18n/locales/en/translation.json:89`, also `sectionId: "Section #{{id}}"` at :87).
- `ExamDto` (`src/dtos/src/exam/exam.dto.ts:6`) only has `curriculumId?: number`.
- The Teacher Feedback list does show the curriculum name, so the backend pattern exists in `teacher-feedback`.

## Proposed solution

Same approach as UI-12:

- **A (recommended):** include `curriculum: { select: { id, name } }` in the exam queries and expose `curriculum?: { id; name }` on `ExamDto`.
- **B:** a frontend lookup through `curriculumService`.

Then:

- List: rename the column to **"Curriculum"** and render the name.
- Details: render the name and delete the `curriculumId` / `sectionId` "#{{id}}" keys if they become unused. Check `exam-section-card.tsx`, which may use `sectionId`.

## Acceptance criteria

- No "Curriculum ID" header and no "Curriculum #N" text anywhere. Names show in EN and AR.

## Estimated complexity

**S**

## Dependencies

None.
