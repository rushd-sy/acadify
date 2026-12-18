# UI-03: Some sidebar items share the same icon

| Field       | Value                   |
| ----------- | ----------------------- |
| Area        | Navigation              |
| Size        | **XS**                  |
| Priority    | **P2** · rank #25 of 33 |
| Depends on  | none                    |
| Ships alone | Yes                     |

## Brief

In the left menu, **Students** and **Teachers** have the same "people" icon, and **Curriculums** and **Grades** have the same "open book" icon. When the sidebar is scanned or collapsed, those pairs can't be told apart.

## Technical details

`src/dashboard/src/layout/LeftNavbar.tsx:17-26`:

```ts
{ name: 'navigation.students',    icon: Users },
{ name: 'navigation.teachers',    icon: Users },
{ name: 'navigation.curriculums', icon: BookOpen },
{ name: 'navigation.grades',      icon: BookOpen },
```

## Proposed solution

Pick distinct `lucide-react` icons, which is already a dependency:

- Students → `GraduationCap` or `Users`
- Teachers → `UserRound`, `Presentation` or `BriefcaseBusiness`
- Curriculums → `BookOpen`
- Grades → `ListOrdered`, `BarChart3` or `Layers`. `Layers3` is already used by Sections, so avoid it.

Final choice belongs to design.

## Acceptance criteria

All 8 nav items have unique icons.

## Estimated complexity

**XS**: four lines.

## Dependencies

None.
