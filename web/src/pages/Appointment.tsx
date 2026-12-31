import { useEffect, useState, type FormEvent } from "react";

import {
  addDays,
  api,
  clock,
  clock24,
  indiaDay,
  longDay,
  type Appointment,
  type Enquiry,
} from "../api.ts";
import { Button, Field, Notice } from "../ui.tsx";

const LENGTHS: [number, string][] = [
  [30, "30 minutes"],
  [60, "1 hour"],
  [90, "1½ hours"],
  [120, "2 hours"],
  [180, "3 hours"],
  [240, "4 hours"],
  [300, "5 hours"],
  [360, "6 hours"],
  [480, "8 hours"],
];

/* "4 pm" or "4:30pm" from a quote becomes 16:00 or 16:30. */
function readTime(text: string) {
  const match = /^(\d{1,2})(?:[:.](\d{2}))?\s*([ap])\.?m/i.exec(text.trim());
  if (!match || Number(match[1]) > 12 || Number(match[2] ?? 0) > 59) return "";
  const hour = (Number(match[1]) % 12) + (match[3]!.toLowerCase() === "p" ? 12 : 0);
  return `${String(hour).padStart(2, "0")}:${match[2] ?? "00"}`;
}

export function AppointmentForm({
  enquiry,
  onSaved,
  onCancel,
}: {
  enquiry: Enquiry;
  onSaved: (enquiry: Enquiry) => void;
  onCancel: () => void;
}) {
  const { startsAt, endsAt } = enquiry;
  const quote = enquiry.quotes[0];
  const { wish } = enquiry; // The client asked for another day
  const wished = quote?.offeredDate ?? enquiry.preferredDate ?? "";
  const [day, setDay] = useState(
    wish && wish.day >= indiaDay() ? wish.day : startsAt ? indiaDay(startsAt) : wished >= indiaDay() ? wished : "",
  );
  const [time, setTime] = useState(
    wish && wish.part !== "any" ? { morning: "11:00", afternoon: "14:00", evening: "17:00" }[wish.part] : startsAt ? clock24(startsAt) : readTime(quote?.offeredTime ?? ""),
  );
  const [minutes, setMinutes] = useState(
    startsAt && endsAt ? (Date.parse(endsAt) - Date.parse(startsAt)) / 60_000 : 120,
  );
  const [others, setOthers] = useState<Appointment[]>([]);
  const [overlap, setOverlap] = useState<Appointment>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  // What else is on that day.
  useEffect(() => {
    setOthers([]);
    if (!day) return undefined;
    const controller = new AbortController();
    api<{ appointments: Appointment[] }>(`/calendar?from=${day}&days=1`, {
      signal: controller.signal,
    })
      .then((data) =>
        setOthers(data.appointments.filter((item) => item.enquiryId !== enquiry.id)),
      )
      .catch(() => {}); // Only a help. Saving checks it again.
    return () => controller.abort();
  }, [day, enquiry.id]);

  useEffect(() => setOverlap(undefined), [day, time, minutes]);

  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const data = await api<{ enquiry?: Enquiry; overlap?: Appointment }>(
        `/enquiries/${enquiry.id}/booking`,
        { method: "PUT", body: { day, time, minutes, allowOverlap: Boolean(overlap) } },
      );
      if (data.enquiry) return onSaved(data.enquiry);
      setOverlap(data.overlap);
    } catch (saveError) {
      setError((saveError as Error).message);
    }
    setBusy(false);
  }

  return (
    <form className="form quote-form" onSubmit={save}>
      <h3>{startsAt ? "Change the date" : "Book the tattoo"}</h3>
      <div className="pair">
        <Field label="Date" type="date" min={indiaDay()} max={addDays(indiaDay(), 730)} value={day} onChange={(event) => setDay(event.target.value)} required />
        <Field label="Start time" type="time" value={time} onChange={(event) => setTime(event.target.value)} required />
      </div>
      <Field label="How long">
        {(props) => (
          <select {...props} value={minutes} onChange={(event) => setMinutes(Number(event.target.value))}>
            {LENGTHS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        )}
      </Field>
      {others.length > 0 && (
        <div className="same-day">
          <strong>Also on {longDay(day)}</strong>
          <ul>
            {others.map((item) => (
              <li key={item.enquiryId}>
                {clock(item.startsAt)} to {clock(item.endsAt)}, {item.clientName}
              </li>
            ))}
          </ul>
        </div>
      )}
      <Notice>
        {overlap &&
          `This overlaps with ${overlap.clientName}, ${clock(overlap.startsAt)} to ${clock(overlap.endsAt)}.`}
      </Notice>
      <Notice>{error}</Notice>
      <div className="actions">
        <Button type="submit" kind={overlap ? "light" : "coral"} busy={busy}>
          {overlap ? "Book anyway" : startsAt ? "Save the change" : "Book"}
        </Button>
        <Button kind="light" onClick={onCancel}>Cancel</Button>
      </div>
    </form>
  );
}
