# RUBIKON role icons

The site currently has no role icons. The approved drawings and their styles live in
[design-assets/role-icons](../design-assets/role-icons/) for reference. Each symbol belongs
to one role across all pages. A new role needs its own approved symbol.

| Role (`role`) | Symbol | Meaning | Original placement on `/yak-pratsyuiemo` |
|---|---|---|---|
| `rubikon` | I-beam in section | RUBIKON, what it does | Stage details: «RUBIKON» |
| `client` | Arrow entering a bracket | The client, inputs | Stage details: «Замовник» |
| `partner` | Two plates bolted together | Partners, interfaces between packages | Stage details: «Учасники» |
| `result` | Level mark | The result a step reaches | Each stage: «Результат» |
| `documents` | Sheet with a title block | Documents | Stage details: «Документи» |
| `scope` | Dimension line with ticks | Responsibility, the limits of a scope | «Відповідальність» section eyebrow |
| `schedule` | Schedule bars on axes | Budget and time | «Бюджет і строки» section eyebrow |
| `why` | Plumb bob | Why it matters | Stage details: «Чому це важливо» |

## Rules

- An icon always sits beside its text label and never replaces it. It is `aria-hidden` and
  `focusable="false"`; the label carries the meaning.
- A thin line drawing: 24 px grid, stroke 1.5 (about 1 px at 16 px), square caps, sharp corners,
  no fill.
- No colour of its own: `currentColor`, set to a quieter tone than the label beside it. Not the
  accent.
- 16 px beside a label. Not on every list item or factor, not in stage titles (the number is a
  stage's identity), the FAQ, the page contents or the hero.
- No new decorative use without a decision.

## Not yet

The competency and product pages, and the content icons that still come from `lucide-react`
(`/pro-nas`, `DirectionCards`, `ProcessCards`), move to these symbols later, and only where the
role is the same. `lucide-react` stays for interface marks such as phone, mail and chevrons.
