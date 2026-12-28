# Design System: FinGuard AI v2.0 — Institutional Fraud & Risk Investigation Desk

## 1. Visual Theme & Atmosphere

FinGuard AI v2.0 embodies a **Swiss Private Banking Desk** aesthetic: an institutional, clinical, high-trust financial investigation workspace engineered for fraud analysts, dispute officers, and risk auditors. Rather than mimicking dark-neon consumer fintech templates or generic SaaS card grids, the interface draws from archival ledger sheets, private-bank account statements, and precision Swiss typographic grids. Surfaces are crisp daylight alabaster and pure sheet white, separated by razor-sharp `1px` structural hairlines rather than heavy drop-shadow cages.

- **Density: `7/10` (High-Trust Financial Workspace)** — Balanced high-information density tailored for rapid cross-examination of Indian Rupee (`INR`) ledger amounts, merchant category codes (`MCC`), `RULE-*` policy triggers, multimodal receipts, and Gemini 4 multi-model reasoning traces without visual crowding.
- **Variance: `6/10` (Structured Asymmetric Editorial & Cockpit Split)** — Combines an asymmetric `7:5` editorial split on the Authentication & Privacy Consent Gate, a disciplined 3-pane Triage Investigation Desk (`Queue` | `Evidence & Risk Ledger` | `HITL Actions, Audit & Q&A`), and a spacious 3-zone Data & Evidence Studio blueprint.
- **Motion: `5/10` (Calibrated Tactile Fluidity)** — Brisk `180ms cubic-bezier(0.22, 1, 0.36, 1)` GPU-composited property transitions and spring physics (`stiffness: 100, damping: 20`) micro-interactions that confirm state changes, tactile button actuation, and live Gemini 4 pipeline progression while strictly honoring `@media (prefers-reduced-motion: reduce)`.

---

## 2. Color Palette & Roles

FinGuard AI v2.0 enforces a single neutral Zinc temperature axis paired with **one** calibrated, low-glare brand accent (saturation `< 80%`). Pure black (`#000000`), Indigo/purple/violet UI chrome, and outer neon glows are strictly prohibited.

### Core Neutral & Structural Tokens
- **Alabaster Canvas** (`#FAFAFA` / `--bg-canvas`) — Primary viewport background surface, providing calm daylight separation beneath active ledger sheets.
- **Pure Ledger Sheet** (`#FFFFFF` / `--bg-surface`) — Primary workspace panes, authentication sheet, active segmented thumb, modal dialogs, and form inputs.
- **Warm Stone Tint** (`#F4F4F5` / `--bg-subtle`) — Secondary recessed surface for data-table headers, segmented control tracks, code/JSON parameter drawers, and skeletal loader bases (Zinc-100).
- **Charcoal Ink** (`#18181B` / `--ink-primary`) — Primary typography, numerical figures, and active iconography (Zinc-950 depth; pure `#000000` is never used).
- **Muted Graphite** (`#52525B` primary muted / `#71717A` auxiliary metadata / `--ink-muted`) — Secondary prose, field descriptions, table column headers, and timestamps, calibrated to maintain `>= 4.5:1` WCAG AA contrast on `#FFFFFF` and `#FAFAFA`.
- **Hairline Rule** (`#E4E4E7` / `--border-hairline`) — Crisp `1px` structural dividers, pane boundaries, table row rules, and resting input borders replacing nested card-in-card boxes (Zinc-200).

### Single Brand Accent (Saturation `< 80%`)
- **Veridian Teal** (`#0F766E` / `--accent-veridian`) — Sole brand accent (HSL `175deg, 77%, 26%`, saturation `< 80%`) reserved for primary CTA buttons (`Run Gemini AI Triage`, `Submit Dispute Request`, `Launch Isolated Demo Workspace`), active navigation indicators, checked consent controls, and keyboard focus rings.
- **Veridian Deep Hover** (`#115E59` / `--accent-veridian-hover`) — Hover and active press state for primary Veridian Teal controls.
- **Veridian Ledger Wash** (`#F0FDFA` surface / `#99F6E4` hairline border) — Subtle active-row selection highlight in the Dispute Queue and selected Evidence Vault attachments.

### Semantic Data-Only Status Tokens
Semantic status hues are strictly restricted to genuine data cells, risk assessment bands, multimodal evidence verification badges, and runtime environment notices. They must never be used as decorative marketing chrome or arbitrary icon backgrounds.

