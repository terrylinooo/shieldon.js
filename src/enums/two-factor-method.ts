/**
 * Which second factor passed (PHP `TwoFactorMethod`): a code of the
 * authenticator app, or one of the single-use recovery codes.
 */
export const TwoFactorMethod = {
  Totp: 'totp',
  RecoveryCode: 'recovery_code',
} as const;

export type TwoFactorMethod = (typeof TwoFactorMethod)[keyof typeof TwoFactorMethod];
