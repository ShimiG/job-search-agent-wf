/*
 * Referral links. A Comeet link an employee shares ends in "?coref=1.10.<their code>": whoever applies
 * through it is recorded as referred by that employee. The code is kept apart from the job's address
 * everywhere, so a stranger is never named as your referrer because a search happened to return their
 * link. It's used only on jobs where you turn it on.
 */

/** Codes starting 1.10 are employees' links. Other codes (1.11...) mark some other kind of sharing. */
const EMPLOYEE_CODE = /^1\.10\.\w+$/;

/** The address without its referral code, and the employee's referral link when it was one. */
export function splitReferral(link: string): { plain: string; referral: string | null } {
  const url = URL.parse(link);
  const code = url?.searchParams.get('coref');
  if (!url || code === null || code === undefined) return { plain: link, referral: null };
  url.searchParams.delete('coref');
  // The time the link was shared, which comes with the code.
  url.searchParams.delete('t');
  const plain = url.href;
  return { plain, referral: EMPLOYEE_CODE.test(code) ? withReferral(plain, code) : null };
}

export function withReferral(plain: string, code: string): string {
  const url = new URL(plain);
  url.searchParams.set('coref', code);
  return url.href;
}

export const referralCode = (link: string): string | null => URL.parse(link)?.searchParams.get('coref') ?? null;
