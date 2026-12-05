# YumeRise Next — Phase 3 Design System Specification

> **Status:** Implemented Phase 3 Design System (Audited & Verified)  
> **Scope:** Desktop-first Electron (`win-unpacked` / NSIS) and companion local-first web build (`Vanilla JS + CSS Custom Properties`).  
> **Design Philosophy:** Frosted translucent glass surfaces, soft bubble geometry (`16–28px` radii), intentional 3-color palettes with fixed diagonal workspace framing, crisp non-white typography on dark/colored palettes, and WCAG AA accessible contrast across Light and Dark themes.

---

## 1. Visual Principles

1. **Three-Layer Token Discipline:** All surfaces, dividers, typography tiers, diagonal workspace backgrounds, glass glows, and component radii resolve through CSS custom properties defined in `src/styles/tokens.css` and dynamically hydrated by `src/core/theme.js`.
2. **Coordinated 3-Color Palette Architecture:** Users can choose Classic Neutral (default slate foundation) or three curated 3-color palettes (**Dusty Purple**, **Forest & Cream**, **Navy & Sand**) with zero competing secondary accents.
3. **Top-Right-to-Bottom-Left Diagonal Framing (Dusty Purple & Forest & Cream):** Fixed `.main::before` workspace backdrop (`linear-gradient(to bottom right, ...)`) keeps the diagonal pinned to the main workspace without scroll jitter or sidebar-toggle visual artifacts, paired with soft glowing panel boundaries (`--glass-glow-border`, `--glass-glow-shadow`).
4. **WCAG AA Contrast Across Both Diagonal Halves:** Every glass panel, bubble chip, banner, filter chip, sidebar nav item, and button maintains `>= 4.5:1` contrast for normal text (`>= 3.0:1` for large `24px+` bold display headings) over **both** sides of the diagonal split in Light and Dark modes.
5. **Accessible Motion:** Micro-interactions (`120ms–220ms`, `cubic-bezier(0.22, 1, 0.36, 1)`) collapse cleanly under `prefers-reduced-motion: reduce`.

---

## 2. Three-Layer Token Architecture

Tokens live in `src/styles/tokens.css` as three explicit layers:

```
Layer 1: Primitive Tokens     (--raw-neutral-*, --space-*, --radius-*, --btn-radius-*)
             │
             ▼
Layer 2: Semantic Tokens      (--bg, --workspace-bg, --surface, --text, --heading-color,
                               --bg-heading, --bg-heading-sm, --sidebar-*, --banner-*,
                               --filter-active-*, --glass-glow-*, --accent, --status-*)
             │
             ▼
Layer 3: Component Tokens     (--btn-*, --focus-*, --bubble-*, --settings-dot-*)
```

### 2.1 Geometry & Rounded Radii (`src/styles/tokens.css`)

| Role | Token | Value | Usage |
|---|---|---|---|
| Main glass panels | `--radius-panel` | `28px` | `.card`, `.focus-workspace`, `.pg-sec`, `.page > .state-block` |
| Dialogs & sheets | `--radius-dialog` | `28px` | `.dialog` modals & confirmation dialogs |
| Compact cards | `--radius-card-sm` | `24px` | `.stat-card`, `.pg-metric`, `.palette-card`, `.theme-card`, `.btn-custom-row`, `.plan-daybar` |
| Inputs & selectors | `--radius-input` | `16px` | `.input`, `.select`, `.textarea`, `.segmented`, `.cp-model-box`, `.pg-stepper`, `.pg-range`, `.banner`, `.settings-accent-dot` |
| Primary CTA button | `--btn-radius-primary` | `18px` | `.btn-primary`, `.btn-danger-solid` |
| Secondary / Ghost button | `--btn-radius-secondary` | `16px` | `.btn-secondary`, `.btn-soft`, `.btn-ghost`, `.btn-danger`, `.nav-item` |
| Compact small button | `--btn-radius-sm` | `14px` | `.btn-sm` |
| Icon button | `--btn-radius-icon` | `16px` | `.utility-btn`, `.icon-btn` |
| Pills & switches | `--radius-full` | `9999px` | `.chip`, `.filter-chip`, `.preset`, `.pg-chip`, `.switch`, `.cp-hue-track` |

