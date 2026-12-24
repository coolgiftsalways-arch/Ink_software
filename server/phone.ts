/* Indian mobile number as 91XXXXXXXXXX, or "" when it is not valid. */
export function indianMobile(value: unknown): string {
  let digits = String(value ?? "").replace(/\D/g, "");
  if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
  if (digits.length === 10) digits = `91${digits}`;
  return /^91[6-9]\d{9}$/.test(digits) ? digits : "";
}

/* Clients may also be visitors with a foreign number, written with a +. */
export function clientPhone(value: unknown): string {
  const text = String(value ?? "").trim();
  const digits = text.replace(/\D/g, "");
  if (text.startsWith("+") && !digits.startsWith("91")) {
    return /^[1-9]\d{7,14}$/.test(digits) ? digits : "";
  }
  return indianMobile(text);
}
