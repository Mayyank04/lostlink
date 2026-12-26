# LostLink 3.0 — Component, Dependency & License Manifest

Authoritative manifest of all LostLink 3.0 design-system primitives, layout shells, brand assets, editorial photography, dependencies, licenses, and accessibility contracts.

---

## 1. Dependency & Registry Decision Record

LostLink 3.0 adheres to strict bundle and dependency restraint (Next.js `15.5.29`, React `18.3.1`, Tailwind CSS `3.4.14`):

- **Installed & Retained Core UI Packages:**
  - `class-variance-authority` (`^0.7.1`, Apache-2.0) — type-safe variant styling for `Button`, `Card`, and `Badge`.
  - `clsx` (`^2.1.1`, MIT) & `tailwind-merge` (`^3.7.0`, MIT) — deterministic `cn()` class composition.
  - `lucide-react` (`^1.66.0`, ISC) — single consistent stroke-weight icon family.
  - `react-hook-form` (`^7.91.0`, MIT) & `zod` (`^4.6.7`, MIT) — form state & schema validation.
  - `recharts` (`^3.10.1`, MIT) — used strictly for administrative analytics charts.
- **Deliberately Not Installed (Zero-Bloat Decision):**
  - `framer-motion` / `motion`, `vaul`, `sonner`, `cmdk`, `@radix-ui/*`, `magic-ui`, `aceternity`, and `storybook` were evaluated against React 18.3.1 / Tailwind 3.4.14 and bundle-budget constraints and **not installed**.
  - Instead, LostLink implements equivalent shadcn/ui-pattern WAI-ARIA 1.2 primitives directly in TypeScript + CSS custom properties (`Modal`, `Drawer`, `BottomSheet`, `Tabs`, `CommandMenu`, `DataTable`, `ToastProvider`, `ProgressBar`, `StepIndicator`, `SearchInput`), preserving the `103 kB` shared First Load JS footprint, zero third-party runtime CSS injection (strict CSP), and full keyboard/reduced-motion control.

---

## 2. Design Tokens, Brand & Media Assets

| Component / Asset | Location | Source & License | Dependencies | Accessibility & State Notes |
| --- | --- | --- | --- | --- |
| Semantic CSS Tokens & Glass Utilities | `src/styles/tokens.css`, `src/app/globals.css`, `tailwind.config.ts` | Project authored (ISC) | Tailwind CSS 3 | Light (`#F5F3EB` / `#163D30`), Dark (`#111713` / `#1A231E` / `#DAF69A`), System; programmatic WCAG AA contrast (`>= 4.5:1`); `.ll-glass-nav`/`.ll-glass-panel` with `@supports` and `prefers-reduced-transparency` fallbacks; `prefers-reduced-motion` |
| Self-Hosted Variable Fonts | `src/app/fonts/{manrope,inter,geist-mono}-latin.woff2` | SIL Open Font License 1.1 (Manrope, Inter, Geist Mono) | `next/font/local` | Variable WOFF2; zero external font CDN calls at build or runtime |
| `LostLinkLogo` & Brand Icons | `src/components/brand/LostLinkLogo.tsx`, `public/brand/*`, `public/icons/*`, `src/app/icon.svg` | Original authored SVG & PNGs (Project) | React | Linked-loop emblem in `wordmark`, `mark`, `default`/`light`/`mono` & maskable PWA variants |
| Editorial Campus Photography | `public/images/hero-campus-essentials.webp`, `public/images/auth-campus-desk.webp` | Original project assets (Project) | WebP / Next.js | Real still-life campus objects; zero faces, zero student IDs, zero embedded text |

---

## 3. UI Primitive & Shell Inventory