---

## 3. Built-in Color Palettes & Accent System

### 3.1 Built-in Complete Palettes (`src/core/theme.js`)

| Palette ID | Label | Core Colors | Diagonal Split (`--workspace-bg`) | Glass Boundary Glow | Prominent Headings & Buttons |
|---|---|---|---|---|---|
| `default` | Classic Neutral | `#F6F7F9` · `#5B47E6` · `#0C0E12` | Solid `--bg` | Hairline `--border` | Slate `--text` headings; Indigo `#5B47E6` / `#8B7EFF` CTA |
| `dusty-purple` | Dusty Purple | Charcoal `#2B2B2E` · Dusty Purple `#6B5B7B` · Gold `#F2C14E` | Dark: `#2B2B2E` top-left / `#6B5B7B` bottom-right<br>Light: `#efeaf4` / `#d6cce2` | Subtle Antique Gold `#F2C14E` (`--glass-glow-*`) | Antique Gold `#F2C14E` (Dark) / `#6a4802` (Light); non-white `#eadab0` / `#2B2B2E` body |
| `forest-cream` | Forest & Cream | Forest `#2F4A3A` · Cream `#F3E8D0` · Coral `#C46858` | Light: Cream `#F3E8D0` top-left / `#2F4A3A` bottom-right<br>Dark: `#2F4A3A` / `#F3E8D0` | Subtle Coral `#C46858` (`--glass-glow-*`) | Coral `#C46858` / `#9e4334` / `#f6aba0` on Forest `#2F4A3A` glass; non-white `#F3E8D0` / `#2F4A3A` body |
| `navy-sand` | Navy & Sand | Navy `#1B2B4A` · Sand `#E8DCC5` · Tangerine `#D97736` | Solid `#E8DCC5` (Light) / `#1B2B4A` (Dark) | Hairline `--border` | Navy / Sand text; Tangerine `#D97736` CTA |

Every palette defines recessed `--sidebar-bg` + `--sidebar-border` + `--sidebar-shadow` darker than `--bg` in both Light and Dark modes, plus explicit `--filter-active-*`, `--banner-*`, and `--settings-dot-*` tokens so active filter chips (`>= 5.0:1`), warning banners (`>= 8.4:1`), and settings swatch dots stay distinct and accessible on all backgrounds.

### 3.2 Interactive Accent Color Picker & Button Customizer

- **Interactive Color Picker (`src/ui/colorPicker.js`):** 2D HSV Saturation/Brightness canvas, rainbow Hue slider, synchronized **HEX**, **RGB**, **CMYK**, **HSV**, and **HSL** inputs, Copy HEX, curated swatches (`Studio Indigo`, `Calm Teal`, `Crisp Blue`, `Dusk Rose`, `Warm Ochre`, `Neutral Slate`), live YumeRise mini preview, and WCAG AA contrast clamping via `deriveAccentTokens()`. Clicking **Reset** previews the active palette's true default (`'palette'` for built-in palettes, `'indigo'` for Classic Neutral) so Reset preview and Apply match consistently.
- **Individual Button Customizer (`src/ui/buttonCustomizer.js`):** Independent background and text overrides (`Auto contrast` or `Custom text`) with live WCAG contrast ratio badge and one-click accessible fix across `6` semantic targets (`save`, `add-task`, `start-focus`, `add-block`, `plan-day`, `quick-focus`), preserved across palette changes.

---

## 4. Typography System (`Segoe UI Variable` / Offline Stack)

