# DESIGN.md: Gemba PMS UI rules

Read this before you build or restyle any screen in `apps/web`. It sets out the rules that keep the app consistent. The full reference is in [`docs/frontend/`](docs/frontend/):

- [conventions.md](docs/frontend/conventions.md): tokens, type and spacing scale, status mapping, icons, templates
- [phase-2-patterns.md](docs/frontend/phase-2-patterns.md): how to use each pattern
- [kit-changelog.md](docs/frontend/kit-changelog.md): what changed in the kit, newest first
- [roadmap.md](docs/frontend/roadmap.md): enforcement workflow and baseline updates

If this file and `conventions.md` disagree, `conventions.md` is correct. Fix this file.

---

## 1. Use the kit before you write markup

Each layer may import from the layers below it, and never from a layer above.

| Layer | Where | Use it for |
| --- | --- | --- |
| Tokens | `app/globals.css`, `lib/status.ts` | Colour, type, spacing, radius, status tones |
| Primitives | `components/ui/` | Button, Input, Select, Tabs, Dialog, Sheet, Badge, Table… |
| Patterns | `components/patterns/` | PageHeader, DataTable, FilterBar, FormField, StatCard, StatusBadge, EmptyState, ConfirmDialog… |
| Templates | `components/templates/` | List, Detail, Form and Dashboard page layouts |
| Module UI | `app/<module>/`, `components/<module>/` | Data, permissions, workflow, domain content |

Rules:

- When you start a new page, begin from a template. When you build a block, begin from a pattern.
- Do not import another module's components. If two modules need the same piece, ask for a kit component (§9).
- Do not use a native `<button>`, `<input>`, `<select>` or `<textarea>` in module code. Use the kit primitive.

## 2. Colour: tokens only

Never write a colour value. That rules out hex, `rgb()`, `oklch()`, `bg-[#…]` and palette classes like `bg-blue-500`.

| Meaning | Use |
| --- | --- |
| Page / card / popover | `bg-background`, `bg-card`, `bg-popover` |
| Body / supporting text | `text-foreground`, `text-muted-foreground` |
| Primary action | `Button variant="default"` (`bg-primary text-primary-foreground`) |
| Borders, focus | `border-border`, `border-input`, `ring-ring` |
| Status | `bg-{success,warning,info,danger,neutral}-subtle` + `text-{tone}` |
| Solid warning mark (dot, bar) | `bg-warning-mark`. **`--warning` is for text** and is too dark for a fill. |
| Charts | `chart-1` … `chart-5` |

Map statuses through `lib/status.ts` or `StatusBadge`. Do not pick a tone per page. Colour must never be the only signal, so always show a text label with it.

## 3. Buttons

Choose the variant whose look you want. Do not paint over a different one.

| Look | Variant |
| --- | --- |
| Filled main action | `default` |
| Bordered, card-coloured | `outline` |
| Soft or tinted fill | `secondary` |
| No fill until hover | `ghost` |
| Subtle danger | `destructive` |
| Filled danger | `destructive-solid` |
| Inline text link | `link` with `className="h-auto p-0"` |

- A `ghost` button must not set its own `bg-*`. The `ui-drift/ghost-override` rule flags it. A selected-state toggle inside `${…}` is allowed.
- Hover must visibly change something. Use `/90` on solid fills and `/70` on subtle ones, never the same colour as the base.
- Give icon-only buttons an `aria-label`.

## 4. Form fields and focus

**One field shows one border and one thin focus ring.** A thick glow, a doubled border or a ring around part of a field all count as bugs.

- Plain fields: use `Input`, `Textarea` and `Select` as they come.
- Hand-styled fields (for example auth screens) use
  `focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring/30`.
  In an error state, swap `ring` for `danger`.
- **Input groups** are a field with a prefix or suffix, such as a country code, an icon or a unit. Follow these rules:
  - The **wrapper** owns the border, radius, height and focus ring: `flex h-11 rounded-lg border … focus-within:ring-1 focus-within:ring-ring/30`.
  - The **inner `Input`** turns its own chrome off: `border-0 bg-transparent shadow-none focus-visible:ring-0 aria-invalid:ring-0`.
  - A prefix button uses `variant="secondary"` with `rounded-none border-r` and turns its own ring off, so the wrapper's ring is the only one.
  - See `components/auth/IdentifierStep.tsx` for a working example.
