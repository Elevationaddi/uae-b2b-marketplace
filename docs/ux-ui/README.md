# Manufacturers Marketplace — UX/UI design specification

> Working title only. Brand name, logo and typography are deferred; the colour palette is approved (section 28).

Single source of truth for designing the platform, based on an audit of the code on `main` (first at `2ccd947`, updated to `d1fc621` with Phase 8 pull requests #13–#28 and re-checked screen by screen on 29 November 2026), the decision register (`docs/00-decisions.md`), product and roadmap docs, the implementation status report, the security reviews, screenshots from each phase, the founder's Phase 8 decisions and the founder's answers to all 21 UX decisions (28 November 2026) and the founder's platform restriction (29 November 2026). Where an earlier draft proposed a design that differs from what was built, this version describes the built behaviour. It is organised so it can be handed to a designer (for example Claude Design) without other context: start with [00. Claude Design brief](00-claude-design-brief.md). This directory is documentation only: no application code, styling or branding was changed.

Status legend: **Implemented** (on `main`, tested) · **Partial** (works but incomplete or conflicts with a founder decision) · **Planned** (approved or required, not built) · **Recommended** (proposed by this audit) · **Blocked** (needs external approval, provider or legal input). Priority: **P0** essential for launch · **P1** important for launch · **P2** post-launch.

## Totals

| Measure | Total |
|---|---|
| Unique screens | 218 |
| Implemented / Partial / Planned / Recommended / Blocked | 182 / 2 / 6 / 16 / 12 |
| P0 / P1 / P2 screens | 130 / 64 / 24 |
| Reusable components | 86 |
| Screen variations | 254 |
| Estimated Figma frames | 1310 |
| User journeys | 33 |
| Forms | 105 |
| Missing features and UX gaps | 41 (Critical 3, High 10, Medium 15, Low 13) |
| Founder decisions | 21 answered on 28 Nov 2026, 0 pending |


## Claude Design package

The same files are also delivered as one organised package for Claude Design, arranged by the 18 contents the founder listed on 29 November 2026, with a README giving the reading order, named flow diagrams and a ZIP archive (project files, `ux-ui/claude-design-package/`). Section 29 marks every screen as functional, functional in sandbox only, planned or proposed, or needing production approval.

## Three experiences, documented independently

Each file below is self-contained and repeats the full 19-item specification of every screen that experience uses, including shared screens:

- [Business buyer experience](experiences/buyer.md) (109 screens)
- [Manufacturer and supplier experience](experiences/supplier.md) (110 screens)
- [Platform administrator experience](experiences/admin.md) (70 screens)

## Contents

- [00. Claude Design brief](00-claude-design-brief.md)
- [1. Product overview](01-product-overview.md)
- [2. User types and permissions](02-roles-permissions.md)
- [3. Application sitemap](03-sitemap.md)
- [4. Complete screen inventory](04-screen-inventory.md)
- [5. Detailed user journeys](05-user-journeys.md)
- [6. Public-facing website](06-public-website.md)
- [7. Buyer dashboard and buyer experience](07-buyer-dashboard.md)
- [8. Manufacturer (seller) dashboard](08-manufacturer-dashboard.md)
- [9. Administration portal](09-admin-portal.md)
- [10. Marketplace and product discovery](10-discovery.md)
- [11. RFQ and quotation system](11-rfq-quotation.md)
- [12. Order management and manufacturing lifecycle](12-order-lifecycle.md)
- [13. Financial experience](13-financial.md)
- [14. Communication and notifications](14-communication-notifications.md)
- [15. Forms and data requirements](15-forms.md)
- [16. Statuses and system states (master reference)](16-statuses.md)
- [17. UI components inventory](17-components.md)
- [18. Empty, loading, error and success states](18-states.md)
- [19. Mobile and responsive design](19-responsive.md)
- [20. Language and localization](20-localization.md)
- [21. Accessibility and usability](21-accessibility.md)
- [22. UX copy library](22-ux-copy.md)
- [23. Low-fidelity wireframe specifications](23-wireframes.md)
- [24. UI/UX design production checklist (Figma)](24-design-checklist.md)
- [25. Technical handoff](25-technical-handoff.md)
- [26. Missing features and UX gaps](26-gaps.md)
- [27. Founder decisions](27-founder-decisions.md)
- [28. Brand identity (deferred) and approved visual direction](28-visual-direction.md)
- [29. Implementation status, priority and planned or blocked register](29-readiness-register.md)

## Deliverables generated from these files

01 — Complete UX-UI Product Specification.docx · 02 — Application Sitemap and User Flows.pdf · 03 — Complete Screen Inventory.xlsx (with Buyer, Supplier and Admin experience sheets) · 04 — UI Component Inventory.xlsx · 05 — Design Production Checklist.xlsx · 06 — Founder Decisions and UX Gaps.docx · 07 — Visual Direction and Design System Specification.pdf, plus the three experience documents as .docx (shared in the project files under `ux-ui/`).

## Conflicts found between sources

The decision register and founder decisions take priority. Where code, provisional rules (P3–P8) and founder decisions differ, the difference is recorded as a gap (section 26), not resolved silently. All 21 UX decisions are answered (section 27). The storyboard was treated as background only.

## Constraints for design work

Do not finalise the brand: keep the working name, the text placeholder logo and the temporary font (FD-17). Use only free, open-licence fonts and icons; no paid fonts, stock image or icon subscriptions and no paid external design tools, design platforms or third-party design services. Do not finalise the product name or logo; the visual design and colour palette will be handled separately through Claude (the approved palette in section 28 is the starting point). The founder will complete and approve the visual design before any final frontend styling is applied to the application. External platforms are limited to Claude, ChatGPT, Vercel, GitHub and Render; all payments stay in sandbox mode.
