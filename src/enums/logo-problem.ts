/**
 * Why a file was refused as a logo (InvalidLogoError.problem), so a form
 * can word the refusal in the reader's language.
 */
export const LogoProblem = {
  /** Larger than the limit. */
  TooLarge: 'too_large',
  /** Not a PNG, JPEG, WebP or SVG image, whatever its name or declared type. */
  Unsupported: 'unsupported',
  /** An SVG with scripts, event handlers, declarations or embedded documents. */
  UnsafeSvg: 'unsafe_svg',
} as const;

export type LogoProblem = (typeof LogoProblem)[keyof typeof LogoProblem];
