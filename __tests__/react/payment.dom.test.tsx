import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import type { PaymentSheet } from "@handijitcom/engine-project-and-records";

import { four, openSite } from "../support/construction";
import type { Row, Site, Values } from "../support/construction";
import { click, fill, more, openProgram } from "../support/screen";

const lira = (value: number): number => Math.round(value * 100);
const six = (value: number): number => Math.round(value * 1_000_000);

/** A wall of 1.000 m² at 1.000 TL with 200 m² paid before; its payments go by one index. */
const openWall = (more: Values = {}, periodEnd = "2026-10-31") => {
  const site = openSite();
  site.call("shell.day.start");
  const contract = site.contract({
    amount: lira(1_000_000),
    price_escalation: true,
    base_index_month: "02.2026",
    ...more,
  });
  const line = site.add("contract.line", {
    contract: contract.id,
    group_name: "Duvar işleri",
    code: "D.1",
    description: "Tuğla duvar",
    unit: "m²",
    contract_qty: four(1_000),
    unit_price: four(1_000),
  });
  site.call("contract.applyDeductionTemplate", {
    contract: contract.id,
    template: "public_2025",
  });
  site.call("contract.saveCoefficients", {
    contract: contract.id,
    rows: [{ symbol: "a", index_name: "Endeks", coef: six(1) }],
  });
  site.call("contract.importPriorCumulatives", {
    contract: contract.id,
    no: 2,
    periodEnd,
    a: lira(200_000),
    b: 0,
    advance: 0,
    lines: [{ line: line.id, done: four(200) }],
  });
  site.add("pricebook.index-value", {
    index_name: "Endeks",
    month: "02.2026",
    value: six(1_000),
  });
  return { site, contract, line };
};
const measure = (
  site: Site,
  contract: Row,
  line: Row,
  measured_on: string,
  qty: number
): void => {
  const { id } = site.add("measurement.measurement", {
    contract: contract.id,
    line: line.id,
    measured_on,
    qty: four(qty),
  });
  site.call("measurement.review", { isApproved: true, ids: [id] });
};
const lastOf = (site: Site): Row => site.list("payment.payment").rows[0] as Row;
const sheetOf = (site: Site): PaymentSheet =>
  site.call("payment.sheet", { id: lastOf(site).id });
const inDialog = async () => within(await screen.findByRole("dialog"));
const openTab = async (name: string): Promise<void> => {
  fireEvent.click(await screen.findByRole("tab", { name }));
};
const APPROVE = "Onayla ve yazdır";
/** Approves the open payment and closes the report that comes up to be printed. */
const approve = async (): Promise<void> => {
  await click(APPROVE);
  const asked = await inDialog();
  asked.getByText(/yanlışsa sonraki hakedişi açmadan “Onayı geri al” deyin/);
  fireEvent.click(asked.getByRole("button", { name: APPROVE }));
  await screen.findByText("Hakediş onaylandı.");
  fireEvent.click(
    (await inDialog()).getAllByRole("button", {
      name: "Kapat",
    })[0] as HTMLElement
  );
};
const write = async (label: RegExp, value: string): Promise<void> => {
  fireEvent.change((await inDialog()).getByLabelText(label), {
    target: { value },
  });
};

