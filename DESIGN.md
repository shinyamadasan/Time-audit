# ChronaSense design system

The look the app already has, written down so that the next screen reuses it. Code is the source of truth:
tokens are in `style.css` (`:root`), the shared parts of Week, Trends, Life, Learning and Career in `tabs.css` (TASK-109).
Brain Dump (`brain-dump.css`, TASK-108) set this look; My Day keeps its own files.

## Who it is for

One person who logs their day, often on a phone, often tired. Each screen answers one question first
and offers one obvious next step. Plain words, no jargon, no scores that judge the person.

## Colour

Dark only. Use the token, never a hex value.

| Role | Token | Contrast on `--bg` / `--bg2` / `--bg3` / `--bg4` |
|---|---|---|
| Page, card, field, button surface | `--bg`, `--bg2`, `--bg3`, `--bg4` | |
| Hairline, field outline | `--border2`, `--border3` | decoration only |
| Text | `--text` | 16.5 / 15.3 / 14.1 / 12.8 |
| Quiet text (labels, dates, notes) | `--tb-quiet` (`tabs.css`: 66% of `--text` over `--bg`) | 7.5 / 6.9 / 6.4 / 5.8 |
| Main action, link, "now", deep work | `--deep` | 9.9 / 9.2 / 8.5 / 7.7 (dark text on it: 9.9) |
| Good, learning | `--learning` | 10.1 / 9.4 / 8.6 / 7.8 |
| Needs attention | `--admin` | 12.3 / 11.5 / 10.5 / 9.6 |
| Waste, delete, error | `--distraction` | 7.0 / 6.5 / 6.0 / 5.4 |
| Older grey | `--muted`, `--muted2` | 4.4 or less: **not for text** in new work |

The nine time categories have one colour each (`--deep`, `--shallow`, `--nine5`, `--errands`, `--learning`, `--exercise`,
`--social`, `--break`, `--distraction`; some share a colour). A colour never carries meaning alone: the name or the number stands beside it.

## Type

- `--head` (Syne) for the page title and headings. `--ui` (system) for everything else. `--mono` is not used in new work.
- Sizes in `rem`, so the reader's text size counts. Nothing under .75rem (12 px).
- Title 1.625rem, main heading in a card 1.25rem, section heading 1rem, body .9375rem, notes and labels .8125rem.
- Numbers in columns use `font-variant-numeric: tabular-nums`. Sentence case everywhere, no capitals as decoration.

## Space, size, shape

- Steps of 4 px. Between sections 28 px, heading to card 10 px, inside a card 14 px, between buttons 8 px.
- Cards `--r` (14 px), buttons and fields 10 px. No shadows inside a page; a card is a surface plus a hairline.
- Every control is at least 44 x 44 px. One column on a phone; two from 700 px (`.tb-pair`).
- Leave room for the bottom bar: `scroll-margin` on controls is already set in `.tb-view`.
- Motion only as feedback, about .15 s, and off with `prefers-reduced-motion`.

## Parts (`tabs.css`) - reuse before making a new one

| Part | Class | Use |
|---|---|---|
| View | `.tb-view` | On the view element. Every rule is scoped to it |
| Title and one line under it | `.page-title` (h2), `.tb-sub` | What the page answers |
| Button | `.btn` or `.tb-btn` | Secondary. `.primary`: one per screen. `.ghost`: quiet. `.danger`: deletes. `.tb-icon`: icon only, needs `aria-label` |
| Section | `.tb-section`, `.tb-heading`, `.tb-h` (h3) | Heading outside the card, its action on the right as `.ghost` |
| Card, rows | `.tb-card`, `.tb-pad`, `.tb-rows`, `.tb-row`, `.tb-val` | A list is one card with hairlines, not a card per item |
| Key numbers | `.tb-nums`, `.tb-num-val`, `.tb-num-label` | Two to five numbers, the important one first |
| Bar | `.tb-bar` | Always beside its number |
| Fold | `.tb-fold` (`details`) | Detail that most visits do not need. `data-tb-fold` keeps it open over a redraw |
| Empty state | `.tb-empty`, `.tb-empty-title` | One friendly line and the button that fills it |
| Field | `.tb-field`, `.tb-form` | Label above the field and tied to it, never a placeholder alone |
| Icon | `tabIcon()` | Line icons, 1.75 stroke, `currentColor` |

## Rules

1. One main button per screen. When nothing is there yet, it is the button that fills the page.
2. Zero is a number, unknown is not: show `0h` when nothing was done, and "—" or a sentence when it is not known.
3. Say what happens in the owner's words ("Not connected yet"), not in the system's ("Life Ledger coverage unavailable").
4. Saved text is escaped (`tabEsc`) and wraps (`overflow-wrap: anywhere`); a long name never pushes the page sideways.
5. A redraw keeps the keyboard where it was (`redrawKeepingFocus`) and never replaces a field someone is typing in.
6. Dates: `formatDateRange` for a range, `formatDateKey` for one day. Both take calendar dates, so no timezone can move a day.
7. Check at 320, 360, 390, 768 and 1280 px and at 200% text, with a full, an empty and a one-entry account, and with long names.
