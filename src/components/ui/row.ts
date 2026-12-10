/**
 * Class for a button whose click area stretches over its whole row (the row needs
 * `relative`). A row can then open on click while holding its own controls, such as
 * a checkbox or a menu (give those `relative z-10`), with no control nested inside
 * another. Add an `after:rounded-*` class that matches the row's corners.
 */
export const stretchedButton =
  "text-left outline-none after:absolute after:inset-0 after:content-[''] focus-visible:after:ring-2 focus-visible:after:ring-accent/45";

/** Row background that also lights up while any control inside it has keyboard focus. */
export const rowHover = "transition-colors hover:bg-surface-2/70 has-[:focus-visible]:bg-surface-2";
