import { useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, Text } from "react-native";

import { api, type Appointment } from "../../api";
import { Month, MonthHead } from "../../artist/Month";
import { clock, firstCell, indiaDay, nearDay } from "../../dates";
import { color } from "../../theme";
import { Notice, Row, Title, useLive } from "../../ui";

export default function Calendar() {
  const router = useRouter();
  const [day, setDay] = useState(indiaDay());
  const month = day.slice(0, 7);
  const start = firstCell(month);
  const { data, error, isPulling, pull } = useLive(
    useCallback(async () => (await api<{ appointments: Appointment[] }>(`/calendar?from=${start}&days=42`)).appointments, [start]),
    30,
  );
  const on = (cell: string) => (data ?? []).filter((item) => indiaDay(item.startsAt) === cell);
  const goMonth = (next: string) => setDay(next === indiaDay().slice(0, 7) ? indiaDay() : `${next}-01`);
  return (
    <ScrollView contentContainerStyle={styles.page} refreshControl={<RefreshControl refreshing={isPulling} onRefresh={pull} tintColor={color.coral} />}>
      <MonthHead month={month} onMonth={goMonth} />
      <Month month={month} day={day} amount={(cell) => on(cell).length} onDay={setDay} />
      <Title>{nearDay(day)}</Title>
      <Notice text={error} />
      {data && !on(day).length && <Text style={styles.empty}>No bookings on this day.</Text>}
      {on(day).map((item) => (
        <Row
          key={item.enquiryId}
          title={item.clientName}
          text={item.idea}
          detail={`${clock(item.startsAt)} to ${clock(item.endsAt)}, ${item.isDone ? "completed" : item.placement}`}
          onPress={() => router.push(`/enquiry/${item.enquiryId}`)}
        />
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { padding: 16, gap: 12, width: "100%", maxWidth: 560, alignSelf: "center" },
  empty: { fontSize: 15, color: color.muted },
});
