export const PHONE_PATTERN = /^0(3|5|7|8|9)[0-9]{8}$/;

/**
 * Keeps digits only and rewrites the +84 country code (as phone autofill often enters it)
 * to the leading 0 that Vietnamese mobile numbers are stored with.
 */
export function normalizePhoneNumber(value: string): string {
  const digits = value.replace(/[^0-9]/g, "");
  const international = /^840?([35789][0-9]{8})$/.exec(digits);
  return international ? `0${international[1]}` : digits;
}