- **Low Risk Emerald** (`#15803D` ink / `#F0FDF4` cell tint / `#BBF7D0` hairline) — `LOW` risk band (`0–30`), verified `MATCH` evidence status, auto-resolved low-risk state (`score <= 25`), and verified live Gemini/Firestore health indicator.
- **Medium Risk Ochre** (`#B45309` ink / `#FFFBEB` cell tint / `#FDE68A` hairline) — `MEDIUM` risk band (`31–69`), `MISMATCH` ledger-vs-evidence discrepancy, pending human-in-the-loop review state, and the `MOCK MODE` offline warning banner.
- **High Risk Crimson** (`#BE123C` ink / `#FFF1F2` cell tint / `#FECDD3` hairline) — `HIGH` risk band (`70–100`), `TAMPERED` document manipulation or `PHISHING_INDICATOR` findings, inline form validation errors, and explicit HITL action rejection states.

---

## 3. Typography Rules

The typographic system uses **exact 2-font discipline** loaded via Google Fonts (`<link rel="preconnect" href="https://fonts.googleapis.com">` and `<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>`).

### Font Families
- **Display & UI Sans (`Geist`, weights `400`, `500`, `600`, `700`):**
  `--font-sans: 'Geist', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif`
  Used for workspace headings, masthead wordmark, UI controls, customer claims, analyst case briefs, and Privacy Policy prose. Headlines use tight architectural tracking (`-0.025em`) and weight-driven hierarchy (`600`–`700`) rather than exaggerated sizes.
- **Financial & Telemetry Monospace (`Geist Mono`, weights `400`, `500`, `600`):**
  `--font-mono: 'Geist Mono', ui-monospace, SFMono-Regular, Menlo, monospace`
  Paired with mandatory `font-variant-numeric: tabular-nums` (`tabular-nums`) on **every** Indian Rupee (`INR` / `₹`) amount, `0–100` risk score, confidence percentage, millisecond latency figure, `CASE-*` / `TXN-*` / `ACC-*` / `RULE-*` identifier, `MCC` code, SHA-256 hash prefix, and IST timestamp (`YYYY-MM-DD HH:MM:SS IST`).
- **Strictly Banned Fonts:** `Inter` and all serif typefaces (`Times New Roman`, `Georgia`, `Garamond`, `Palatino`, and editorial display serifs) are completely banned across the entire application.

### Type Scale & Copy Discipline
- **Masthead & Entry Display (Exempt from Body Step Cap):**
  - Auth & Consent Gate `<h1>`: `clamp(2rem, 3.2vw, 2.75rem)`, line-height `1.08`, letter-spacing `-0.025em`, weight `600`, Charcoal Ink (`#18181B`).
  - Top Masthead Wordmark (`FinGuard AI`): `1.0625rem` (`17px`), weight `600`, letter-spacing `-0.02em`, visually stronger than adjacent navigation controls.
- **3-Size Body Hierarchy + 1 Dense Data-Table Step:**
  1. **Section & Case Heading (`--text-heading`):** `1.125rem` (`18px`), line-height `1.3`, letter-spacing `-0.015em`, weight `600`. Differentiate sub-sections (`<h3>`) via weight (`600` vs `500`) and Charcoal vs Muted Graphite color rather than inventing intermediate `20px–24px` steps.
  2. **Body Prose & Primary Inputs (`--text-body`):** `0.875rem` (`14px`) in dense workspace panes and `0.9375rem` (`15px`) in policy/auth reading views, line-height `1.55`, max line width `<= 65ch` for all narrative claims, Q&A answers, and policy disclosures. Consecutive paragraphs and bullet lists render at the exact same body scale.
  3. **Supporting Labels & Controls (`--text-sm`):** `0.8125rem` (`13px`), line-height `1.4`, weight `500`. This is the strict floor (`>= 13px`) for all text appearing above the fold on the Authentication & Privacy Consent Gate.
  4. **Compact Ledger & Telemetry Cell (`--text-table`):** `0.75rem` (`12px`), line-height `1.35`, permitted exclusively inside multi-column financial transaction tables, `RULE-*` reference rows, and immutable audit log entries.
- **Case & Label Hygiene:** All navigation items, form labels, buttons, and table column headers use clean **sentence case** (`Claimed amount`, `Primary transaction`, `Recent account ledger`) rather than tracked-out `ALL CAPS` micro-labels.

---

## 4. Component Stylings

