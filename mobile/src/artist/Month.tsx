import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { addDays, firstCell, indiaDay, longDay, monthName, otherMonth } from "../dates";
import { color } from "../theme";
import { Button } from "../ui";

const WEEKDAYS = ["M", "T", "W", "T", "F", "S", "S"];

export function MonthHead({ month, onMonth }: { month: string; onMonth: (month: string) => void }) {
  return (
    <View style={styles.head}>
      <Text accessibilityRole="header" style={styles.name}>{monthName(month)}</Text>
      <Arrow label="Previous month" text="‹" onPress={() => onMonth(otherMonth(month, -1))} />
      <Arrow label="Next month" text="›" onPress={() => onMonth(otherMonth(month, 1))} />
    </View>
  );
}

function Arrow({ label, text, onPress }: { label: string; text: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={styles.arrow}>
      <Text style={styles.arrowText}>{text}</Text>
    </Pressable>
  );
}

/* Six weeks at most. A dot for each booking, up to three. */
export function Month({
  month,
  day,
  amount = () => 0,
  onlyFuture = false,
  onDay,
}: {
  month: string;
  day: string;
  amount?: (day: string) => number;
  onlyFuture?: boolean;
  onDay: (day: string) => void;
}) {
  const today = indiaDay();
  const next = `${otherMonth(month, 1)}-01`;
  const weeks: string[][] = [];
  for (let monday = firstCell(month); monday < next; monday = addDays(monday, 7)) {
    weeks.push(Array.from({ length: 7 }, (_, index) => addDays(monday, index)));
  }
  return (
    <View>
      <View style={styles.week}>
        {WEEKDAYS.map((name, index) => <Text key={index} style={styles.weekday}>{name}</Text>)}
      </View>
      {weeks.map((week) => (
        <View key={week[0]} style={styles.week}>
          {week.map((cell) => {
            const bookings = amount(cell);
            const isOff = onlyFuture && cell < today;
            const isChosen = cell === day;
            return (
              <Pressable
                key={cell}
                accessibilityRole="button"
                accessibilityLabel={`${longDay(cell)}${bookings ? `, ${bookings} ${bookings === 1 ? "booking" : "bookings"}` : ""}`}
                accessibilityState={{ selected: isChosen, disabled: isOff }}
                disabled={isOff}
                onPress={() => onDay(cell)}
                style={styles.cell}
              >
                <View style={[styles.round, cell === today && styles.today, isChosen && styles.chosen]}>
                  <Text style={[styles.number, (isOff || !cell.startsWith(month)) && styles.faint, isChosen && styles.chosenText]}>
                    {Number(cell.slice(8))}
                  </Text>
                </View>
                <View style={styles.dots}>
                  {Array.from({ length: Math.min(3, bookings) }, (_, index) => <View key={index} style={styles.dot} />)}
                </View>
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

/* A date field that opens the month below it. */
export function DayField({ label, day, onDay, canClear = false }: { label: string; day: string; onDay: (day: string) => void; canClear?: boolean }) {
  const [isOpen, setOpen] = useState(false);
  const [month, setMonth] = useState((day || indiaDay()).slice(0, 7));
  return (
    <View style={{ gap: 8 }}>
      <Text style={styles.label}>{label}</Text>
      <Button kind="light" icon="calendar-outline" label={day ? longDay(day) : "Choose a day"} onPress={() => setOpen(!isOpen)} />
      {isOpen && (
        <View style={styles.open}>
          <MonthHead month={month} onMonth={setMonth} />
          <Month month={month} day={day} onlyFuture onDay={(chosen) => { onDay(chosen); setOpen(false); }} />
          {canClear && day !== "" && <Button kind="light" label="No date" onPress={() => { onDay(""); setOpen(false); }} />}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "center", gap: 8 },
  name: { flex: 1, fontSize: 20, fontWeight: "800", color: color.ink },
  arrow: { width: 44, height: 44, alignItems: "center", justifyContent: "center", borderRadius: 12, borderWidth: 1, borderColor: color.line, backgroundColor: color.card },
  arrowText: { fontSize: 26, lineHeight: 30, color: color.ink },
  week: { flexDirection: "row" },
  weekday: { flex: 1, paddingVertical: 8, textAlign: "center", fontSize: 13, color: color.muted },
  cell: { flex: 1, height: 52, alignItems: "center" },
  round: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center" },
  today: { borderWidth: 2, borderColor: color.coral },
  chosen: { backgroundColor: color.ink, borderColor: color.ink },
  number: { fontSize: 16, color: color.ink },
  chosenText: { color: "#fff", fontWeight: "700" },
  faint: { color: "#a3a298" },
  dots: { flexDirection: "row", gap: 3, marginTop: 3 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: "#c9422e" },
  label: { fontSize: 15, fontWeight: "600", color: color.ink },
  open: { gap: 6, padding: 10, borderRadius: 14, backgroundColor: color.card, borderWidth: 1, borderColor: color.line },
});