it("makes the month's payment: indices, the rates asked once, approval, report", async () => {
  const { site, contract, line } = openWall();
  measure(site, contract, line, "2026-11-20", 100);
  await openProgram("Hakedişler", { site });
  fireEvent.click(
    (await screen.findAllByRole("button", { name: "Yeni hakediş" }))[0]!
  );
  await screen.findByText(/3\. hakediş; dönem 01\.11\.2026/);
  await click("Devam et");
  await screen.findByText(/Endeksi yazılmamış: Endeks 11\.2026/);
  expect(
    screen.getByRole("button", { name: APPROVE }).getAttribute("aria-disabled")
  ).toBe("true");
  await click("Endeksleri yaz");
  await click("Kaydet");
  await screen.findByText("Endeksin değerini yazın.");
  await write(/Endeks, 11\.2026/, "1100");
  await click("Kaydet");
  await waitFor(() => {
    expect(screen.queryByText(/Endeksi yazılmamış/)).toBeNull();
  });
  await click(APPROVE);
  await screen.findByText(/^Damga vergisi: %0,948; .*bir daha sorulmaz\.$/);
  await click("Vazgeç");
  await approve();
  await screen.findByRole("button", { name: "Raporu yazdır" });
  // 100 m² × 1.000 TL, and a tenth of it × 0,90 for the prices.
  expect(sheetOf(site)).toMatchObject({
    payment: { no: 3, status: "approved", period_end: "2026-11-30" },
    totals: { e: lira(109_000) },
  });
  await openTab("Belgeler");
  await screen.findByRole("button", {
    name: "Fiyat farkı hesap cetveli: yazdır",
  });
  await openTab("Yapılan işler");
  await screen.findByText("Tuğla duvar");
  // Approved by mistake: it is worked on again.
  await more("Onayı geri al");
  await click("Vazgeç");
  await more("Onayı geri al");
  const asked = await inDialog();
  fireEvent.click(asked.getByRole("button", { name: "Onayı geri al" }));
  await screen.findByText(/^Onay geri alındı/);
  await screen.findByRole("button", { name: APPROVE });
  expect(sheetOf(site).payment.status).toBe("calculated");
});

it("adds a deduction and gives one back, each kept at once", async () => {
  const { site, contract, line } = openWall({ price_escalation: false });
  measure(site, contract, line, "2026-11-10", 100);
  const first = site.add("payment.payment", {
    contract: contract.id,
    period_end: "2026-11-15",
  });
  site.call("payment.calculate", {
    id: first.id,
    extras: [
      {
        kind: "penalty",
        label: "Gecikme",
        amount: lira(500),
        note: "İki gün",
      },
    ],
  });
  site.call("payment.approve", { id: first.id, isDeductionsConfirmed: true });
  measure(site, contract, line, "2026-11-20", 50);
  site.add("payment.payment", {
    contract: contract.id,
    period_end: "2026-11-30",
  });
  await openProgram("Hakedişler", { site });
  fireEvent.click(await screen.findByText("Okul binası"));
  await openTab("Kesintiler");
  await click("Kesinti ekle");
  await click("Ekle");
  await screen.findByText("Kesintinin adını yazın.");
  await write(/Kesintinin adı/, "Elektrik gideri");
  await write(/Tutar/, "250");
  await write(/Nedeni/, "Şantiye elektriği");
  await click("Ekle");
  await screen.findByText("Elektrik gideri");
  await fill(/^Nedeni.*Şantiye elektriği/, "Nedeni", "Ekim elektriği");
  await screen.findByRole("button", { name: /^Nedeni.*Ekim elektriği/ });
  await click("Kesileni iade et");
  const refund = await inDialog();
  fireEvent.click(
    refund.getByRole("combobox", { name: /İade edilecek kesinti/ })
  );
  fireEvent.click(await screen.findByRole("option", { name: "Gecikme" }));
  await write(/Tutar/, "501");
  await write(/Nedeni/, "Süre uzatıldı");
  await click("İade et");
  await screen.findByText(/En çok .*500,00/);
  await write(/Tutar/, "500");
  await click("İade et");
  await screen.findByText("Gecikme iadesi");
  await fill(/^Tutar.*500,00/, "Tutar", "600");
  await screen.findByText(/En çok .*500,00/);
  fireEvent.keyDown(screen.getByRole("textbox", { name: "Tutar" }), {
    key: "Escape",
  });
  expect(sheetOf(site).payment.status).toBe("calculated");
  expect(sheetOf(site).deductions).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        label: "Elektrik gideri",
        amount: lira(250),
      }) as unknown,
      expect.objectContaining({
        label: "Gecikme iadesi",
        amount: lira(-500),
      }) as unknown,
    ])
  );
});