### Buttons & Action Triggers
- **Geometry & Tactile Response:** Crisp `6px` (`0.375rem`) border radius, flat surface fill with zero outer glow shadows, and a physical `-1px` vertical press translation (`active:translate-y-[1px]`) on active click. Desktop toolbar buttons target `36px`–`40px` height; mobile touch targets enforce a `44px` minimum height.
- **Hierarchy:**
  - *Primary CTA:* Veridian Teal (`#0F766E`) fill, `#FFFFFF` medium-weight label, `#115E59` hover fill, `2px` `#0F766E` focus-visible ring with `2px` `#FFFFFF` offset. Disabled state (such as unaccepted Privacy Consent) renders at `#E4E4E7` fill with `#71717A` ink and `cursor-not-allowed`, accompanied by clear helper text explaining the prerequisite.
  - *Secondary / Utility:* Pure Ledger Sheet (`#FFFFFF`) fill, `1px solid #E4E4E7` border, Charcoal Ink (`#18181B`), shifting to `#F4F4F5` on hover.
  - *HITL Reject / Destructive:* `#FFFFFF` resting fill with `1px solid #FECDD3` border and `#BE123C` label, shifting to `#FFF1F2` on hover.

### Non-Button Segmented Selection Controls
- Mode switches (`Triage Desk` | `Data & Evidence Studio`), data scope selectors (`All Data` | `My Uploads` | `Baseline`), Auth Gate tabs (`Instant Demo Workspace` | `Create Account` | `Sign In`), right-column tabs, and queue channel filters use connected segmented tracks (`#F4F4F5` container with `2px` padding and a `#FFFFFF` `1px solid #E4E4E7` active indicator) or crisp bottom-border tab bars (`2px solid #0F766E` active indicator) instead of rows of detached bordered buttons.

### Panels, Ledgers, & Dividers
- **Zero Nested Card Cages:** Major workspace columns sit on `#FFFFFF` sheets bounded by `1px solid #E4E4E7` hairlines. Inside a pane, sub-sections (ledger vs claimed comparison, risk signals, evidence findings, audit entries, transaction rows) separate cleanly via `1px solid #E4E4E7` `border-top` dividers, whitespace, or subtle `#FAFAFA` / `#F4F4F5` surface bands rather than placing bordered cards inside bordered cards.
- **Elevation Restraint:** Soft Neutral Charcoal elevation (`0 16px 40px -12px rgba(24, 24, 27, 0.12)`, `1px solid #E4E4E7`) appears only when true z-axis hierarchy exists: `PrivacyPolicyModal`, Evidence Lightbox zoom, and custom upload modals.

### Inputs, Selects, & Checkboxes
- **Vertical Anatomy:** Sentence-case label directly above the field (`6px` gap), optional concise muted helper note (`#71717A`), input container (`#FFFFFF` fill, `1px solid #E4E4E7`, `6px` radius, `10px 12px` padding), and explicit inline Crimson (`#BE123C`) error message below (`6px` gap) when validation fails. Floating labels are never used.
- **Focus State:** `border-color: #0F766E` with `box-shadow: 0 0 0 3px rgba(15, 118, 110, 0.16)`.

### Skeletal Loaders & Multi-Model Pipeline Progress
- **Dimension-Matched Shimmer:** Loading states render exact layout skeletons (`#F4F4F5` blocks with a GPU-accelerated `transform: translateX(-100% -> 100%)` `#FAFAFA` shimmer) matching queue rows, evidence frames, or risk score blocks. Circular spinners on blank panels are banned.
- **Live Triage Stepper:** During the 10–30s Gemini 4 multi-model triage chain, the Risk Assessment pane displays a truthful 3-stage horizontal ledger progress bar (`Stage 1: gemini-4-hydrogen pre-triage` -> `Stage 2: gemini-helium multimodal verification` -> `Stage 3: gemini-4-neon / helium action orchestration`) updating seamlessly into the final structured result.

### Empty States
- Every unpopulated region (unselected queue item, untriaged dispute, empty `My Uploads` ledger, empty Evidence Vault, or fresh Q&A thread) renders a composed typographic ledger callout with `1px dashed #D4D4D8` framing, a concise explanation of what populates the pane, and at most one direct action control (for example, `Run Gemini AI Triage` or `Load sample scenario preset`).

