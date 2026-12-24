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

const inIndia = (options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", ...options });
const dayText = inIndia({ weekday: "long", day: "numeric", month: "long" });
const timeText = inIndia({ hour: "numeric", minute: "2-digit", hour12: true });

/* "Friday, 8 January" and "4:00 pm", for messages. */
export const readableDay = (date: Date) => dayText.format(date);
export const readableTime = (date: Date) => timeText.format(date).toLowerCase();
