import { describe, expect, it } from 'vitest';
import { truncate } from '../../src/alerts/truncate.js';

describe('truncate', () => {
  it('truncates to a number of characters, not bytes', () => {
    expect(truncate('short', 10)).toBe('short');
    expect(truncate('封'.repeat(10), 10)).toBe('封'.repeat(10));
    expect(truncate('封'.repeat(11), 10)).toBe(`${'封'.repeat(9)}…`);
    expect(truncate('a'.repeat(11), 10)).toBe(`${'a'.repeat(9)}…`);
  });

  it('counts characters outside the BMP twice in UTF-16 mode', () => {
    expect(truncate('🔥'.repeat(10), 10)).toBe('🔥'.repeat(10));
    expect(truncate('🔥'.repeat(5), 10, true)).toBe('🔥'.repeat(5));
    expect(truncate('🔥'.repeat(6), 10, true)).toBe(`${'🔥'.repeat(4)}…`);
    expect(truncate(`a${'🔥'.repeat(5)}`, 10, true)).toBe(`a${'🔥'.repeat(4)}…`);
  });

  // PHP cuts text that is not valid UTF-8 by bytes; a JavaScript string
  // holds UTF-16, and one that is not well-formed is cut by code units.
  it('truncates text that is not well-formed UTF-16 by code units', () => {
    expect(truncate('\uD800'.repeat(11), 10)).toBe(`${'\uD800'.repeat(7)}...`);
    expect(truncate('\uD800'.repeat(10), 10)).toBe('\uD800'.repeat(10));
    expect(truncate('\uD800'.repeat(5), 2)).toBe('...');
  });
});