### Asymmetric Auth & Privacy Consent Gate (`AuthConsentGate` & `PrivacyPolicyModal`)
- **Spatial Split:** Full-viewport `min-h-[100dvh]` asymmetric grid on `#FAFAFA`. Left architectural column (`7` of `12` columns on desktop) starts directly with the `Geist` `<h1>` institutional headline (zero eyebrow kickers above `<h1>`), followed by `<= 2` concise sentences (`<= 65ch`) and a clean `1px` hairlined architectural summary of the 3-tier persistence stack (`Cloud Run` + `Cloud Firestore` + `Cloud Storage` + `Gemini 4 Interactions API`). Right column (`5` of `12` columns) houses a crisp `#FFFFFF` authentication sheet (`1px solid #E4E4E7`).
- **Mandatory Pre-Signup & Demo Consent Gate:** On both `Create Account` and `Instant Demo Workspace` tabs, a structured **Privacy Policy & AI Data Processing Consent** block sits directly above the primary submit button. It lists concise disclosure bullets, provides an interactive `"Review full Privacy Policy & AI Data Terms"` trigger opening `PrivacyPolicyModal`, and enforces an explicit checkbox acknowledging that uploaded test transactions, dispute claims, and multimodal evidence files are processed by Gemini AI models for fraud verification, risk evaluation, and AI model training and improvement purposes. Unchecked state keeps the primary CTA disabled.

### Data & Evidence Studio Components (`DataEvidenceStudio`)
- Organized into three sequential, hairlined operational zones inside a `1440px` centered blueprint container:
  1. **Preparation Blueprint & Scenario Presets:** Explains required transaction columns (`account_id`, `account_holder`, `amount_inr`, `channel`, `merchant_name`, `mcc`, `city`, `timestamp_ist`) and how Gemini cross-verifies ledger data against receipts and statements (`RULE-EVID-01`, `RULE-EVID-02`, `RULE-VEL-01`, `RULE-GEO-01`, `RULE-UPI-01`, `RULE-FP-01`), paired with `Download CSV template`, `Download JSON template`, and 1-click live ledger scenario seeders.
  2. **Live Transaction Ledger (Bulk Import + Real-Time Entry):** Side-by-side drag-and-drop `.csv` / `.json` bulk dropzone (reporting parsed row count and row-level validation errors) and an inline `Record real-time transaction` form, feeding a searchable `Geist Mono` `tabular-nums` ledger table where every row includes a direct `Dispute this txn` handoff action.
  3. **Multi-File Evidence Vault & Dispute Composer:** Drag-and-drop uploader for `.png`, `.jpg`, `.jpeg`, and `.pdf` files (`<= 10 MB`), displaying file metadata, document category, `Geist Mono` SHA-256 prefix, inline preview trigger, and selection checkboxes bound directly to the `Raise new dispute request` form (`Primary transaction`, optional `Related transactions`, `Claimed amount (INR)`, `Dispute title`, and `Customer claim narrative`).

---

## 5. Layout Principles

- **Immediate Workspace Opening:** Once authenticated, FinGuard AI opens directly into the operational masthead and live 3-column Triage Investigation Desk (or Data & Evidence Studio) at `y = 0`. Never insert a marketing hero banner above the analyst workspace.
- **Single-Line Compact Masthead:** Desktop top navigation occupies a single crisp `56px` horizontal bar (`#FFFFFF` with `1px solid #E4E4E7` bottom border): `FinGuard AI` wordmark on the left, primary workspace switch (`Triage Desk` | `Data & Evidence Studio`) and `Data scope` selector in the center-left, compact runtime/model routing indicator (`Firestore` / `SQLite`, `Hydrogen -> Helium -> Neon`) and `+ Raise dispute` + user menu on the right.
- **CSS Grid Over Flexbox Percentage Math:**
  - *Triage Investigation Desk (`>= 1280px`):* `display: grid; grid-template-columns: 320px minmax(0, 1fr) 380px` filling `calc(100dvh - 56px)` on desktop with independent internal pane scrolling, collapsing cleanly to `280px minmax(0, 1fr)` + stacked drawer/tabs at `1024px–1279px`, and single-column flow below `768px`.
  - *Auth & Privacy Consent Gate (`>= 1024px`):* `display: grid; grid-template-columns: minmax(0, 1.35fr) minmax(380px, 460px); gap: clamp(2rem, 5vw, 4.5rem)` inside a `1280px` centered container with `min-h-[100dvh]` (never `100vh` / `h-screen`).
  - *Data & Evidence Studio:* Centered `max-w-[1440px]` CSS Grid workspace with asymmetric `5:7` and `7:5` two-column studio bands on desktop, collapsing strictly to `1fr` single-column stack below `768px`.
