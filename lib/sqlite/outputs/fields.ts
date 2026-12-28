/** A labelled box of the theme (`hd-field`). */
const field = (label: string, value: string, look = ""): string =>
  `<div class="hd-field${look}"><div class="hd-field__label">${label}</div><div class="hd-field__value">${value}</div></div>`;
/** The look of a box as wide as the page. */
const FULL = " hd-field--4";
/**
 * What is made of a line, with its unit ("73,11 m²"); of a lump sum's, whose quantities are
 * percents, "%62,5" whatever the line's own unit is. `of` is where the line stands in the data.
 */
const made = (value: string, of = "line."): string =>
  `{{#if ${of}is_shared}}%{{${of}${value} | quantity:4}}{{else}}{{${of}${value} | quantity:4:${of}unit}}{{/if}}`;

export { field, FULL, made };
