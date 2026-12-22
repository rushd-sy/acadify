# Acadify Ticket Template

Use English. Repeat the following structure for each ticket. Replace placeholders with approved requirements; do not include placeholder text in final tickets.

**Name:** [Action-oriented ticket name]

**User Story**

As a [actor], I want [capability], so that [benefit].

**Blocked by**

[Exact blocking ticket name(s), or None]

**ACs**

- [Observable outcome 1]
- [Observable outcome 2]
- [Observable outcome 3]
- [Observable outcome 4]
- [Optional observable outcome 5]

**Sub-tasks**

- [Concrete implementation step]
- [Concrete implementation step]

## Quality rules

- Four or five ACs maximum; avoid padding or combining unrelated requirements.
- Cover relevant happy path, failure cases, permissions and compatibility without inventing scope. For UI include en/ar and RTL where applicable; for async writes specify observable failure/retry behavior; for data changes include integrity and lifecycle constraints when relevant.
- Keep implementation details in Sub-tasks unless a technical constraint is explicitly required.
- Include relevant test sub-tasks according to the testing policy in `AGENTS.md`.- Use exact ticket names for dependencies and list tickets in dependency order. Do not treat an open PR as a completed dependency. Keep tickets suitable for focused PRs and separate unrelated seed/shared UI changes.