- **Zero Spatial Overlap & Mobile Integrity:** Every element occupies its own dedicated grid zone with zero overlapping text or floating badge collisions. At `390x844` mobile resolution, horizontal viewport overflow (`overflow-x`) is strictly zero; wide multi-column financial tables scroll horizontally only inside bounded `overflow-x-auto` containers.

---

## 6. Motion & Interaction

- **Explicit Property Transitions Only:** Interactive controls transition via `180ms cubic-bezier(0.22, 1, 0.36, 1)` naming explicit properties (`transform`, `opacity`, `background-color`, `border-color`, `color`, `box-shadow`). `transition: all` and `transition-all` are strictly forbidden, and layout properties (`top`, `left`, `width`, `height`) are never animated.
- **Spring Calibration (`stiffness: 100, damping: 20`):** Modal sheets (`PrivacyPolicyModal`, Evidence Lightbox), drawer transitions, and segmented active indicators settle with damped, zero-overshoot precision (`scale(0.98 -> 1)` + `opacity(0 -> 1)` over `200ms cubic-bezier(0.22, 1, 0.36, 1)`).
- **Staggered Ledger Cascade:** Newly loaded queue items, newly imported studio transactions, and freshly computed risk signal rows reveal with subtle `25ms` staggered `translateY(4px -> 0)` + `opacity` entrances (capped at `200ms` total cascade delay so analysts are never slowed down).
- **Truthful Micro-Interactions:** Active loading shimmers and pipeline stage pulses run exclusively via GPU `transform` and `opacity` while an actual network or Gemini 4 API request is executing. Static workspaces remain calm and stationary at rest.
- **Reduced Motion Accessibility:** Include a global `@media (prefers-reduced-motion: reduce)` rule reducing animation and transition durations to `0.01ms` and disabling decorative transforms and shimmer loops.

---

## 7. Anti-Patterns (Banned)

The following AI-slop clichés and anti-patterns are strictly forbidden across all FinGuard AI v2.0 screens, stylesheets, and components:

1. **No Emojis Anywhere:** Zero Unicode emojis in headings, buttons, risk badges, model tags, audit logs, empty states, form placeholders, or modal copy. Use crisp geometric SVG line icons (`lucide-react`, `1.5px`–`1.75px` stroke) sparingly where iconography aids scanning.
2. **No `Inter` or Serif Fonts:** Never load or declare `Inter`, `Times New Roman`, `Georgia`, `Garamond`, `Palatino`, or decorative serifs. Use `Geist` and `Geist Mono` exclusively.
3. **No Pure Black (`#000000`):** Never render `#000000` backgrounds, text, or borders; use Charcoal Ink (`#18181B`) for deepest contrast.
4. **No Indigo, Purple, Violet, or Blue-Neon Glows:** Every `indigo-*`, `purple-*`, and `violet-*` utility class, neon gradient text header, and glowing drop shadow is banned. Veridian Teal (`#0F766E`) is the sole brand accent.
5. **No 3-Equal-Column Feature Card Grids:** Never insert generic horizontal rows of three identical marketing feature cards or nested card-in-card cages.
6. **No Fabricated Metrics or Fake Telemetry:** Never invent uptime SLAs (`99.99% UPTIME`), synthetic average latency claims (`124ms AVG`), fake user counts, or decorative blinking `"LIVE"` telemetry dots unconnected to `/health`. Every displayed count, INR value, score, and millisecond latency must come directly from real backend state (`12` baseline cases, `304` baseline transactions, user records, or live Gemini `latency_ms`).
7. **No `LABEL // YEAR` Formatting or Pre-Heading Eyebrow Kickers:** Never perch tracked-out `ALL CAPS` kickers (`"FINTECH // 2026"`, `"PHASE 01 // WORKSPACE"`, `"SECURITY · AI · LEDGER"`) or non-interactive decorative badges above `<h1>` or `<h2>` headings; start sections directly with the heading.
8. **No `transition: all` or Custom Cursors:** Never use `transition: all` / `transition-all`, custom mouse cursors, `"Scroll to explore"` prompts, generic placeholder names (`"John Doe"`, `"Acme Corp"` — use authentic Indian banking context from the ledger), or AI copywriting filler (`"Elevate"`, `"Seamless"`, `"Unleash"`, `"Next-Gen"`, `"Reimagined"`).