```css
--font-display: 'Segoe UI Variable Display', 'Segoe UI Variable', system-ui, -apple-system, 'Segoe UI', sans-serif;
--font-body: 'Segoe UI Variable Text', 'Segoe UI Variable', system-ui, -apple-system, 'Segoe UI', sans-serif;
--font-mono: ui-monospace, 'Cascadia Mono', 'SFMono-Regular', Menlo, Consolas, monospace;
```

Metric KPIs, focus countdown timers, clock times, durations, and numeric tables enforce `font-variant-numeric: tabular-nums;` and integer font weights (`400`, `500`, `600`, `700`).

---

## 5. Layout, Collapsible Sidebar & Expanded Settings Workspace

### 5.1 Soft Minimal Collapsible Left Sidebar (`src/main.js`, `src/styles/shell.css`)

- **Expanded (`248px`) / Collapsed (`68px`)**: Toggled via `.sidebar-toggle` (34×34px glassmorphic topbar button near sidebar top-left edge) or `Ctrl+B`, persisted in `localStorage['yrn.sidebarCollapsed']`, with `220ms` smooth transition and `.main::before` tracking `--current-sidebar`.
- **Navigation Sections**: Brand button -> **Workspace** (`Home`, `Tasks`, `Daily Plan`, `Focus`) -> **Insights** (`Progress`) -> bottom-pinned **Settings**, with `Ctrl+1..6` shortcuts (suppressed inside text controls and `inert` dialogs).
- **Collapsed Tooltips**: Floating frosted `data-tooltip` pills rendered cleanly via `@media (min-height: 520px)` `overflow: visible` without clipping.
- **Narrow Split-Pane Mode (`<768px`)**: Automatically compacts to the `68px` rail cleanly down to `360px` minimum window width without bottom navigation.

### 5.2 Content Tiers & Settings Desktop Workspace (`src/views/settings.js`, `src/styles/views.css`)

- `--content-narrow`: `940px`
- `--content-standard`: `1240px` (Home, Tasks, Daily Plan, Focus)
- `--content-wide`: `1440px` (Progress analytics, **Settings desktop workspace**)
- **Settings Layout**: Uses `.page.page-wide` with `.settings-appearance-grid` (Row 1 side-by-side `1. Theme Mode` + `2. Complete Color Palettes`, full-width `3. Custom Accent Color`, responsive 2-col/3-col `4. Individual Button Colors`, full-width `5. Reset Appearance`) and `.settings-footer-grid` side-by-side `Your data` and `About` cards.

---

## 6. Electron Shell, Security & Assets

- `desktop/main.cjs`: Enforces `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, `webSecurity: true`, initial `backgroundColor: '#f6f7f9'` paired with `show: false` -> `ready-to-show`, `com.yumerise.next` AppUserModelId, and packaged `desktop/build/icon.ico` + `extraResources/icon.ico`.
- `desktop/security.cjs` & `desktop/preload.cjs`: Enforces trusted origin/frame IPC checks (`desktop:get-path`, `desktop:show-save-dialog`, `desktop:show-open-dialog`, `desktop:write-file`, `desktop:notify`) and single-use save-dialog canonical path approval.

---

## 7. CSS Architecture Map

| File | Responsibility |
|---|---|
| `src/styles/tokens.css` | Layer 1 primitives, Layer 2 semantic Light/Dark defaults, radii, spacing, banner/filter/glow tokens |
| `src/styles/base.css` | Reset, typography defaults, skip-link, `[hidden]` override, boot splash, toast region, `prefers-reduced-motion` |
| `src/styles/shell.css` | Collapsible left sidebar, collapsed hover tooltips, slim `44px` topbar, fixed `.main::before` diagonal canvas |
| `src/styles/components.css` | Glass `.card` panels, buttons + `[data-btn-id]` hooks, inputs, switches, dialogs, `.banner`, frosted standalone `.state-block` |
| `src/styles/views.css` | Page headers, `.filter-chip`, Focus ring workspace, Plan timeline, expanded Settings grid, Color Picker, Button Customizer |
| `src/styles/progress.css` | Analytics responsive grid, metric strip, date range pill, stepper, SVG chart containers |
