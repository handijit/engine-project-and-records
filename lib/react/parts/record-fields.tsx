import { useEngine, useLoad } from "@handijitcom/app-kit/program-react";
import {
  fieldProblem,
  RecordField,
  spanOf,
  useRecordTexts,
  valuesToSave,
} from "@handijitcom/app-kit/records";
import type { FormValues, RefOptions } from "@handijitcom/app-kit/records";
import type { FieldIssue } from "@handijitcom/data";
import type { FieldDef } from "@handijitcom/engine-kit";
import { FormGrid, FormGridItem } from "@handijitcom/ui";
import type { ReactElement } from "react";
import { useState } from "react";

import type { Page } from "../kit";

type AnyRow = Readonly<Record<string, unknown>> & { readonly id: string };

/** The fields of a form that is a screen of its own: a wizard's steps, a page. */
type Fields = {
  readonly values: FormValues;
  readonly set: (field: string, value: unknown) => void;
  readonly isDirty: boolean;
  /** Checks the drawn fields, then the record's own rules on them; the first problem, or null. */
  readonly check: (fields: readonly string[]) => string | null;
  /** Whether one of the fields is marked with a problem. */
  readonly hasProblem: (fields: readonly string[]) => boolean;
  /** Marks the fields a save was refused for. */
  readonly refuse: (fields: Readonly<Record<string, string>>) => void;
  /** What a save takes. */
  readonly toSave: () => FormValues;
  readonly draw: (fields: readonly string[]) => ReactElement;
};

/** A field whose reference says its name: the one chosen is read once. */
const DrawnField = (props: Parameters<typeof RecordField>[0]): ReactElement => {
  const { call, recordOf } = useEngine();
  const { field, value } = props;
  const target = field.kind === "ref" ? recordOf(field.record) : undefined;
  const id = typeof value === "string" && value !== "" ? value : null;
  const name = useLoad(
    () =>
      target === undefined || id === null
        ? Promise.resolve(null)
        : call<AnyRow>(`${target.channel}:get`, id).then((row) =>
            String(row[target.title] ?? "")
          ),
    [target?.id, id]
  );
  return (
    <RecordField
      {...props}
      {...(name.data === null ? {} : { display: name.data })}
    />
  );
};

type FormShape = {
  readonly fields: Readonly<Record<string, FieldDef>>;
  readonly rules?: (values: FormValues) => readonly FieldIssue[];
};

const useFields = (
  { fields, rules }: FormShape,
  initial: FormValues = {}
): Fields => {
  const { call, recordOf, term } = useEngine();
  const { validation } = useRecordTexts();
  const definition = { fields } as unknown as Parameters<
    typeof valuesToSave
  >[0];
  const [start] = useState<FormValues>(() => ({
    ...Object.fromEntries(
      Object.entries(fields).map(([key, field]) => [
        key,
        "default" in field ? (field.default ?? null) : null,
      ])
    ),
    ...initial,
  }));
  const [values, setValues] = useState(start);
  const [errors, setErrors] = useState<Readonly<Record<string, string>>>({});
  const resolve = (text: string | { readonly term: string }): string =>
    typeof text === "string" ? text : term(text.term);
  const options: RefOptions = async (target, search) => {
    const named = recordOf(target);
    if (named === undefined) return [];
    const { rows } = await call<Page<AnyRow>>(`${named.channel}:list`, {
      // The only contract a form points at is a subcontract's main one.
      ...(target === "contract" ? { filters: { role: ["main"] } } : {}),
      ...(search === "" ? {} : { search }),
      limit: 20,
    });
    return rows.map((row) => ({
      value: row.id,
      label: String(row[named.title] ?? ""),
    }));
  };
  const set = (key: string, value: unknown): void => {
    setValues((now) => ({ ...now, [key]: value }));
    setErrors((now) =>
      Object.fromEntries(Object.entries(now).filter(([each]) => each !== key))
    );
  };
  return {
    values,
    set,
    isDirty: Object.keys(values).some((key) => values[key] !== start[key]),
    check: (drawn) => {
      const missing = drawn.flatMap((key) => {
        const field = fields[key] as FieldDef;
        const message = fieldProblem(
          field,
          resolve(field.label),
          values[key],
          validation,
          resolve
        );
        return message === null ? [] : [{ field: key, message }];
      });
      const found =
        missing.length > 0
          ? missing
          : (rules?.(valuesToSave(definition, values)) ?? []).filter(
              ({ field }) => drawn.includes(field)
            );
      setErrors(
        Object.fromEntries(found.map(({ field, message }) => [field, message]))
      );
      return found[0]?.message ?? null;
    },
    hasProblem: (asked) => asked.some((key) => Object.hasOwn(errors, key)),
    refuse: setErrors,
    toSave: () => valuesToSave(definition, values),
    draw: (drawn) => (
      <FormGrid>
        {drawn.map((key) => {
          const field = fields[key] as FieldDef;
          const error = errors[key];
          return (
            <FormGridItem key={key} span={spanOf(field)}>
              <DrawnField
                name={key}
                field={field}
                label={resolve(field.label)}
                value={values[key]}
                onChange={(value) => set(key, value)}
                resolve={resolve}
                options={options}
                {...(error === undefined ? {} : { error })}
              />
            </FormGridItem>
          );
        })}
      </FormGrid>
    ),
  };
};

export type { Fields, FormShape };
export { useFields };
