# Changelog

All notable changes to this package are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the package follows
[Semantic Versioning](https://semver.org/).

## [1.2.0] - 2026-12-31

### Added

- "Hakediş özeti" and "Kesinti dökümü" say under the table how many payments wait and are not in the totals.
- "Para geldi" on an approved payment, "Ödedim" on a subcontractor's: an amount, a day when it is known and a note, as
  many times as it came in, corrected in its cell, removed and brought back. The payment, its contract and both lists say
  what came and what is left; "Bugün" and two tabs of "Hakedişler" say whose money is waited for; "Hakediş özeti" has both
  amounts. More than is left asks first. No till and no account is opened. `payment.receipt`, the table
  `construction_payment_receipt` and `construction_payment.is_awaited` (schema step 4): a payment approved before this
  step is told as unpaid nowhere until money is written into it.
- `dashboard.bar` says the money of the approved payments: the whole, what came and what is left, and of the
  subcontractors' what was paid and what is left. "Onaylı" and "Onaylı taşeron" of "Hakedişler" say the same under the
  list (`payment.payment:totals`; filter `side`).
- The report given to a private employer and the firm's own priced bid say the IBANs of the company's settings; a public
  job's papers and a subcontractor's never do.
- `dashboard.bar` gives the bottom bar its figures: the jobs that run and the payments that wait, each as many as the
  list it opens has.
- The approval of a contract's last payment can be taken back ("Onayı geri al"): the payment is worked out again, its
  measurements can be given back, and approved anew it has papers of its own. `payment.approve.reverse`; the counter
  `construction_payment.reopened` (schema step 3).
- An estimate takes a work of the user's own, written with its name, unit and price: it is kept in the private list
  "Kendi pozlarım" for the next one.
- A measurement takes its quantity written straight, without measures.
- A help page says what "ataşman", "yeşil defter", "ihtirazi kayıt", "tahakkuk", "mahsup" and "İKN" are.

### Changed

- Every screen stays open in its own tab, as it was left: its search, its filters and what is typed. Under every screen
  stands a bar of figures (work going on, waiting for approval, owed to us, owed by us), each opening the list it is of.
- An estimate's and a contract's sheet follow what is changed in another tab (a take-off, a file taken in) without losing
  the row being written.
- A window that saves and opens a page closes first; a deleted record's tab goes back to its list.
- "Bugün" gives the money of a payment that is waited for in a column of its own.
- The money stands whole in the lists of contracts, measurements and payments in a small window: it comes before the
  other side and the kind of the contract, and "Sözleşme" no longer says the firm again. A tab says first what it is:
  "3. hakediş · …", "Keşif · …".
- A button of a notice ("Geri al", "Kaydı aç") opens its page also when the tab it came from is closed.
- Needs app-kit 8.35 and React 19.2.
- The contracts' and the payments' lists say the other side and their phone, and have their columns in the order they are
  asked for: which job, whose, how much, what came, what is left, the state. A measurement says its amount and the
  payment it is in, an estimate its price list, a subcontract what was paid and what is left.
- A saved PDF or Excel file is named after the job, the paper and its number ("duvar-isleri-hakedis-raporu-1.pdf").
- A contract's line needs its name and unit only: the program gives the next number and the last work group. The number
  is never that of another work of the main contract or of its subcontracts.
- The measures of a measurement and of an estimate are kept as they are typed, like the lines; "Ölçüleri kaydet" and
  "Kaydet" are gone. A row without a quantity waits, says so, and is asked about before the page is left.
- A new contract opens on its lines; the reason of a deduction or a refund is optional.
- "Hakediş özeti" has the approved payments only: one that waits was in the totals.
- Requires @handijitcom/electron ^2.10.0, @handijitcom/report ^1.10.0.
- Requires @handijitcom/domain-party ^1.28.2, @handijitcom/engine-kit ^2.33.0, @handijitcom/app-kit ^8.39.0 and
  @handijitcom/ui ^4.35.1.

### Fixed

- The tour "Taşeronu izleyin" points at a contract of the list on view, not of one left open in a tab behind it.
- The measurements of a line of the green ledger no longer wait over it after one of them was opened.
- A lump sum's measurement has no amount in the list; it read 0,00 TL.
- The work of a payment shows both of its amounts whole at 1280×720; the quantity before stands after them.
- A lump sum's works print their percent as "%62,5" on every paper, and on the green ledger and its Excel no longer as a
  quantity of the work's own unit.
- A row of a contract or an estimate that lacks something is not dropped in silence: the sheet says what it lacks, its
  empty cells are marked and leaving the page asks.
- "1,500" in a unit price is 1.500, as everywhere else.
- "Yeni hakediş" proposes a day it takes, and a refused day says which ones are allowed.
- The approval lists what the summary only warned of (more work than the contract has, a payment below zero), and work
  taken off is told apart from deductions that are too large.
- The lines whose work is more than the quantity written say so on the contract; a count of 0 is refused; removing a
  contract that is in use says why before it asks.

## [1.1.8] - 2026-12-28

### Fixed

- A firm given another name is called by it everywhere at once: the contracts, the measurements, the payments and their
  sheets, "Bugün", the reports and the papers of what is still open said the old one. The papers of an approved payment
  keep the name they were approved with. A file whose firms were renamed before is put right once, as it is opened
  (`@handijitcom/domain-party` 1.25.2).

## [1.1.7] - 2026-12-27

### Fixed

- "Dosyadan al" of the schedule and of the payments before the program says why a file is not taken: it cannot be read,
  it has no row, or which column it lacks. Both said only "İşlem yapılamadı. Yeniden deneyin.".
- Removing a firm, a contract, an estimate or a price list, and taking an import back, finds what uses the record by an
  index; each read whole tables of contracts, measurements, estimates and items.

## [1.1.6] - 2026-12-27

### Fixed

- A form writes nothing before what it shows is read, and nothing of the contract chosen before: "Yeni ataşman" and
  "Yeni hakediş" take the lines and the days of the contract chosen last, and "Yeni sözleşme" and "Yeniden fiyatla"
  wait for their lists. A read that fails is said with "Yeniden dene" (`reads` of `@handijitcom/app-kit` 8.27).
- An estimate without a line opens "Yeni sözleşme" with its lines left for later; the form asked for an estimate it
  did not offer.

## [1.1.5] - 2026-12-27

### Fixed

- "Keşif revizyon farkı" and the comparison of two revisions look each item up once: with 2,000 items the report took
  2.8 s and takes 0.06 s.

## [1.1.4] - 2026-12-26

### Fixed

- A button that writes, prints or exports by the press alone says it is at work until the answer and takes no second
  press: "Yazdır" and "Excel’e aktar" of the ledger and of Belgeler, "Dilekçeyi yazdır", "Analizi yazdır", "Dosyadan
  al", taking a deduction out, "Onayla" and "Kontrole gönder" of an ataşman (`@handijitcom/app-kit` 8.25).

## [1.1.3] - 2026-12-26

### Fixed

- Everything that waits on Bugün can be seen: past the tenth line "Daha fazla göster" brings the rest. The list
  was cut at ten and the button never came.
- A new price list starts with the year of the day in Istanbul, not of the computer's clock.

### Changed

- app-kit from 8.25.0: Ctrl+N opens the open screen's new record, "Ataşman gir" among them.
- The green ledger, on the screen and on paper, the subcontractors' comparison, "Poz bazında gerçekleşme" and "İş
  programı sapması" say that quantities no payment has yet may still be put right. What a payment was approved with
  never changes.

## [1.1.2] - 2026-12-25

### Changed

- The subcontractors' comparison calls what was done of the main contract "Ana sözleşmede yapılan"; "Ana
  sözleşmede" read as the contract's own quantity.

## [1.1.1] - 2026-12-25

### Fixed

- The green ledger of a past day, on the screen, on paper and in Excel, goes on from the last payment whose
  period was over by then. It took the last approved payment whatever the day was, so "Önceki" and
  "Toplam" had work made after that day. A payment approved before its period is over is behind from its
  approval on.
- The subcontracts beside their main contract until a past day (`payment.subCompare`), and with it a
  subcontract payment's warning that it is past the main contract: work the main contract was paid for
  later hid it.

## [1.1.0] - 2026-12-25

### Added

- Values typed by hand are edited in their cell in every table: the lists of contracts, measurements and
  estimates, a contract's deductions, the small lists, the items of a list of one's own, a payment's
  price difference and deductions, and its objections. A cell writes as the record's form does; what
  is computed, printed or approved is only read, and a record's name opens it. The dialogs "Tutarı
  yaz" and the month's "Düzenle" are gone.
- `qa-screens.json`: what the engine's window tested in full, for its programs to leave out
  (`keepScreenList`); the window also types in every field.

### Changed

- A measurement is approved in one step: "Onayla" writes the measures typed and approves it, both or
  neither. "Kontrole gönder" and "İade et" are among the other actions; the lists and Bugün say what
  waits for the approval in one place.
- A payment opens worked out and stays so: a change on its page is kept at once, and a measurement, an
  index or a term that changed since is worked in when the page is opened. "Hesapla" is gone; "Onayla ve
  yazdır" asks, approves and opens the report. A payment something stops says "Eksiği var".
- A contract's deduction rates are confirmed once, with the first payment approved by them; a changed rate
  is asked for again. "Oranları onayla" is gone.
- A new contract is one screen, its seldom asked terms closed under "Diğer koşullar". The contract, the
  estimate's works and the template's deductions are written together or not at all (`contract.open`, in
  place of `estimate.toContract`).
- `payment.sheet` takes no typed values any more; `payment.calculate` takes only what changes and answers
  the sheet, `payment.refresh` keeps an open payment as it comes out now.
- Needs domain-attachment ^2.0.0. A sketch or a photo is added with its file; one without is not offered.

### Fixed

- An open payment's work follows its measurements from month to month: one dated into another month moves
  its part of the price difference, though the total stays. A split written by hand stands until then.
- A deduction written for one payment under a name the contract took later stops the approval.
- A price made by an analysis cannot be written over by hand, nor an item of a list of one's own moved
  into an institution's list.

## [1.0.1] - 2026-12-24

### Fixed

- The general tour is built from the program's menu and tells of Ayarlar too, on its own screen; a test
  ties the two together.
- The green book and a line's measurements say what each percent of a lump sum added, with all that is
  made until its day beside it: the lines come to the period's figure.
- A measurement's sheet is "Krokili ataşman föyü" only with a sketch or a picture; without one it leaves
  the place to draw it by hand.
- A subcontractor's payment report names its two parties as they are; a main contract's never says
  "Taşeron", whichever form is chosen.

## [1.0.0] - 2026-12-24

### Added

- The engine's frame: its entries, the settings table, the shared operations (settings, first
  start, search, transfer, sample, reports, outputs), the program shell and the host.
