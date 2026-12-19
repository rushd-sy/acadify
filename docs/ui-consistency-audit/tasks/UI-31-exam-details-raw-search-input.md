# UI-31: The section filter on Exam details is a hand-styled input

| Field       | Value                   |
| ----------- | ----------------------- |
| Area        | Forms / Inputs          |
| Size        | **XS**                  |
| Priority    | **P2** · rank #27 of 33 |
| Depends on  | none                    |
| Ships alone | Yes                     |

## Brief

The "Filter sections…" box on an exam page is a plain HTML input with its own grey styling. It looks and focuses differently from every other text field: different border, different focus ring.

## Technical details

- `src/dashboard/src/pages/exams/exam-details-page.tsx:301-306`: `<input className="w-full rounded-md border border-gray-200 bg-white py-1.5 ps-9 pe-8 text-sm text-gray-900 placeholder:text-gray-400 focus:border-gray-400 focus:outline-none" …>`.
- Everywhere else uses `components/ui/input.tsx`.

## Proposed solution

Replace it with `<Input className="ps-9" …/>` and keep the search icon and clear button positioned with `start-`/`end-`. Alternatively, once UI-16 lands, use the `DataTable` `search` prop if the sections list is a `DataTable`. It isn't today (cards), so use `Input`.

## Acceptance criteria

- The filter input has the same height, border, radius and focus ring as other inputs. No `gray-` classes.

## Estimated complexity

**XS**

## Dependencies

None.
