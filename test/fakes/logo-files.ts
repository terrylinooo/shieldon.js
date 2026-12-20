/**
 * Tiny real images (2 x 1 pixels) and SVGs for the logo tests.
 */
function decode(base64: string): Uint8Array {
  return new Uint8Array(Buffer.from(base64, 'base64'));
}

export const LogoFiles = {
  SVG: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" fill="#08796d"/></svg>',

  png(): Uint8Array {
    return decode(
      'iVBORw0KGgoAAAANSUhEUgAAAAIAAAABAQMAAADO7O3JAAAAA1BMVEUKfW/tccN+AAAACklEQVQI12NgAAAAAgAB4iG8MwAAAABJRU5ErkJggg==',
    );
  },

  jpeg(): Uint8Array {
    return decode(
      '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDABALDA4MChAODQ4SERATGCgaGBYWGDEjJR0oOjM9PDkzODdASFxOQERXRTc4UG1RV19iZ2hnPk1xeXBkeFxlZ2P/2wBDARESEhgVGC8aGi9jQjhCY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2P/wAARCAABAAIDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAX/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAAAwX/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCWAZFf/9k=',
    );
  },

  webp(): Uint8Array {
    return decode('UklGRjYAAABXRUJQVlA4ICoAAABwAQCdASoCAAEAAgA0JaACdAFAAAD+71EuBJWrC9/87B/96P/THqIAAAA=');
  },

  gif(): Uint8Array {
    return decode('R0lGODlhAgABAPAAAAp9bwAAACH5BAAAAAAALAAAAAACAAEAAAICBAoAOw==');
  },
} as const;
