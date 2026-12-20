/**
 * What came of a visitor's answer to a challenge.
 */
export const ChallengeOutcome = {
  /** The CAPTCHA is solved: the temporary ban is lifted and the counts start over. */
  Passed: 'passed',
  /** The answer is wrong, expired or missing; the visitor may try again. */
  Failed: 'failed',
  /** The visitor is banned for good; a CAPTCHA cannot lift that. */
  Denied: 'denied',
} as const;

export type ChallengeOutcome = (typeof ChallengeOutcome)[keyof typeof ChallengeOutcome];
