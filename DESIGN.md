# LostLink — University-First Design System Specification (DESIGN.md)

This document defines the official visual direction, color tokens, typography scale, navigation architecture, PWA ergonomics, accessibility floor, and anti-patterns for **LostLink** (`https://lostlink.cv`), launching first for **IILM University, Greater Noida, India**, with multi-university expansion behind explicit feature flags.

---

## 1. Product Identity & Domain Direction

### 1.1 Purpose
LostLink is a free, university-first Progressive Web App (PWA) for campus lost-and-found recovery. It replaces scattered messaging groups and paper security desk ledgers with a simple, privacy-preserving workflow that first-time students can use immediately on any phone or desktop browser.

### 1.2 Core Design Principles
1. **Approachable University Clarity:** Clean surfaces, crisp 1px borders, legible type, and obvious primary actions (`Report Lost Item`, `Report Found Item`).
2. **Transparent Deterministic Matching:** Match scores are explainable across 7 tunable rule-based dimensions (Category 20%, Name 20%, Description 15%, Location 15%, Date 10%, Brand 10%, Color 10%). Copy never claims paid AI or guarantees ownership from a score.
3. **Privacy & Campus Safety First:** Public item metadata is strictly separated from encrypted private ownership proofs. Students never expose phone numbers, room numbers, or identity documents publicly.
4. **Mobile-First PWA Ergonomics:** Thumb-reachable 5-tab mobile bottom navigation (`Home`, `Explore`, `Report`, `Inbox`, `Profile`), iPhone safe-area inset handling, `>= 44×44px` touch targets, and zero horizontal overflow down to `320px`.
5. **Restraint Over Decoration:** No floating gradient blur orbs, no heavy glassmorphism, no WebGL/Three.js, no fabricated metrics or fake university endorsement claims.

---

## 2. Color System & Semantic Tokens

### 2.1 Core Light & Dark Palette
- **Light Mode Canvas & Surfaces:**
  - Background: `#F8FAFC` (`slate-50`)
  - Surface / Cards: `#FFFFFF`
  - Border: `#E2E8F0` (`slate-200`)
  - Text Primary: `#0F172A` (`slate-900`)
  - Text Secondary: `#64748B` (`slate-500`) / `#475569` (`slate-600`)
- **Primary Brand (University Blue):**
  - Primary Action: `#2563EB` (`blue-600`)
  - Primary Hover: `#1D4ED8` (`blue-700`)
  - Primary Dark: `#172554` (`blue-950`)
  - Subtle Tint: `#EFF6FF` (`blue-50`) / Border `#BFDBFE` (`blue-200`)
- **Dark Mode Canvas & Surfaces:**
  - Canvas Dark: `#020617` (`slate-950`)
  - Surface Dark: `#0F172A` (`slate-900`)
  - Elevated Surface: `#1E293B` (`slate-800`)
  - Primary Accent Dark: `#3B82F6` / `#60A5FA`

### 2.2 Semantic Status Tokens (Never Color-Alone — Always Paired With Label & Icon)
| State | Text Token | Light Tint | Border | Meaning |
| --- | --- | --- | --- | --- |
| **Found Report** | `#15803D` (`green-700`) | `#F0FDF4` (`green-50`) | `#BBF7D0` (`green-200`) | Item found on campus |
| **Lost Report** | `#B45309` (`amber-700`) | `#FFFBEB` (`amber-50`) | `#FDE68A` (`amber-200`) | Item reported lost by owner |
| **Potential Match** | `#1D4ED8` (`blue-700`) | `#EFF6FF` (`blue-50`) | `#BFDBFE` (`blue-200`) | Deterministic match candidate |
| **Claim Under Review** | `#B45309` (`amber-700`) | `#FEF3C7` (`amber-100`) | `#FCD34D` (`amber-300`) | Evidence review in progress |
| **Returned / Resolved** | `#15803D` (`green-700`) | `#DCFCE7` (`green-100`) | `#86EFAC` (`green-300`) | Verified custody handover completed |
| **Error / Disputed** | `#B91C1C` (`red-700`) | `#FEF2F2` (`red-50`) | `#FECACA` (`red-200`) | Action required or escalated dispute |

---

## 3. Typography & Time Formatting
- **UI & Body Font:** `Inter` (`var(--font-sans)`)
- **Display Headings:** `Plus Jakarta Sans` (`var(--font-display)`)
- **Monospace:** `JetBrains Mono` (`var(--font-mono)`) — Reference IDs, 6-digit handover codes, timestamps, and score weights.
- **Timezone:** All campus dates and timestamps display in **`Asia/Kolkata` (IST)** for the IILM University launch.

---

## 4. Navigation Architecture
- **Mobile (`< 768px`, authenticated):** Fixed bottom tab bar with safe-area padding (`Home`, `Explore`, `Report`, `Inbox`, `Profile`) + compact top bar with notifications, theme toggle, and drawer menu.
- **Desktop (`>= 768px`, authenticated):** Clean top navigation bar (`Overview`, `Explore`, `Matches`, `Claims`, `Messages`, quick `Report Lost` / `Report Found`, notifications, theme, profile/settings) plus role-gated `Campus Admin` / `Platform Admin` entries.
- **University-First Scope:** While `ENABLE_MULTI_UNIVERSITY=false`, multi-college pickers and public institution-application prompts stay hidden so students move directly into the IILM University experience.

---

## 5. Accessibility & Motion Floor (WCAG 2.2 AA)
- Visible high-contrast focus rings (`focus-visible:ring-2 focus-visible:ring-brandBlue-600`).
- Minimum `44×44px` interactive tap targets on mobile controls.
- Full keyboard navigation, skip-to-content link, semantic landmarks (`header`, `nav`, `main`, `footer`), `aria-live` status announcements, and descriptive `alt` text.
- Subtle `150–200ms` CSS transitions only; full `prefers-reduced-motion: reduce` support.
