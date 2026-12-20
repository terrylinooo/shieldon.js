/**
 * The kinds of value an editable setting holds.
 */
export const SettingType = {
  /** true or false; "true", "false", "1", "0", "on", "off" are read as such. */
  Bool: 'bool',
  /** An integer; a string of digits is read as one. */
  Int: 'int',
  /** An integer or null (null turns the option off). */
  NullableInt: 'nullable_int',
  /** A string. */
  String: 'string',
  /** A string or null; an empty string is read as null. */
  NullableString: 'nullable_string',
  /** A list of strings. */
  Strings: 'strings',
  /** A list of IPv4 or IPv6 addresses or CIDR ranges. */
  IpRanges: 'ip_ranges',
  /**
   * A list of names, trimmed and lowercased; one string of names
   * separated by commas, as an environment variable gives them, is read
   * as such, and null as none.
   */
  Names: 'names',
  /**
   * A credential (an API token, a key): a string or null, an empty
   * string read as null. UpdateSettings stores it sealed by a SecretBox,
   * and an admin panel never shows it, only whether it is set.
   */
  Secret: 'secret',
} as const;

export type SettingType = (typeof SettingType)[keyof typeof SettingType];