- The cards and accounts of domain-party; a merge of two cards moves every row that names the one
  that goes, and a test proves it over the file's own tables (`auditPartyMerge`).
- Locked rows (`write-lock.ts`): a closed day or an approved period stays as it is, whoever writes, the
  undo among them; a sector adds its own (`sector.locks`).
- The price book (Poz ve fiyatlar): price lists and their items, an institution's file read into the
  list it is opened for, new unit prices with their analysis, the indices of price escalation, and
  the small lists of units, work groups and institutions, ready on the first day.
- A sample price book with made-up prices; the day's opening (`shell.day.start`).
- Estimates (Keşifler): works by group with their quantities and prices, a quantity take-off with
  measures, formulas and deductions, revisions and their difference, repricing with another list,
  the material they need, and their three printouts.
- Contracts (Sözleşmeler): firms, main contracts and their subcontracts by unit price or lump sum,
  opened step by step and out of an estimate; their lines, the deductions with their legal source from
  three templates, approved by the user before they count; escalation coefficients, the work
  schedule, and what was paid before the program.
- Measurements (Ataşmanlar): what was done of a contract line, by its measures or as a percent of a
  lump sum, with its sketches and photos; checked, approved or returned with a note; a correction is
  a measurement of its own. The green ledger (Yeşil defter) by line, and both printouts.
