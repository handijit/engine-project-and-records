/** A labelled box of the theme (`hd-field`). */
const field = (label: string, value: string, look = ""): string =>
  `<div class="hd-field${look}"><div class="hd-field__label">${label}</div><div class="hd-field__value">${value}</div></div>`;
/** The look of a box as wide as the page. */
const FULL = " hd-field--4";

export { field, FULL };