it("puts a month off and spreads the work over the months", async () => {
  const { site, contract, line } = openWall({}, "2026-09-30");
  measure(site, contract, line, "2026-10-20", 60);
  measure(site, contract, line, "2026-11-20", 40);
  site.add("pricebook.index-value", {
    index_name: "Endeks",
    month: "10.2026",
    value: six(1_100),
  });
  site.add("payment.payment", {
    contract: contract.id,
    period_end: "2026-11-30",
  });
  await openProgram("Hakedişler", { site });
  fireEvent.click(await screen.findByText("Okul binası"));
  await openTab("Fiyat farkı");
  await screen.findByText("Endeks yok");
  await fill(/^Endeks ayı.*11\.2026/, "Endeks ayı", "on bir");
  await screen.findByText("Ayı 11.2026 gibi yazın.");
  fireEvent.keyDown(screen.getByRole("textbox", { name: "Endeks ayı" }), {
    key: "Escape",
  });
  fireEvent.click(
    screen.getAllByRole("checkbox", { name: "Sonraya bırak" })[1] as HTMLElement
  );
  await screen.findByText("Sonraya bırakıldı");
  await click("İşi aylara dağıt");
  await write(/10\.2026/, "70000");
  await click("Uygula");
  await screen.findByText(/Ayların toplamı .*10\.000,00.* fazla/);
  await write(/11\.2026/, "30000");
  await click("Uygula");
  await waitFor(() => {
    expect(screen.queryByRole("dialog")).toBeNull();
  });
  expect(sheetOf(site).escalation).toMatchObject([
    { work_month: "2026-10", work_amount: lira(70_000), amount: lira(6_300) },
    { work_month: "2026-11", status: "deferred", amount: null },
  ]);
});

it("brings a payment up to date and writes an objection to it", async () => {
  const { site, contract, line } = openWall({ price_escalation: false });
  measure(site, contract, line, "2026-11-10", 100);
  site.add("payment.payment", {
    contract: contract.id,
    period_end: "2026-11-30",
  });
  measure(site, contract, line, "2026-11-12", 10);
  await openProgram("Sözleşmeler", { site });
  fireEvent.click(await screen.findByText("Okul binası"));
  await openTab("Hakedişler");
  // The open payment is finished first.
  await screen.findByText("Programdan önceki hakedişler");
  expect(screen.queryByRole("button", { name: "Yeni hakediş" })).toBeNull();
  const table = await screen.findByRole("table", { name: "Hakedişler" });
  fireEvent.click(await within(table).findByText("Onay bekliyor"));
  await screen.findByRole("button", { name: APPROVE });
  expect(lastOf(site)).toMatchObject({ e: lira(110_000) });
  await openTab("İtirazlar");
  await click("İtirazım var");
  await write(/İtiraz edilen kalem/, "Tuğla duvar metrajı");
  await write(/Gerekçesi/, "Ataşmandaki ölçü eksik alınmış.");
  await write(/Dilekçe tarihi/, "2026-12-01");
  await click("Kaydet");
  await screen.findByText("Sonuç bekliyor");
  await screen.findByRole("button", { name: "Dilekçeyi yazdır" });
  await screen.findByText(/itiraz sonuç bekliyor/);
  // The sentence goes into the report with the approval; a later petition is written by hand.
  await click(APPROVE);
  await screen.findByText(/Rapora ihtirazi kayıt cümlesi girer/);
  await click("Vazgeç");
  await approve();
  await click("İtiraz yaz");
  expect(screen.queryByText("Onaylı rapor değişmez")).toBeNull();
  await write(/İtiraz edilen kalem/, "Kesinti tutarı");
  await write(/Gerekçesi/, "Kesinti iki kez yazılmış.");
  await write(/Dilekçe tarihi/, "2026-12-02");
  await click("Kaydet");
  await screen.findByText("Onaylı rapor değişmez");
  const sentence =
    "İdareye verilen 02.12.2026 tarihli dilekçemde yazılı ihtirazı kayıtla.";
  await screen.findByText(sentence);
  const writeText = vi.fn().mockResolvedValueOnce(undefined);
  vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
  await click("Cümleyi kopyala");
  expect(writeText).toHaveBeenCalledWith(sentence);
  await screen.findByText("Cümle kopyalandı.");
  writeText.mockRejectedValueOnce(new Error("denied"));
  await click("Cümleyi kopyala");
  await screen.findByText(/^Kopyalanamadı/);
  vi.unstubAllGlobals();
});