| Component | Location | License | Dependencies | Interaction States & Keyboard / A11y Contract |
| --- | --- | --- | --- | --- |
| `PageContainer`, `PageHeader`, `SectionBlock` | `src/components/ui/PageShell.tsx` | Project (ISC) | `lucide-react`, `next/link` | Consistent equal-edge widths (`narrow`/`default`/`wide`), semantic `<header>`/`<section>`/`<nav aria-label="Breadcrumb">`, zero eyebrow kickers |
| `Button` | `src/components/ui/Button.tsx` | Project (ISC) | `class-variance-authority`, `lucide-react` | `primary`, `accent`, `secondary`, `navy`, `outline`, `ghost`, `destructive`, `success`; sizes `sm`/`md`/`lg`/`icon`; `leftIcon`/`rightIcon`/`fullWidth`; `isLoading` (`aria-busy`); dark-safe `ring-offset-[var(--ll-bg)]` |
| `Input`, `Textarea` | `src/components/ui/{Input,Textarea}.tsx` | Project (ISC) | `clsx`, `tailwind-merge` | Explicit `id`/`htmlFor`, `leadingIcon`, `trailingElement`, `hintRight`, `aria-invalid`, `aria-describedby` error/helper binding, `readOnly` & `disabled` states |
| `PasswordInput` | `src/components/ui/PasswordInput.tsx` | Project (ISC) | `lucide-react` | Show/hide toggle (`aria-label`, `aria-pressed`), optional `showStrength` 4-bar meter (`aria-live="polite"`), `aria-describedby` |
| `OtpInput` | `src/components/ui/OtpInput.tsx` | Project (ISC) | React | 6 numeric slots, `autocomplete="one-time-code"`, full 6-digit paste, `ArrowLeft`/`ArrowRight`/`Home`/`End`/`Backspace`/`Delete`, `onComplete`, `aria-live` error |
| `Select` | `src/components/ui/Select.tsx` | Project (ISC) | `lucide-react` | Native accessible `<select>`, optional `placeholder` & `leadingIcon`, explicit dark-mode `<option>` surfaces, `aria-invalid` & `aria-describedby` |
| `SearchInput` | `src/components/ui/SearchInput.tsx` | Project (ISC) | `lucide-react` | `role="searchbox"`, leading search/loading spinner, clear (`X`) button restoring focus, optional `/` shortcut focus outside inputs |
| `Card` family | `src/components/ui/Card.tsx` | Project (ISC) | `class-variance-authority` | `default`, `subtle`, `outline`, `interactive` (`-2px` hover lift, single elevation declaration); `CardHeader`, `CardTitle`, `CardDescription`, `CardContent`, `CardFooter` |
| `ItemCard` | `src/components/items/ItemCard.tsx` | Project (ISC) | `StatusBadge`, `lucide-react` | Editorial `grid` and `list` layouts, category Lucide icon fallback when no photo attached, subtle photo zoom on hover, `>= 12px` copy |
| `Badge` & `StatusBadge` | `src/components/ui/Badge.tsx`, `src/components/common/StatusBadge.tsx` | Project (ISC) | `class-variance-authority` | Semantic statuses (`Lost`, `Found`, `Active`, `Potential Match`, `Claim in Progress`, `Returned`, `Verified`, `Pending review`, `Rejected`, `Disputed`, `Closed`) pairing text + dot with `>= 4.5:1` Light & Dark contrast |
| `Tabs` family | `src/components/ui/Tabs.tsx` | Project (ISC) | React | Compound `Tabs`/`TabsList`/`TabsTrigger`/`TabsContent`; `segmented` & `underline` variants; optional count pills; WAI-ARIA roving tabindex (`ArrowLeft`/`ArrowRight`/`Home`/`End`) |
| `Modal` & `ConfirmDialog` | `src/components/ui/Modal.tsx`, `src/components/common/ConfirmDialog.tsx` | Project (ISC) | `lucide-react`, `Button` | `role="dialog"`, `aria-modal="true"`, Tab/Shift+Tab focus trap, `Escape` close, scroll lock, focus restoration, optional sticky `footer`; destructive/warning/primary confirm variants |
| `Drawer` | `src/components/ui/Drawer.tsx` | Project (ISC) | `lucide-react` | Slide-over `right`/`left` panel (`sm`/`md`/`lg`), `role="dialog"`, focus trap, `Escape` close, scroll lock, focus restoration, sticky header/footer |
| `BottomSheet` | `src/components/ui/BottomSheet.tsx` | Project (ISC) | `lucide-react` | Mobile-native bottom sheet with drag-down pointer dismissal (`> 90px`), `role="dialog"`, focus trap, `Escape` close, focus restoration, `pb-safe` |
| `CommandMenu` | `src/components/ui/CommandMenu.tsx` | Project (ISC) | `lucide-react`, `next/navigation` | `⌘K`/`Ctrl+K` quick-navigation dialog with search filter, grouped `role="listbox"`/`role="option"`, `ArrowUp`/`ArrowDown`/`Enter`/`Escape`, restrained glass surface |
| `Navbar`, `Footer`, `MobileBottomNav` | `src/components/common/*` | Project (ISC) | `LostLinkLogo`, `ThemeToggle`, `CommandMenu`, `BottomSheet` | Restrained `.ll-glass-nav` header & mobile bar, `Escape`-dismissible mobile menu, `BottomSheet` report picker, `>= 44×44px` tap targets, `pb-24` footer clearance |
| `InlineNotice` & `ServiceStatusNotice` | `src/components/feedback/*` | Project (ISC) | `lucide-react`, `Button` | `info`/`success`/`warning`/`danger` semantic banners (`role="alert"`/`"status"`); student-friendly retry & correlation ID service status card |
| `EmptyState` | `src/components/common/EmptyState.tsx` | Project (ISC) | `lucide-react`, `Button` | Dashed sage surface with primary/secondary button or link recovery actions and `compact` variant |
| `ToastProvider` | `src/context/ToastContext.tsx` | Project (ISC) | `lucide-react` | Restrained glass toast stack positioned above mobile nav (`bottom-20 md:bottom-5`), deduped, pause-on-hover, keyboard dismissible |
| `LoadingSkeleton` family | `src/components/common/LoadingSkeleton.tsx` | Project (ISC) | CSS `.ll-skeleton` | Warm sage/forest-night shimmer (`Skeleton`, `CardSkeleton`, `ItemCardSkeleton`, `TableRowSkeleton`, `DashboardStatsSkeleton`, `ClaimDetailSkeleton`, `MatchResultSkeleton`), respects `prefers-reduced-motion` |
| `ProgressBar` & `StepIndicator` | `src/components/ui/Progress.tsx` | Project (ISC) | `lucide-react` | Determinate & indeterminate `role="progressbar"` (`tabular-nums`) and accessible multi-step `aria-current="step"` indicator |
| `PhotoUploader` | `src/components/reports/PhotoUploader.tsx` | Project (ISC) | `lucide-react`, `ProgressBar` | Client-side compression + EXIF/GPS stripping, drag-and-drop & keyboard-activatable dropzone, rear camera capture on mobile, fixed `/api/uploads/presign` `fileSize` payload, optional `customUploadHandler` |
| `DataTable` & `Pagination` | `src/components/ui/DataTable.tsx`, `src/components/common/Pagination.tsx` | Project (ISC) | `lucide-react`, `EmptyState`, `TableRowSkeleton` | Typed sortable `<table>` (`scope="col"`, `aria-sort`, `tabular-nums`, horizontal scroll) + smart ellipsis pagination (`totalPages > 7`) |
| `ThemeToggle` & `ThemeContext` | `src/components/ui/ThemeToggle.tsx`, `src/context/ThemeContext.tsx` | Project (ISC) | `lucide-react` | `light` / `dark` / `system` modes (`compact` and `segmented` radiogroup) with inline zero-FOUC init script in `src/app/layout.tsx` |
| Development Workbook | `src/app/dev/design-system/page.tsx`, `src/components/dev/DesignSystemShowcase.tsx` | Project (ISC) | `src/components/ui` | Strictly gated out of production (`notFound()` when `VERCEL_ENV === 'production'` or prod build without `ENABLE_DEV_DESIGN_SYSTEM=true`) |
