import { useCallback, useEffect, useState } from "react";
import { ScrollView, Text, View } from "react-native";

import { api, type Appointment, type Enquiry } from "../api";
import { clock, clock24, indiaDay, longDay, spoken } from "../dates";
import { color } from "../theme";
import { Button, Card, Chip, Choices, Notice, Title, useLoad, useWork } from "../ui";
import { DayField } from "./Month";

const LENGTHS: [number, string][] = [[30, "30 min"], [60, "1 hour"], [90, "1½ hours"], [120, "2 hours"], [180, "3 hours"], [240, "4 hours"], [300, "5 hours"], [360, "6 hours"], [480, "8 hours"]];
const HALF_HOURS = Array.from({ length: 30 }, (_, index) => `${String(8 + Math.floor(index / 2)).padStart(2, "0")}:${index % 2 ? "30" : "00"}`); // 8 am to 10:30 pm

/* "4 pm" or "4:30pm" from a quote becomes 16:00 or 16:30. */
function readTime(text: string) {
  const match = /^(\d{1,2})(?:[:.](\d{2}))?\s*([ap])\.?m/i.exec(text.trim());
  if (!match || Number(match[1]) > 12 || Number(match[2] ?? 0) > 59) return "";
  const hour = (Number(match[1]) % 12) + (match[3]!.toLowerCase() === "p" ? 12 : 0);
  return `${String(hour).padStart(2, "0")}:${match[2] ?? "00"}`;
}

export function BookingForm({ enquiry, onSaved, onCancel }: { enquiry: Enquiry; onSaved: (enquiry: Enquiry) => void; onCancel: () => void }) {
  const { startsAt, endsAt } = enquiry;
  const quote = enquiry.quotes[0];
  const wished = quote?.offeredDate ?? enquiry.preferredDate ?? "";
  const [day, setDay] = useState(startsAt ? indiaDay(startsAt) : wished >= indiaDay() ? wished : "");
  const [time, setTime] = useState(startsAt ? clock24(startsAt) : readTime(quote?.offeredTime ?? ""));
  const [minutes, setMinutes] = useState(startsAt && endsAt ? (Date.parse(endsAt) - Date.parse(startsAt)) / 60_000 : 120);
  const [overlap, setOverlap] = useState<Appointment>();
  const { busy, error, run } = useWork();
  useEffect(() => setOverlap(undefined), [day, time, minutes]);

  const [first] = useState(time); // Times and lengths from the website stay possible
  const [length] = useState(minutes);
  const times = [...new Set([...HALF_HOURS, ...(first ? [first] : [])])].sort();
  const lengths = LENGTHS.some(([value]) => value === length) ? LENGTHS : [[length, `${length} min`] as [number, string], ...LENGTHS];

  const { data: others } = useLoad(
    useCallback(async () => {
      if (!day) return [];
      const { appointments } = await api<{ appointments: Appointment[] }>(`/calendar?from=${day}&days=1`);
      return appointments.filter((item) => item.enquiryId !== enquiry.id);
    }, [day, enquiry.id]),
  );

  const save = () =>
    run("save", async () => {
      if (!day) throw new Error("Choose a date.");
      if (!time) throw new Error("Choose a time.");
      const body = { day, time, minutes, allowOverlap: Boolean(overlap) };
      const result = await api<{ enquiry?: Enquiry; overlap?: Appointment }>(`/enquiries/${enquiry.id}/booking`, "PUT", body);
      if (result.enquiry) onSaved(result.enquiry);
      else setOverlap(result.overlap);
    });

  return (
    <Card>
      <Title>{startsAt ? "Change the date" : "Book the tattoo"}</Title>
      <DayField label="Date" day={day} onDay={setDay} />
      <View style={{ gap: 8 }}>
        <Text style={{ fontSize: 15, fontWeight: "600", color: color.ink }}>{time ? `Start time: ${spoken(time)}` : "Start time"}</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentOffset={{ x: Math.max(0, times.indexOf(time || "11:00") - 1) * 92, y: 0 }} contentContainerStyle={{ gap: 6 }}>
          {times.map((value) => <Chip key={value} label={spoken(value)} chosen={value === time} onPress={() => setTime(value)} />)}
        </ScrollView>
      </View>
      <Choices label="How long" options={lengths} isChosen={(value) => value === minutes} onChoose={setMinutes} />
      {others && others.length > 0 && (
        <Text style={{ fontSize: 15, lineHeight: 22, color: color.muted }}>
          Also on {longDay(day)}: {others.map((item) => `${item.clientName}, ${clock(item.startsAt)} to ${clock(item.endsAt)}`).join("; ")}
        </Text>
      )}
      <Notice text={overlap ? `This overlaps with ${overlap.clientName}, ${clock(overlap.startsAt)} to ${clock(overlap.endsAt)}.` : error} />
      <Button label={overlap ? "Book anyway" : startsAt ? "Save the change" : "Book"} busy={busy !== ""} onPress={save} />
      <Button label="Cancel" kind="light" onPress={onCancel} />
    </Card>
  );
}