it("keeps a petition once it is printed, and writes another in its place", async () => {
  const { site, contract, line } = openWall({ price_escalation: false });
  measure(site, contract, line, "2026-11-10", 100);
  const { id } = site.add("payment.payment", {
    contract: contract.id,
    period_end: "2026-11-30",
  });
  site.add("payment.objection", {
    payment: id,
    petition_on: "2026-12-01",
    subject: "Duvar metrajı",
    reason: "Eksik ölçüm.",
  });
  let isPrinted = false;
  await openProgram("Hakedişler", {
    site,
    printer: () => ({ printed: isPrinted, error: null }),
  });
  fireEvent.click(await screen.findByRole("tab", { name: /Tümü/ }));
  fireEvent.click(await screen.findByText("01.11.2026 – 30.11.2026"));
  await openTab("İtirazlar");
  const kept = () => site.list("payment.objection").rows;
  // A cancelled print keeps nothing: it can still be removed.
  await click("Dilekçeyi yazdır");
  await click("Yazdır");
  await waitFor(() =>
    expect(screen.queryByRole("button", { name: "Sil" })).not.toBeNull()
  );
  expect(kept()[0]).toMatchObject({ is_printed: false });
  isPrinted = true;
  await click("Yazdır");
  await screen.findByRole("button", { name: "Yerine yenisini yaz" });
  fireEvent.click(
    (await inDialog()).getAllByRole("button", {
      name: "Kapat",
    })[0] as HTMLElement
  );
  await click("Yerine yenisini yaz");
  expect(kept()[0]).toMatchObject({ is_printed: true });
  expect(screen.queryByRole("button", { name: "Sil" })).toBeNull();
  await write(/Dilekçe tarihi/, "2026-12-02");
  await click("Kaydet");
  await screen.findByText("Yerine 02.12.2026 tarihli dilekçe yazıldı");
  // The one in its place is kept by a PDF as well.
  await screen.findByRole("button", { name: "Sil" });
  fireEvent.click(
    within(
      screen.getByText("02.12.2026").closest("tr") as HTMLElement
    ).getByRole("button", { name: "Dilekçeyi yazdır" })
  );
  await click(/PDF kaydet/);
  await waitFor(() =>
    expect(kept().every(({ is_printed }) => is_printed === true)).toBe(true)
  );
});

it("leads to the payment that is not finished yet", async () => {
  const { site, contract } = openWall();
  site.add("payment.payment", {
    contract: contract.id,
    period_end: "2026-11-30",
  });
  await openProgram("Hakedişler", { site });
  await click("Yeni hakediş");
  await screen.findByText("Bu sözleşmenin bitmemiş bir hakedişi var");
  expect(screen.queryByLabelText(/Dönem sonu/)).toBeNull();
  await click("Bitmemiş hakedişi aç");
  await screen.findByRole("button", { name: APPROVE });
  expect(site.list("payment.payment").total).toBe(2);
});

it("asks whose form a contract's payments are printed in", async () => {
  const site = await openProgram("Hakedişler");
  await openTab("Kurallar");
  fireEvent.click(
    await screen.findByRole("combobox", { name: /Taşeronun hakediş raporu/ })
  );
  fireEvent.click(await screen.findByRole("option", { name: "İdare biçimi" }));
  await click("Kaydet");
  await waitFor(() => {
    expect(
      site.call("core.settings.get", { keys: ["payment.form.subcontract"] })
    ).toMatchObject({
      "payment.form.subcontract": { value: "payment-report" },
    });
  });
});
