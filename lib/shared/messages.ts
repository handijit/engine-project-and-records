import type { JsonValue } from "@handijitcom/data";

/** A ready text of Ayarlar › Mesaj metinleri, in app-kit's `MessageTextDefinition` shape. */
type MessageText = {
  readonly kind: string;
  readonly label: string;
  readonly setting: string;
  readonly marks: readonly string[];
};

/**
 * The program's ready texts (ORTAK section 13: the program sends nothing, the user presses Send
 * in WhatsApp). Every text also has {müşteri}, {firma} and {telefon}.
 */
const MESSAGE_TEXTS: readonly MessageText[] = Object.freeze([]);

/** Every setting's value until the user changes it. */
const SETTING_DEFAULTS: Readonly<Record<string, JsonValue>> = Object.freeze({
  /** Whether the small lists were given their first names: once, the rest is the user's. */
  "pricebook.ready": false,
  /** The same of the deduction templates. */
  "contract.ready": false,
  /** Whose form the papers of a contract's payments are in, by the contract's role. */
  "payment.form.main": "payment-report",
  "payment.form.subcontract": "sub-payment",
});

export type { MessageText };
export { MESSAGE_TEXTS, SETTING_DEFAULTS };
