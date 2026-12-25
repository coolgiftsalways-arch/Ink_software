/* Times are always Indian time, wherever the phone is. India has no summer
   time, so moving the clock by 5½ hours is enough. */
const INDIA_MS = 5.5 * 3_600_000;
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

const inIndia = (value: string | number) => new Date(new Date(value).getTime() + INDIA_MS);
const midnight = (day: string) => new Date(`${day}T00:00:00Z`);
const two = (value: number) => String(value).padStart(2, "0");

export const indiaDay = (value: string | number = Date.now()) => inIndia(value).toISOString().slice(0, 10);
export const clock24 = (value: string) => inIndia(value).toISOString().slice(11, 16);

/* "16:30" becomes "4:30 pm". */
export function spoken(time: string) {
  const [hour = 0, minute = 0] = time.split(":").map(Number);
  return `${hour % 12 || 12}:${two(minute)} ${hour < 12 ? "am" : "pm"}`;
}
export const clock = (value: string) => spoken(clock24(value));

export const addDays = (day: string, amount: number) =>
  new Date(midnight(day).getTime() + amount * 86_400_000).toISOString().slice(0, 10);

export function longDay(day: string) {
  const date = midnight(day);
  return `${DAYS[date.getUTCDay()]}, ${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]}`;
}
export function shortDay(day: string) {
  const date = midnight(day);
  return `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]!.slice(0, 3)}`;
}
export const monthName = (month: string) => `${MONTHS[Number(month.slice(5)) - 1]} ${month.slice(0, 4)}`;

/* "Today", "Tomorrow" or the day itself. */
export function nearDay(day: string) {
  const today = indiaDay();
  return day === today ? "Today" : day === addDays(today, 1) ? "Tomorrow" : longDay(day);
}

export function otherMonth(month: string, step: number) {
  const date = midnight(`${month}-01`);
  date.setUTCMonth(date.getUTCMonth() + step);
  return date.toISOString().slice(0, 7);
}

/* The Monday on or before the first of the month. */
export const firstCell = (month: string) =>
  addDays(`${month}-01`, -((midnight(`${month}-01`).getUTCDay() + 6) % 7));

export function timeAgo(value: string) {
  const minutes = Math.floor((Date.now() - Date.parse(value)) / 60_000);
  if (minutes < 1) return "Now";
  if (minutes < 60) return `${minutes} min`;
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)} hr`;
  return shortDay(indiaDay(value));
}
export const dateTime = (value: string) => `${shortDay(indiaDay(value))}, ${clock(value)}`;
