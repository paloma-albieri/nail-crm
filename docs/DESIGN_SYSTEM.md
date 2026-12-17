# Design System

Status: Proposed (Phase 0) — direction validated for contrast; visual identity still needs product approval.

## 1. Direction

Modern editorial · soft minimalism · premium beauty technology · warm neutrals · generous whitespace · refined
hierarchy · subtle borders. Avoid stereotyped pink/floral; avoid generic admin-dashboard look.

## 2. Colour tokens and contrast audit (WCAG 2.2, computed 2026-12-17)

| Token | Proposed | On background #F8F7F4 | On surface #FFFFFF | Verdict | Recommendation |
|---|---|---|---|---|---|
| foreground | #252420 | 14.5 | 15.5 | ✔ AAA | keep |
| primary | #65534A | 6.78 | 7.27 | ✔ AA (text) | keep |
| primary-foreground on primary | #FFFFFF | — | 7.27 | ✔ | keep |
| muted-foreground | #77736E | **4.39** | 4.71 | ✘ fails 4.5 on background | **#6B6762** (5.24 / 5.61) |
| accent | #B8957B | **2.57** | 2.75 | ✘ for text; ✔ only for decorative/large non-text ≥3:1? no (2.57) | use as **decorative fill only**; for accent text use **#8A6A55** (4.59 / 4.91) |
| success | #47775F | 4.81 | 5.16 | ✔ AA (fails on muted 4.45) | text use **#3F6B54** (5.69) |
| warning | #B4873D | **3.03** | 3.24 | ✘ for text | text **#8C6428** (4.94 / 5.29); keep #B4873D for icons/fills with dark text |
| destructive | #B95454 | **4.40** | 4.71 | ✘ on background | **#A14545** (5.68 / 6.08) |
| secondary (fill) | #E9E2DA | fg on it 12.1 | | ✔ | keep |
| border | #E5E1DC | 1.21 vs bg | | decorative only; form inputs need ≥ 3:1 boundary → use **#8F8981** for input borders (3.23 / 3.46) | |

Final token set (proposed):

```css
--background:#F8F7F4; --surface:#FFFFFF; --foreground:#252420;
--primary:#65534A; --primary-foreground:#FFFFFF;
--secondary:#E9E2DA; --muted:#F0EEEA; --muted-foreground:#6B6762;
--accent:#B8957B; --accent-foreground-text:#8A6A55;
--border:#E5E1DC; --input-border:#8F8981;
--success:#3F6B54; --warning:#8C6428; --warning-fill:#B4873D; --destructive:#A14545;
--ring:#65534A;
```

Dark mode: out of MVP scope (tokens structured to allow it later).

## 3. Typography

- Headings (editorial): a serif with good Latin rendering, e.g. **Fraunces** or **Cormorant Garamond** (Latin) +
  **Noto Serif JP** fallback for Japanese headings.
- UI/body: **Inter** (Latin) + **Noto Sans JP** (Japanese). Load via `next/font` with subsets; JP fonts are large →
  use `display: swap` and subset strategy; measure LCP impact.
- Scale (rem): 0.75 / 0.875 / 1 / 1.125 / 1.25 / 1.5 / 1.875 / 2.25 / 3. Body 16 px min on mobile.
- Japanese line-height 1.7–1.8; Latin 1.5.

## 4. Layout

- Desktop: left sidebar (collapsible) + main workspace + contextual right panel (client card in inbox, appointment
  details in calendar).
- Mobile: **bottom navigation** with 5 items: Today (dashboard), Calendar, Inbox (badge), Clients, More. Justification:
  one-handed use between appointments; inbox and calendar are the most frequent tasks. Drawers for details; FAB for
  "new appointment".
- Touch targets ≥ 44×44 px (WCAG 2.5.8 requires ≥ 24, we exceed).

## 5. Components (shadcn-based, in `src/components/ui` + `shared`)

Buttons · Inputs · Selects · Dialogs · Drawers (vaul) · Tabs · Data tables (TanStack Table — justify at Phase 4) · Cards ·
Calendar (custom day/week/list) · ClientAvatar · StatusBadge (appointment/attendance/conversation/job) ·
ConversationBubble (client/professional/AI/system variants + delivery state) · Timeline · Toasts (sonner) ·
Skeletons · EmptyState · ErrorState · ConfirmDialog · MoneyText · LocalTime · ChannelIcon · SandboxBadge.

Every status badge pairs colour with icon + text (no colour-only meaning).

## 6. Dashboard priorities (order)

1. Next appointment · 2. Today's agenda · 3. Conversations needing attention · 4. Pending approvals ·
5. Attendance confirmations · 6. Period revenue · 7. Clients due for maintenance · 8. AI receptionist status.
Actionable lists first; charts minimal.

## 7. Accessibility

WCAG 2.2 AA target: keyboard navigation, visible focus (`--ring`), aria labels in both locales, reduced-motion support,
form errors linked to fields, axe checks in Playwright, manual screen-reader pass (VoiceOver iOS) before release.
