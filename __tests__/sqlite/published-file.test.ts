// Every file a published Hakediş left opens with nothing lost: who skipped the updates comes straight
// from an old one. The fixtures are the sample company, written by each release's own packages through
// its operations, one for each schema a release had; the JSON beside a file is what that release
// itself answered: its reports over the whole year, the accounts and the tills.
import { defineConstructionProgram } from "@handijitcom/engine-project-and-records";
import { createConstructionDataHost } from "@handijitcom/engine-project-and-records/sqlite";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { brotliDecompressSync } from "node:zlib";
import { expect, it, onTestFinished } from "vitest";

type Row = Record<string, unknown>;
type Said = {
  readonly channel: string;
  readonly input: Row;
  readonly value: unknown;
};

/** The releases, those of one schema together with the last of them as the file. */
const FILES = [
  // 1.0.0 (engine 1.0.1)
  "hakedis-1.0.0",
  // 1.0.0 (engine 1.1.0), 1.0.1 (engine 1.1.1)
  "hakedis-1.0.1",
  // 1.0.2 (engine 1.1.3), 1.0.3 (engine 1.1.5), 1.0.3 (engine 1.1.6), 1.0.3 (engine 1.1.7)
  "hakedis-1.0.3",
  // 1.0.4 (engine 1.1.8)
  "hakedis-1.0.4",
] as const;
/** What the engine writes about itself at a start, not the company's records. */
const OWN = /_schema$|_fts|^sqlite_/;

const fixture = (name: string): Buffer =>
  brotliDecompressSync(
    readFileSync(resolve(import.meta.dirname, `../fixtures/${name}.br`))
  );

/** Every table's rows by its name. */
const readAll = (file: string): Map<string, Row[]> => {
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    expect(db.prepare("PRAGMA foreign_key_check").all()).toEqual([]);
    return new Map(
      db
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
        .all()
        .map(({ name }) => String(name))
        .filter((name) => !OWN.test(name))
        .map((name) => [
          name,
          db.prepare(`SELECT * FROM "${name}"`).all() as Row[],
        ])
    );
  } finally {
    db.close();
  }
};

/** Where `now` does not say what `old` said; what is new in it is let be. */
const unlike = (old: unknown, now: unknown, at: string): string[] => {
  if (Array.isArray(old) && Array.isArray(now) && old.length === now.length)
    return old.flatMap((each, index) =>
      unlike(each, now[index], `${at}[${String(index)}]`)
    );
  if (
    old !== null &&
    now !== null &&
    typeof old === "object" &&
    typeof now === "object" &&
    !Array.isArray(old)
  )
    return Object.entries(old).flatMap(([key, value]) =>
      // A report's row is known by another key in a newer release; what it says is not.
      key === "key" ? [] : unlike(value, (now as Row)[key], `${at}.${key}`)
    );
  return Object.is(old, now)
    ? []
    : [`${at}: ${JSON.stringify(old)} → ${JSON.stringify(now)}`];
};

/**
 * "Hakediş özeti" had a payment that waits for its approval among the approved ones and in their
 * totals; it is the approved ones' alone now. What they said is said still.
 */
const approvedOnly = (id: string, value: unknown): unknown => {
  if (id !== "payment-summary") return value;
  const { rows, totals, ...page } = value as {
    readonly rows: readonly { readonly values: Row }[];
    readonly totals: Readonly<Record<string, Row>>;
  };
  const approved = rows.filter(({ values }) => values["status"] === "Onaylı");
  expect(approved).toHaveLength(3);
  return {
    ...page,
    total: approved.length,
    // The state was a column while it could be another.
    rows: approved.map(({ values }) => ({
      values: Object.fromEntries(
        Object.entries(values).filter(([key]) => key !== "status")
      ),
    })),
    totals: Object.fromEntries(
      Object.entries(totals).map(([key, total]) => [
        key,
        {
          ...total,
          value: approved.reduce(
            (sum, { values }) => sum + Number(values[key]),
            0
          ),
        },
      ])
    ),
  };
};

it.each(FILES)("opens %s with every record and every figure", (name) => {
  const directory = mkdtempSync(join(tmpdir(), "engine-published-"));
  const data = join(directory, "data");
  mkdirSync(data);
  const file = join(data, "data.sqlite");
  writeFileSync(file, fixture(`${name}.sqlite`));
  const before = readAll(file);
  expect([...before.values()].flat().length).toBeGreaterThan(1_000);
  const host = createConstructionDataHost({
    program: defineConstructionProgram({
      id: "test",
      name: "Test",
      glyph: "program-frame",
    }),
    stylesheet: "",
    now: () => Date.parse("2026-12-15T10:40:00+03:00"),
  });
  onTestFinished(() => {
    host.close();
    rmSync(directory, { recursive: true, force: true });
  });
  expect(
    host.answer(1, {
      type: "init",
      dataDirectory: data,
      backupDirectory: join(directory, "backups"),
    })
  ).toMatchObject({ ok: true });

  const after = readAll(file);
  const lost: string[] = [];
  for (const [table, rows] of before) {
    // A column a step adds is not of the old file; everything the old file said is said still.
    const said = Object.keys(rows[0] ?? {});
    const kept = new Set(
      (after.get(table) ?? []).map((row) =>
        JSON.stringify(said.map((column) => row[column]))
      )
    );
    for (const row of rows) {
      const text = JSON.stringify(Object.values(row));
      // The program's own papers nobody changed are written anew by a newer program.
      const isOwnPaper =
        table === "doctemplate_template" &&
        row["builtin"] === 1 &&
        row["version"] === 1;
      if (!isOwnPaper && !kept.has(text)) lost.push(`${table}: ${text}`);
    }
  }
  expect(lost).toEqual([]);

  const figures = JSON.parse(
    fixture(`${name}.json`).toString("utf8")
  ) as readonly Said[];
  expect(figures.length).toBeGreaterThan(5);
  let asked = 1;
  const ask = (channel: string, input: unknown): Row => {
    const reply = host.answer(++asked, {
      type: "op",
      channel,
      input,
      actorId: null,
    });
    const result = (reply.ok ? reply.result : reply) as Row;
    return (
      result["ok"] === true && "value" in result ? result["value"] : result
    ) as Row;
  };
  /** The answer, a report with the rows of its further pages. */
  const whole = (channel: string, input: Row): Row => {
    const first = ask(channel, input);
    if (!("next" in first)) return first;
    const rows = [...(first["rows"] as unknown[])];
    let cursor = first["next"];
    while (cursor !== null) {
      const page = ask(channel, {
        ...input,
        request: { ...(input["request"] as Row), cursor },
      });
      rows.push(...(page["rows"] as unknown[]));
      cursor = page["next"];
    }
    return { ...first, rows };
  };
  const changed = figures.flatMap(({ channel, input, value }) => {
    const id = String(input["id"] ?? channel);
    return unlike(approvedOnly(id, value), whole(channel, input), id);
  });
  expect(changed).toEqual([]);
});