- Payments (Hakedişler): the period's work out of the green ledger, the price difference month by
  month, VAT, the deductions, the advance taken back and what is paid; a checklist that says what
  stops the approval and where it is put right; an index not published yet puts its month's
  difference off to a later payment; deductions of one payment alone and refunds with their reason;
  an approved payment and its papers never change. The report in two forms, the works done, the
  summary, the price difference sheet, the analysis of a new unit price, and objections with their
  petition. An objection written before the approval puts the reservation sentence into the report;
  the approved report never changes, and the page gives the sentence to write by hand for a petition
  that comes later. A petition stands as it is once it is printed or saved as a PDF; a new one is
  written in its place and the old one says so.
- A subcontractor goes by its firm's name on every list, report, paper and search, its work beside
  it; the price difference shows its B coefficient.
- What is followed over the payments: a main contract's items beside what its subcontracts made of
  them, the work month by month beside the schedule, the final account's paper, Bugün with what waits
  on every site, and nine reports.
- Needs domain-attachment ^1.12.0.
- Needs decimal ^1.1.0 and formula ^1.0.0.
- Requires @handijitcom/engine-kit ^2.24.0, @handijitcom/data ^2.18.0, @handijitcom/domain-party ^1.15.0,
  @handijitcom/doc-template ^1.7.0, @handijitcom/report ^1.8.0, @handijitcom/ui ^4.22.8 and
  @handijitcom/app-kit ^8.16.0.
- The company's document choices: the logo, the phone and a note. Signatures and a measurement's sketches
  are always printed.
- Contracts, payments and measurements are found by the phone of their employer or subcontractor, however it is
  typed, and by its last four digits.
