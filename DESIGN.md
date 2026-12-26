# lostlink. — Design System Specification (DESIGN.md · v3.0)

Authoritative design system for **lostlink.** (`https://lostlink.cv`), launching first for **IILM University, Greater Noida, India** with multi-tenant expansion retained behind explicit feature flags.

---

## 1. Brand Identity & Voice

- **Wordmark:** `lostlink.` (lowercase Manrope ExtraBold with geometric linked-loop return emblem).
- **Primary Message:** **Lost doesn't mean gone.**
- **Supporting Copy:** **Your campus has your back.**
- **Campaign Copy (use selectively, never stacked together):**
  - *Find what matters.*
  - *Lost something? Let's get it back.*
  - *Found something? Make someone's day.*
- **Voice & Restraint:** Warm, plainspoken, student-first consumer product tone. Never display internal matching weights or database migration jargon on student-facing surfaces. Never fabricate metrics, testimonials, or official university endorsement claims.

---

## 2. Color System & Verified Contrast Tokens (`src/styles/tokens.css`)

| Semantic Token | Light Mode | Dark Mode | Role & Contrast Floor |
| --- | --- | --- | --- |
| `--ll-bg` (Background) | `#F5F3EB` (Warm Cream) | `#111713` (Deep Forest Night) | Page canvas |
| `--ll-surface` (Surface) | `#FFFFFF` | `#1A231E` | Cards, inputs, modals, tables |
| `--ll-surface-elevated` | `#FFFFFF` | `#202B25` | Popovers, toasts, drawers, command menu |
| `--ll-surface-subtle` (Secondary) | `#E8EDE5` (Soft Sage) | `#212D26` | Secondary panels, tab rails, chips, skeletons |
| `--ll-ink` (Foreground) | `#171C19` | `#EEF3EC` | Primary headings & body (`>= 13:1` on canvas/surface) |
| `--ll-ink-muted` (Muted) | `#4B5D53` | `#AEC0B5` | Secondary copy & hints (`>= 6.1:1` WCAG AA) |
| `--ll-ink-subtle` (Caption) | `#53655A` | `#93A79A` | Captions & placeholders (`>= 5.1:1` WCAG AA) |
| `--ll-primary` (Primary) | `#163D30` (Forest Green) | `#DAF69A` (Lime Accent) | Primary CTAs, active indicators |
| `--ll-primary-hover` | `#102F25` | `#C8EC79` | Primary hover/pressed state |
| `--ll-primary-fg` | `#FFFFFF` | `#102F25` | Text on primary (`>= 11.8:1` light / `>= 12.6:1` dark) |
| `--ll-accent` (Lime Accent) | `#DAF69A` | `#DAF69A` | Targeted highlight dot, accent CTA, dark primary — never a dominant full-page fill |
| `--ll-accent-fg` | `#102F25` | `#102F25` | Text on lime (`12.6:1`) |
| `--ll-border` / `--ll-border-strong` | `#D7DFD4` / `#BCC8B8` | `#2A3830` / `#3A4E43` | Crisp 1px structural boundaries |
| `--ll-info` / `--ll-info-bg` | `#163D30` / `#EEF4F1` | `#DAF69A` / `#17251E` | Active campus states & guidance (`>= 10:1`) |
| `--ll-success` / `--ll-success-bg` | `#15803D` / `#ECF9F0` | `#4ADE80` / `#12291C` | Found, Verified, Returned (`>= 4.6:1` light / `>= 9.9:1` dark) |
| `--ll-warning` / `--ll-warning-bg` | `#B45309` / `#FEF7E6` | `#FBBF24` / `#2A2110` | Lost, Pending review, Expiring soon (`>= 4.7:1` light / `>= 9.8:1` dark) |
| `--ll-danger` / `--ll-danger-bg` | `#B91C1C` / `#FDF0F0` | `#F87171` / `#2D1616` | Disputed, Rejected, Destructive actions (`>= 5.8:1` light / `>= 6.4:1` dark) |

### Restrained Glassmorphism & Fallbacks (`src/app/globals.css`)
- `.ll-glass-nav` and `.ll-glass-panel` apply tinted translucency (`--ll-glass-nav` at `86%` opacity, `--ll-glass-surface` at `88–90%` opacity) with `backdrop-filter: blur(12px–14px)` **exclusively** to navigation bars (`Navbar`, `MobileBottomNav`) and transient overlays (`CommandMenu`, `Toast`, sticky workbook jump bar).
- Solid fallback surfaces (`--ll-bg` / `--ll-surface` + `--ll-border`) activate automatically via `@supports not (backdrop-filter: blur(1px))` and `@media (prefers-reduced-transparency: reduce)`.

---

## 3. Typography & Spacing Scale (Self-Hosted SIL-OFL WOFF2 via `next/font/local`)