- Labels go above the field. Put help and error text under it in `text-caption`, with errors in `text-danger`.
- Use `FormField`, `FormSection` and `FormActions` for forms. Do not lay out label and error markup by hand.

## 5. Choosing between options

| Situation | Use |
| --- | --- |
| Switch between views or modes (2–5 options) | `Tabs` / `TabsList` / `TabsTrigger` (`variant="line"` inside pages) |
| Pick a value in a form | `RadioGroup`, `Select` |
| On/off setting | `Switch`, `Checkbox` |

Do not build segmented controls out of buttons with `aria-pressed`. Use Tabs, which handle keyboard support and selected styling for you.

## 6. Overlays and page chrome

- Use `Dialog`, `Sheet` or `AlertDialog`/`ConfirmDialog`. Never write a `fixed inset-0` overlay by hand, because the `inline-modal` drift rule flags it.
- Every page starts with `PageHeader`: title, optional description, breadcrumbs and actions.
- Show empty, loading and error states with `EmptyState`, `LoadingState` and `ErrorState`, not custom spinners or text.

## 7. Layout, type and shape

- Spacing: use `p-page`, `gap-section`/`space-y-section` (24px), `p-card` (16px), `p-card-compact` (12px) and `gap-control` (8px). Avoid one-off values.
- Type: use `text-page-title`, `text-section-title`, `text-body` and `text-caption`. Do not pick a new size per page.
- Radius: use the theme radius (`rounded-lg` for controls and cards, `rounded-xl`/`2xl` only for top-level surfaces like the auth card). Do not use arbitrary `rounded-[…]` values except to match an inner corner to its wrapper.
- Layouts must work at **360px wide**. Labels must not wrap or overflow inside controls. If a label does not fit, shorten the copy (§8). Do not shrink the text or add `whitespace-normal`.
- Use lucide icons at `size-3.5` or `size-4` in controls. Mark decorative icons with `aria-hidden="true"`.

## 8. Copy

- Write words in full: **"Employee code"**, not "Emp code". Avoid internal abbreviations (Emp, Dept, Mgr, Qty) unless users say them.
- Use sentence case for labels, buttons and headings: "Save changes", not "Save Changes".
- Buttons say what they do: "Create audit", not "Submit" or "OK".
- Error messages say what to do next: "Enter a complete phone number (at least 9 digits)."
- Placeholders give an example ("e.g. jane@company.com"). Never use a placeholder in place of a label.

## 9. Changing the kit

- If the kit does not cover what you need, do not work around it in module code. Ask Rodgers, the kit owner, or bring it to the monthly kit review. Bring the screen, the gap you hit and what you used instead.
- Every kit change, whether to `components/ui`, `patterns`, `templates`, `globals.css` or the drift rules, gets an entry in [kit-changelog.md](docs/frontend/kit-changelog.md).

## 10. Checks before you push

Run these from `apps/web`:

```bash
node scripts/ui-drift-report.mjs --check   # native-control, palette-class, literal-colour,
                                           # inline-modal, cross-module-import, ghost-override
npx tsc --noEmit -p .
pnpm test:ui-kit                           # Jest: primitives, patterns, templates
pnpm test:ui-drift                         # drift rule tests
```

The **Frontend UI** GitHub workflow runs the same checks on every PR. Never raise the drift baseline to get a PR through. Fix the code, or agree an exception in review.

## Review checklist

- [ ] Built from kit templates, patterns and primitives. No native controls.
- [ ] No colour literals or palette classes.
- [ ] Button variants match their look. No ghost with its own `bg-*`. Hover is visible.
- [ ] Each field has one border and one thin focus ring. Input groups follow §4.
- [ ] Works at 360px. No wrapped or clipped control labels.
- [ ] Copy is in full words and sentence case, and errors say what to do.
- [ ] `PageHeader` is present, and empty, loading and error states are handled.
- [ ] Drift check, tsc and kit tests pass. Kit-changelog entry added if the kit changed.
