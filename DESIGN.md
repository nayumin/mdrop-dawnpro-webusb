# DawnPro Web Design System

DawnPro Web uses the `lunar-grey-bronze` hardware palette and self-hosted `Manrope` + `JetBrains Mono` typography to match an anodized portable DAC/AMP controller without decorative clutter.

## Tokens (`src/index.css` `@theme`)

| Role | Token | Value | Notes |
|---|---|---|---|
| Page ground | `--color-ground` | `#111111` | Primary dark canvas |
| Card surface | `--color-surface` | `#1c1c1c` | Elevated panel surface with `1px` `--color-line` border |
| Recessed control | `--color-surface-subtle` | `#161616` | Inputs, secondary buttons, toggle tracks |
| Primary ink | `--color-ink` | `#f2f2f2` | Primary headings & values (>16:1 on ground) |
| Secondary ink | `--color-ink-secondary` | `#d6d6d6` | Body text & modal paragraphs (>12:1) |
| Muted text | `--color-muted` | `#949494` | Supporting copy, placeholders, metadata (>5.7:1) |
| Primary accent | `--color-action` | `#a08672` | Bronze active state, slider thumb, volume arc, focus ring |
| Accent ink | `--color-action-ink` | `#111111` | Ink on filled `--color-action` buttons (>5.5:1) |
| Soft bronze text | `--color-action-soft` | `#e5d6c8` | Code & spec highlights inside dark surfaces |
| Status connected | `--color-ok` / `--color-ok-ink` | `#76b39d` / `#9bd0bc` | Connected status dot & confirmation banners |
| Status warning | `--color-warn` / `--color-warn-ink` | `#d4a359` / `#f2e2c4` | Connecting indicator & disclaimer/driver notices |
| Status error | `--color-danger` / `--color-danger-ink` | `#d47a7a` / `#f2c8c8` | Unsupported/destructive actions |
| Hairline borders | `--color-line` / `--color-line-strong` | `rgba(242,242,242,0.1)` / `0.18` | Section borders & dividers (no heavy drop shadows) |

## Typography

- **Sans (`--font-sans`):** `Manrope` (self-hosted `.woff2`, `400–700`), sentence case everywhere, `>= 13px` minimum text size.
- **Mono (`--font-mono`):** `JetBrains Mono` (self-hosted `.woff2`, `400–500`), `tabular-nums` for volume levels and USB/CLI identifiers.

## Surfaces, Hierarchy & Accessibility

- **Flat structure:** One `.dp-card` surface per section; internal lists and modal sections use `1px` `--color-line` dividers rather than nested rounded cards.
- **Buttons:** Unified `.dp-btn` (`min-height: 44px`, `8px` radius) with subtle hover lift (`-1px`) and active press (`+1px`, `scale(0.985)`) on fine pointers.
- **Focus & Reduced Motion:** Global `2px` `--color-action` `:focus-visible` outline (`2px` offset) across buttons, links, checkboxes, sliders, and text inputs; modals use `useDialogFocus` for initial focus, `Tab` trapping, `Escape` closing, and trigger focus restoration; animations honor `prefers-reduced-motion`.
