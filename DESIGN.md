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
| `--ll-surface` (Surface) | `#FFFFFF` | `#1A231E` | Elevated cards, inputs, modals |
| `--ll-surface-subtle` (Secondary) | `#E8EDE5` (Soft Sage) | `#222E27` | Subtle bands, secondary chips, inactive controls |
| `--ll-ink` (Foreground) | `#171C19` | `#EEF3EC` | Primary headings & body (`>= 13:1` on canvas/surface) |
| `--ll-ink-muted` (Muted) | `#52645A` | `#A3B5AA` | Secondary copy & hints (`>= 5.3:1` WCAG AA) |
| `--ll-primary` (Primary) | `#163D30` (Forest Green) | `#DAF69A` (Lime Accent) | Primary CTAs, active indicators |
| `--ll-primary-hover` | `#102F25` | `#C8EC79` | Primary hover/pressed state |
| `--ll-primary-fg` | `#FFFFFF` | `#102F25` | Text on primary (`>= 11.8:1` light / `>= 12.6:1` dark) |
| `--ll-accent` (Lime Accent) | `#DAF69A` | `#DAF69A` | Targeted highlight dot, active accent pill, dark CTA — never a dominant full-page fill |
| `--ll-accent-fg` | `#102F25` | `#102F25` | Text on lime (`12.6:1`) |
| `--ll-border` | `#D7DFD4` | `#2B3A31` | Crisp 1px structural borders |
| `--ll-success` | `#15803D` | `#4ADE80` | Found, Verified, Returned (always paired with label/icon) |
| `--ll-warning` | `#B45309` | `#FBBF24` | Lost, Pending review, Expiring soon |
| `--ll-danger` | `#B91C1C` | `#F87171` | Disputed, Rejected, Destructive actions |

---

## 3. Typography (Self-Hosted SIL-OFL WOFF2 via `next/font/local`)

- **Display & Brand (`--font-display`):** **Manrope** (`200–800` variable) — Desktop hero `56–72px` (`clamp(2.25rem, 4.8vw, 4.35rem)`), Mobile hero `34–40px`, Section headings `28–40px`, App headings `24–32px`. Tracking `-0.025em` to `-0.03em`.
- **Body, Forms & Navigation (`--font-sans`):** **Inter** (`100–900` variable) — Body `15–16px`, Supporting labels `13–14px` (avoid sub-12px copy and avoid unnecessary uppercase labels). Measure capped at `60–72ch`.
- **Technical References (`--font-mono`):** **Geist Mono** (`100–900` variable) — Handover 6-digit codes, report reference IDs, request correlation IDs, tabular counts only.

---

## 4. Five Visual Shells

1. **Public Website (`/` + `/about`, `/faq`, `/help`, `/contact`, `/privacy`, `/terms`):** Warm cream editorial shell, clean 4-item header, real campus still-life photography, zero algorithm charts on `/`.
2. **Authentication (`/login`, `/register`, `/auth/*`, `/college-admin/login`, `/platform-admin/login`):** Split-screen desktop (editorial photography + campus story left, clean un-nested form right) and keyboard-safe single-column mobile.
3. **Student Application (`/dashboard`, `/discover`, `/report/*`, `/items/*`, `/matches`, `/claims/*`, `/messages`, `/notifications`, `/profile`):** Responsive desktop workspace + mobile 5-tab bottom nav (`Home`, `Explore`, `Report` bottom sheet, `Inbox`, `Profile`) with `pb-24` footer clearance and safe-area support.
4. **College Administration (`/college-admin`):** High-clarity operations shell on the same warm forest/sage token set, prioritizing data tables, filters, and custody verification.
5. **Platform Administration (`/platform-admin`):** Distinct governance shell for multi-tenant health, domain approvals, and audit trails.

---

## 5. Craft Floor & Anti-Patterns (Mandatory)

- **Refuse:** Floating gradient blur orbs, purple gradients, decorative glassmorphism, eyebrow pills stacked above every heading, repetitive equal 3-card grids as default scaffolding, nested cards inside cards, fake recovery metrics or testimonials, and raw database/stack errors shown to students.
- **Require:** `light` / `dark` / `system` themes with zero flash on load, `focus-visible` outlines, keyboard focus traps + focus restoration in modals and mobile sheets, `>= 44×44px` mobile touch targets, `tabular-nums` for counts/codes, themed browser surfaces (`::selection`, `caret-color`, scrollbars), and `prefers-reduced-motion: reduce`.
