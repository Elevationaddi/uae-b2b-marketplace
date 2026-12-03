# Market-readiness scorecard (deliverable 8)

**Date:** 2026-12-03. Same five measures as the 2026-11-30 audit (PR #30) so the change is visible. Percentages are judgements of how much of what each stage needs is in place, not test coverage.

| Measure | 30 Nov | 3 Dec | What moved it | What stops it reaching 100% |
| --- | --- | --- | --- | --- |
| Functional completeness (code) | about 65% | **about 88%** | P0-01 fix; chargebacks, reconciliation, failure recovery, statements; staff lifecycle, emergency controls, settings; bulk import and updates, analytics, certificates; partial shipments, production stages, returns; policy versions and acceptance; alerts; order messaging; sourcing-only mode; buyer dashboard; mailbox and scanner adapters | Live provider adapter, binding invoices, company two-factor sign-in (each blocked by a decision or provider) |
| Sandbox readiness (everything demonstrable with fictional data) | about 90% | **about 97%** | Every Phase 9 flow works in sandbox and has browser or integration tests | Provider-specific behaviour can only be shown with a real provider's test mode |
| Private staging readiness | about 75% | **about 85%** | Scheduler alerts, production preparation, scanner gateway, restore procedure | Not deployed: needs your screenshots and authorisation |
| Controlled sourcing pilot readiness | about 30% | **about 45%** | Sourcing-only mode, policy infrastructure, legal drafts, mailbox adapter, scanner code | Lawyer-approved terms, paid database and drill, scanner hosting, production email, pen test, staff |
| Full commercial launch readiness | about 20% | **about 28%** | Financial integrity and operations completed in code | Provider, tax approval and documents, legal approvals, infrastructure spend, pen test, staff |

**Update after Phase 9K (3 December, later the same day):** functional completeness moves from about 88% to **about 90%** because company two-step sign-in is built. **No other measure moves**: the outside monitor, the verification and the documents do not change what is deployed, approved or contracted. Sandbox about 97%, private staging about 85%, sourcing pilot about 45%, full commercial launch about 28%.

**We do not claim commercial market readiness.** The application is close to functionally complete for its launch scope; what remains is mostly outside code.
