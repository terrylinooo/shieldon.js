/**
 * The image formats a custom logo may be in (Branding Logo).
 */
export const LogoFormat = {
  Png: 'png',
  Jpeg: 'jpeg',
  Webp: 'webp',
  Svg: 'svg',
} as const;

export type LogoFormat = (typeof LogoFormat)[keyof typeof LogoFormat];

/** The Content-Type to serve the logo with (PHP `LogoFormat::mimeType()`). */
export function logoFormatMimeType(format: LogoFormat): string {
  switch (format) {
    case LogoFormat.Png:
      return 'image/png';
    case LogoFormat.Jpeg:
      return 'image/jpeg';
    case LogoFormat.Webp:
      return 'image/webp';
    case LogoFormat.Svg:
      return 'image/svg+xml';
  }
}
