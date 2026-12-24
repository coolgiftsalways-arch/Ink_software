/* India has one time zone and no summer time, so a fixed offset is exact. */
const OFFSET_MS = 5.5 * 60 * 60_000;
const DAY_MS = 86_400_000;

const FIRST_HOUR = 9;
const LAST_HOUR = 20;

const shifted = (date: Date) => new Date(date.getTime() + OFFSET_MS);

/* The day in India, such as 2027-01-08. `later` adds days. */
export const indiaDay = (date = new Date(), later = 0) =>
  new Date(shifted(date).getTime() + later * DAY_MS).toISOString().slice(0, 10);

export const indiaTime = (day: string, hour: number) =>
  new Date(`${day}T${String(hour).padStart(2, "0")}:00:00+05:30`);

/* Nobody wants a message at night. Returns the same time, or next morning. */
export function daytime(date: Date): Date {
  const hour = shifted(date).getUTCHours();
  if (hour < FIRST_HOUR) return indiaTime(indiaDay(date), FIRST_HOUR);
  if (hour >= LAST_HOUR) return indiaTime(indiaDay(date, 1), FIRST_HOUR);
  return date;
}