- **Display & Brand (`--font-display`, Manrope `200–800`):**
  - `.ll-display`: `clamp(2.125rem, 4.4vw, 4rem)`, `line-height: 1.06`, `letter-spacing: -0.03em`, `weight: 800`
  - `.ll-h1`: `clamp(1.75rem, 3vw, 2.5rem)`, `line-height: 1.12`, `letter-spacing: -0.025em`, `weight: 800`
  - `.ll-h2`: `clamp(1.375rem, 2.2vw, 1.875rem)`, `line-height: 1.18`, `letter-spacing: -0.02em`, `weight: 700`
  - `.ll-h3`: `1.125rem`, `line-height: 1.3`, `letter-spacing: -0.015em`, `weight: 700`
- **Body, Forms & Navigation (`--font-sans`, Inter `100–900`):**
  - `.ll-body`: `15.5px`, `line-height: 1.6`, measure capped at `65–72ch`
  - `.ll-caption`: `13px`, `line-height: 1.45` (meaningful UI copy stays `>= 12px`; avoid decorative uppercase)
- **Technical References (`--font-mono`, Geist Mono `100–900`):**
  - `.ll-mono`: `font-variant-numeric: tabular-nums` — reserved strictly for 6-digit handover/OTP codes, report reference IDs, request correlation IDs, and tabular data counts.
- **Layout System (`src/components/ui/PageShell.tsx`):**
  - `PageContainer` (`narrow: 768px`, `default: 1152px`, `wide: 1320px`) with equal horizontal edges (`px-4 sm:px-6 lg:px-8`), `PageHeader`, and `SectionBlock`.
  - Radius scale: `--ll-radius-sm` (`8px`), `--ll-radius-md` (`12px`), `--ll-radius-lg` (`16px`, standard cards), `--ll-radius-xl` (`20px`, modals/sheets).

---

## 4. Component Architecture & Dependency Restraint

All 23 reusable primitives live in `src/components/ui/`, `src/components/common/`, `src/components/feedback/`, `src/components/items/`, and `src/components/reports/` (barrel-exported from `src/components/ui/index.ts`) and are documented in [`docs/upgrade/COMPONENT_MANIFEST.md`](./docs/upgrade/COMPONENT_MANIFEST.md).

- **Zero Unnecessary Libraries:** Rather than stacking competing third-party UI/animation libraries (`framer-motion`, `vaul`, `sonner`, `cmdk`, `@radix-ui/*`, `storybook`), LostLink pairs `class-variance-authority`, `clsx`, `tailwind-merge`, and `lucide-react` with authored WAI-ARIA 1.2 compliant TypeScript primitives (`Modal`, `Drawer`, `BottomSheet`, `Tabs`, `CommandMenu`, `DataTable`, `ProgressBar`, `StepIndicator`, `SearchInput`). This preserves the `103 kB` shared First Load JS footprint and eliminates React 18 / Next 15 peer-dependency risk.
- **Development-Only Showcase:** `/dev/design-system` renders the unified interactive component workbook strictly outside production (`notFound()` whenever `VERCEL_ENV === 'production'` or `NODE_ENV === 'production'` without local `ENABLE_DEV_DESIGN_SYSTEM=true`).

---

## 5. Five Visual Shells

1. **Public Website (`/` + `/about`, `/faq`, `/help`, `/contact`, `/privacy`, `/terms`):** Warm cream editorial shell, clean header, real campus still-life photography, zero algorithm charts on `/`.
2. **Authentication (`/login`, `/register`, `/auth/*`, `/college-admin/login`, `/platform-admin/login`):** Split-screen desktop (editorial photography + campus story left, clean un-nested form right) and keyboard-safe single-column mobile.
3. **Student Application (`/dashboard`, `/discover`, `/report/*`, `/items/*`, `/matches`, `/claims/*`, `/messages`, `/notifications`, `/profile`):** Restrained glass header + `CommandMenu` (`⌘K`) + mobile 5-tab bottom nav (`Home`, `Explore`, `Report` `BottomSheet`, `Inbox`, `Profile`) with `pb-24` footer clearance.
4. **College Administration (`/college-admin`):** High-clarity operations shell using `DataTable`, `Drawer`, `Tabs`, and custody verification controls.
5. **Platform Administration (`/platform-admin`):** Governance shell for multi-tenant health, domain approvals, and audit trails.

---

## 6. Craft Floor & Anti-Patterns (Mandatory)

- **Refuse:** Floating gradient blur orbs, purple gradients, decorative glassmorphism on content cards, eyebrow pills stacked above headings, thick colored side-accent bars (`> 1px`), repetitive equal 3-card grids as default scaffolding, nested cards inside cards, fake recovery metrics or testimonials, and raw database/stack errors shown to students.
- **Require:** `light` / `dark` / `system` themes with zero flash on load, `focus-visible` outlines with theme-matched offsets, keyboard focus traps + focus restoration in modals, drawers, bottom sheets, and command menus, `>= 44×44px` mobile touch targets, `tabular-nums` for counts/codes, themed browser surfaces (`::selection`, `caret-color`, scrollbars), and `prefers-reduced-motion: reduce`.
