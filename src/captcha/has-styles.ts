/**
 * A CAPTCHA whose form needs styles of its own.
 *
 * The page puts them in a <style> element in its <head>, with the CSP
 * nonce if it has one, so the form's markup carries no style attribute
 * for a policy to refuse. A page that renders a driver must do this for
 * any driver that has styles (`hasStyles()`), an app's own included.
 */
export interface HasStyles {
  /** A stylesheet, as plain CSS without a <style> element. */
  styles(): string;
}

/**
 * Whether a driver has styles (PHP `instanceof HasStyles`): it has a
 * styles() method. TypeScript interfaces do not exist at run time.
 */
export function hasStyles<T extends object>(captcha: T): captcha is T & HasStyles {
  return typeof (captcha as Partial<HasStyles>).styles === 'function';
}
