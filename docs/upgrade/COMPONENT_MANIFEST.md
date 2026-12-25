# LostLink 3.0 — Component & Asset Manifest

Documents reusable UI primitives, brand assets, editorial photography, licenses, dependencies, and accessibility guarantees introduced across the LostLink 3.0 design system.

| Component / Asset | Location | Source & License | Dependencies | Accessibility & State Notes |
| --- | --- | --- | --- | --- |
| `LostLinkLogo` | `src/components/brand/LostLinkLogo.tsx` | Original authored SVG + wordmark (MIT / Project) | React | Linked-loop emblem; `wordmark`, `mark`, `default`/`light`/`mono` variants |
| Brand SVGs & PWA Icons | `public/brand/*`, `public/icons/*`, `src/app/icon.svg` | Original authored SVG / generated PNGs (Project) | None | `#163D30` forest green + `#DAF69A` lime accent; light, dark, mono & maskable variants |
| Editorial Photography | `public/images/hero-campus-essentials.webp`, `public/images/auth-campus-desk.webp` | Original generated photography (Project) | Next.js `Image` / WebP | Zero text, zero faces, zero student IDs; compressed WebP for fast LCP |
| Self-Hosted Fonts | `src/app/fonts/{manrope,inter,geist-mono}-latin.woff2` | SIL Open Font License 1.1 (Google Fonts / Vercel Geist) | `next/font/local` | Variable WOFF2; zero build-time or runtime external font CDN requests |
| Semantic CSS Tokens | `src/styles/tokens.css`, `src/app/globals.css`, `tailwind.config.ts` | Project design tokens | Tailwind CSS 3 | Full Light, Dark & System modes; WCAG 2.2 AA contrast; `prefers-reduced-motion` |
| `Button` | `src/components/ui/Button.tsx` | Project primitive | `lucide-react`, `clsx` | `primary`, `accent`, `secondary`, `outline`, `ghost`, `danger`; loading spinner, tactile press, `focus-visible` |
| `Input`, `Select`, `Textarea` | `src/components/ui/{Input,Select,Textarea}.tsx` | Project primitives | `clsx` | Explicit `id`/`htmlFor`, `aria-invalid`, `aria-describedby` error linking, `>= 44px` comfortable height |
| `PasswordInput` | `src/components/ui/PasswordInput.tsx` | Project primitive | `lucide-react` | Accessible show/hide toggle (`aria-label`, `aria-pressed`), optional strength meter & match feedback |
| `OtpInput` | `src/components/ui/OtpInput.tsx` | Project primitive | React | 6 numeric slots, arrow/Backspace navigation, full 6-digit paste, `autocomplete="one-time-code"`, `aria-live` errors |
| `Modal` | `src/components/ui/Modal.tsx` | Project primitive | `lucide-react` | `role="dialog"`, `aria-modal="true"`, Tab/Shift+Tab focus trap, `Escape` close, focus restoration, body scroll lock |
| `ThemeToggle` | `src/components/ui/ThemeToggle.tsx` | Project primitive | `lucide-react`, `ThemeContext` | Supports `light`, `dark`, and `system` modes with zero flash on load |
| `ServiceStatusNotice` | `src/components/feedback/ServiceStatusNotice.tsx` | Project component | `lucide-react` | Friendly student-facing `"We're getting things ready. Please try again shortly."`, Retry CTA, support link, subtle correlation ID |
| `Navbar`, `Footer`, `MobileBottomNav` | `src/components/common/*` | Project layout shells | `LostLinkLogo`, `ThemeToggle`, `AuthContext` | Focus-trapped mobile report sheet, `Escape` close, `pb-20` mobile footer clearance, `>= 44×44px` tap targets |
| `AuthSplitShell` | `src/components/auth/AuthSplitShell.tsx` | Project auth shell | `LostLinkLogo`, `ThemeToggle` | Split-screen desktop (editorial left panel + un-nested right form), single-column keyboard-safe mobile |
