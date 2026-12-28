import { useRouter } from "expo-router";
import { useCallback } from "react";
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";

import { api, type Appointment, type EnquiryPage } from "../../api";
import { clock, indiaDay, longDay, nearDay, timeAgo } from "../../dates";
import { useStudio } from "../../session";
import { color } from "../../theme";
import { Loading, Notice, Problem, Row, Title, useLive } from "../../ui";

const DAYS = 7;

async function readToday() {
  const [calendar, chats, page] = await Promise.all([
    api<{ appointments: Appointment[] }>(`/calendar?from=${indiaDay()}&days=${DAYS}`),
    api<{ unread: number }>("/chats/unread"),
    api<EnquiryPage>("/enquiries?status=new"),
  ]);
  return { bookings: calendar.appointments, unread: chats.unread, waiting: page.enquiries, counts: page.counts, due: page.dueCount };
}

/* What the artist should do first. */
export default function Today() {
  const router = useRouter();
  const studio = useStudio();
  const { data, error, isPulling, load, pull } = useLive(useCallback(readToday, []), 15);
  if (!data) return error ? <Problem text={error} onRetry={load} /> : <Loading />;

  const today = indiaDay();
  const now = data.bookings.filter((item) => indiaDay(item.startsAt) <= today);
  const next = data.bookings.filter((item) => indiaDay(item.startsAt) > today);
  return (
    <ScrollView contentContainerStyle={styles.page} refreshControl={<RefreshControl refreshing={isPulling} onRefresh={pull} tintColor={color.coral} />}>
      <View>
        <Text style={styles.day}>{longDay(today)}</Text>
        <Text style={styles.studio}>{studio.name}</Text>
      </View>
      <Notice text={error} />
      <View style={styles.numbers}>
        <Amount amount={data.counts.new ?? 0} label="new" onPress={() => router.navigate("/enquiries?status=new")} />
        <Amount amount={data.due} label="to follow up" onPress={() => router.navigate("/enquiries?status=due")} />
        <Amount amount={data.unread} label="unread" onPress={() => router.navigate("/inbox")} />
      </View>

      <Title>Today’s tattoos</Title>
      {now.length === 0 && <Text style={styles.empty}>No bookings today.</Text>}
      {now.map((item) => <Booking key={item.enquiryId} item={item} />)}

      {data.waiting.length > 0 && <Title>Waiting for your answer</Title>}
      {data.waiting.slice(0, 5).map((row) => (
        <Row key={row.id} title={row.clientName} text={row.idea} detail={row.budget} side={<Text style={styles.ago}>{timeAgo(row.createdAt)}</Text>} onPress={() => router.push(`/enquiry/${row.id}`)} />
      ))}

      <Title>Next 7 days</Title>
      {next.length === 0 && <Text style={styles.empty}>Nothing booked yet.</Text>}
      {next.map((item) => <Booking key={item.enquiryId} item={item} withDay />)}
    </ScrollView>
  );
}

function Booking({ item, withDay = false }: { item: Appointment; withDay?: boolean }) {
  const router = useRouter();
  return (
    <Row
      title={item.clientName}
      text={item.idea}
      detail={[withDay && nearDay(indiaDay(item.startsAt)), `${clock(item.startsAt)} to ${clock(item.endsAt)}`].filter(Boolean).join(", ")}
      side={item.isDone ? <Text style={styles.ago}>Done</Text> : undefined}
      onPress={() => router.push(`/enquiry/${item.enquiryId}`)}
    />
  );
}

function Amount({ amount, label, onPress }: { amount: number; label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${amount} ${label}`} onPress={onPress} style={[styles.number, amount > 0 && styles.todo]}>
      <Text style={styles.amount}>{amount}</Text>
      <Text style={styles.label}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  page: { padding: 16, gap: 12, width: "100%", maxWidth: 640, alignSelf: "center" },
  day: { fontSize: 20, fontWeight: "800", color: color.ink },
  studio: { fontSize: 16, color: color.muted },
  numbers: { flexDirection: "row", gap: 10 },
  number: { flex: 1, padding: 14, borderRadius: 16, backgroundColor: color.card, borderWidth: 1, borderColor: color.line },
  todo: { backgroundColor: color.peach, borderColor: color.peach },
  amount: { fontSize: 28, fontWeight: "800", color: color.ink },
  label: { fontSize: 14, color: color.ink },
  empty: { fontSize: 15, color: color.muted },
  ago: { fontSize: 14, color: color.muted },
});
