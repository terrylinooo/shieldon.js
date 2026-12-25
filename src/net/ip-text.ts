/**
 * IP address text <-> bytes, as PHP sees it: filter_var(FILTER_VALIDATE_IP)
 * decides what an address is, inet_pton() turns it into bytes and glibc's
 * inet_ntop() writes bytes back as text.
 *
 * @internal Not exported from the package root.
 */

/** PHP _php_filter_validate_ipv4(): a dotted quad without leading zeros, or null. */
function parseIpv4(text: string): number[] | null {
  const parts = text.split('.');

  if (parts.length !== 4) {
    return null;
  }

  const bytes: number[] = [];

  for (const part of parts) {
    if (!/^(?:0|[1-9][0-9]{0,2})$/.test(part) || Number(part) > 255) {
      return null;
    }

    bytes.push(Number(part));
  }

  return bytes;
}

function isHexDigit(character: string): boolean {
  return /^[0-9a-fA-F]$/.test(character);
}

/**
 * PHP _php_filter_validate_ipv6() over the part before an embedded IPv4
 * address: groups of one to four hex digits, "::" at most once, at most
 * $blocks groups in all.
 */
function isValidIpv6Groups(text: string, initialBlocks: number): boolean {
  let blocks = initialBlocks;
  let compressed = false;
  let index = 0;
  const end = text.length;

  while (index < end) {
    if (text.charAt(index) === ':') {
      if (++index >= end) {
        // Cannot end in ":" without a previous ":".
        return false;
      }

      if (text.charAt(index) === ':') {
        if (compressed) {
          return false;
        }

        compressed = true;
        blocks++;

        if (++index === end) {
          return blocks <= 8;
        }
      } else if (index - 1 === 0) {
        // No leading ":" without another one following.
        return false;
      }
    }

    let digits = 0;

    while (index < end && isHexDigit(text.charAt(index))) {
      digits++;
      index++;
    }

    if (digits < 1 || digits > 4 || ++blocks > 8) {
      return false;
    }
  }

  return (compressed && blocks <= 8) || blocks === 8;
}

/** The sixteen bytes of a valid IPv6 hex part plus its optional embedded IPv4 bytes. */
function ipv6Bytes(hex: string, ipv4: readonly number[]): number[] {
  const groupsOf = (part: string): number[] =>
    part === '' ? [] : part.split(':').map((group) => Number.parseInt(group, 16));
  const split = hex.indexOf('::');
  const head = groupsOf(split === -1 ? hex : hex.slice(0, split));
  const tail = split === -1 ? [] : groupsOf(hex.slice(split + 2));
  const zeros = 8 - head.length - tail.length - ipv4.length / 2;
  const groups = [...head, ...Array<number>(zeros).fill(0), ...tail];
  const bytes = groups.flatMap((group) => [group >> 8, group & 0xff]);

  return [...bytes, ...ipv4];
}

function parseIpv6(text: string): number[] | null {
  const dot = text.indexOf('.');

  if (dot === -1) {
    return isValidIpv6Groups(text, 0) ? ipv6Bytes(text, []) : null;
  }

  const start = text.lastIndexOf(':', dot) + 1;
  const ipv4 = parseIpv4(text.slice(start));

  // The address before the embedded IPv4 one keeps its ":" only as "::".
  if (ipv4 === null || start < 2) {
    return null;
  }

  const hex = text.charAt(start - 2) === ':' ? text.slice(0, start) : text.slice(0, start - 1);

  return isValidIpv6Groups(hex, 2) ? ipv6Bytes(hex, ipv4) : null;
}

/** The 4 or 16 bytes of an IPv4 or IPv6 address, or null when it is not one (no zone, no CIDR). */
export function parseIp(text: string): Uint8Array | null {
  let bytes: number[] | null = null;

  if (text.includes(':')) {
    bytes = parseIpv6(text);
  } else if (text.includes('.')) {
    bytes = parseIpv4(text);
  }

  return bytes === null ? null : Uint8Array.from(bytes);
}

/** glibc inet_ntop(): dotted quad, or IPv6 with the longest run (of two groups or more) of zeros compressed. */
export function formatIp(bytes: Uint8Array): string {
  if (bytes.length === 4) {
    return Array.from(bytes).join('.');
  }

  const words = Array.from({ length: 8 }, (_, i) => ((bytes[2 * i] ?? 0) << 8) | (bytes[2 * i + 1] ?? 0));
  let best = { base: -1, length: 0 };
  let current = { base: -1, length: 0 };

  words.forEach((word, i) => {
    if (word === 0) {
      current = current.base === -1 ? { base: i, length: 1 } : { base: current.base, length: current.length + 1 };

      if (current.length > best.length) {
        best = current;
      }
    } else {
      current = { base: -1, length: 0 };
    }
  });

  if (best.length < 2) {
    best = { base: -1, length: 0 };
  }

  let text = '';

  for (let i = 0; i < 8; i++) {
    if (best.base !== -1 && i >= best.base && i < best.base + best.length) {
      text += i === best.base ? ':' : '';
      continue;
    }

    text += i === 0 ? '' : ':';

    // ::a.b.c.d and ::ffff:a.b.c.d keep their IPv4 tail, as glibc writes them.
    if (i === 6 && best.base === 0 && (best.length === 6 || (best.length === 5 && words[5] === 0xffff))) {
      text += Array.from(bytes.slice(12)).join('.');

      return text;
    }

    text += (words[i] ?? 0).toString(16);
  }

  return best.base !== -1 && best.base + best.length === 8 ? `${text}:` : text;
}

/** Whether two byte strings are equal (PHP `===` on binary strings). */
export function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  return a.length === b.length && a.every((byte, i) => byte === b[i]);
}
