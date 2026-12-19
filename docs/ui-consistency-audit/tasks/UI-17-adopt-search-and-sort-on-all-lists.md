# UI-17: Search and sort are inconsistent across list pages

| Field       | Value                               |
| ----------- | ----------------------------------- |
| Area        | Lists                               |
| Size        | **M** (or 6 × XS if split per page) |
| Priority    | **P1** · rank #16 of 33             |
| Depends on  | **UI-16**                           |
| Ships alone | Yes, per page                       |

## Brief

You can sort Exams by clicking a column header, but no other list sorts. You can search Teacher Feedback, but not Students or Teachers, which are the lists most likely to grow. Users have to learn each page separately.

## Technical details

- Sorting: only `pages/exams/exams-page.tsx:114-142` sets `sortable: true` on columns. `DataTable` already supports it.
- Search: only Teacher Feedback (moving to the shared version in UI-16).
- No list paginates. With the seed data that's fine. The pagination component exists (`components/ui/data-table/data-table-pagination.tsx`) but isn't used.

## Proposed solution

For each list page, set `sortable: true` on the text, date and number columns, and pass the `search` prop from UI-16:
| Page | Searchable text | Sortable columns |
|---|---|---|
| Students | name, email | Name, Email |
| Teachers | name, email, degree | Name, Email, Degree |
| Curriculums | name, description | Name |
| Sections | name, academic year | Name, Academic Year, Grade |
| Grades | name | Name |
| Exams | title | (already) |

**Parallelisable:** one PR per page, each XS, once UI-16 has merged.

## Acceptance criteria

- Every list page has a search box in the same position, and the columns listed above sort.

## Estimated complexity

**M** total, or **XS** each when split.

## Dependencies

- **Hard: UI-16.**
- Soft: UI-12 (Sections grade name) makes sorting the Grade column meaningful.
