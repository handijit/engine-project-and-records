# Progress

Kept until 1.0.0. The contract is `program-docs/engines/engine-project-and-records-doc.md`.

| Slice | Content                                                                           | State                                        |
| ----- | --------------------------------------------------------------------------------- | -------------------------------------------- |
| 1     | Price lists, items, new unit prices, indices, small lists; import, sample, guards | done; host e2e and QA not run yet            |
| 2     | Estimates and quantity take-off                                                   | done; screens opened in Electron, QA not run |
| 3     | Contracts, firms, deductions, escalation coefficients, schedule, opening payment  | done; screens opened in Electron, QA not run |
| 4     | Measurements, green ledger, attachments                                           | done; screens opened in Electron, QA not run |
| 5     | Payments: calculation, checklist, approval, documents, objections                 | done; screens opened in Electron, QA not run |
| 6     | Subcontract comparison, final account, reports, Bugün                             | done; screens opened in Electron, QA not run |
| 7     | Tours, help, host e2e, click budgets, imports, backup, load, volume               | done; QA gates wait for their turn           |

`host/tests/screens.e2e.ts` opens each screen once and leaves its picture; `tasks.e2e.ts` holds the
main tasks to their budget of clicks, `load.e2e.ts` a payment of two thousand lines.
