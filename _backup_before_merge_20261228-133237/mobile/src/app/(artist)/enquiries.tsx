import Ionicons from "@expo/vector-icons/Ionicons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { FlatList, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";

import { api, rupees, STATUS_LABELS, type EnquiryPage, type EnquiryRow, type Status } from "../../api";
import { timeAgo } from "../../dates";
import { color } from "../../theme";
import { Badge, Chip, Loading, Notice, Problem, Row, Unread, useLive, useWork } from "../../ui";

const ORDER: Status[] = ["new", "quoted", "booked", "completed", "declined"];

/* Keeps older rows, with the newest version of each. */
const merge = (older: EnquiryRow[], fresh: EnquiryRow[]) =>
  [...new Map([...older, ...fresh].map((row) => [row.id, row])).values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

export default function Enquiries() {
  const router = useRouter();
  const { status = "" } = useLocalSearchParams<{ status?: string }>();
  const query = status ? `status=${status}` : "";
  const { data, error, isPulling, load, pull } = useLive(useCallback(() => api<EnquiryPage>(`/enquiries?${query}`), [query]), 15);
  const [more, setMore] = useState<{ rows: EnquiryRow[]; hasMore: boolean }>();
  const { busy, error: moreError, run } = useWork();
  useEffect(() => setMore(undefined), [query]);

  const counts = data?.counts ?? {};
  const total = ORDER.reduce((sum, name) => sum + (counts[name] ?? 0), 0);
  const filters: [string, string, number][] = [
    ["", "All", total],
    ["due", "Follow up", data?.dueCount ?? 0],
    ...ORDER.map((name): [string, string, number] => [name, STATUS_LABELS[name], counts[name] ?? 0]),
  ];
  // Rows from further down stay only below the newest ones, which can change.
  const oldest = data?.enquiries.at(-1)?.createdAt ?? "";
  const rows = data ? merge((more?.rows ?? []).filter((row) => row.createdAt < oldest), data.enquiries) : [];
  const hasMore = more ? more.hasMore : data?.hasMore;

  const loadMore = () => {
    const last = rows.at(-1);
    if (!hasMore || !last) return;
    void run("more", async () => {
      const older = await api<EnquiryPage>(`/enquiries?${query}&before=${encodeURIComponent(last.createdAt)}`);
      setMore((old) => ({ rows: merge(old?.rows ?? [], older.enquiries), hasMore: older.hasMore }));
    });
  };

  return (
    <View style={{ flex: 1 }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.strip} contentContainerStyle={styles.filters}>
        {filters.map(([value, label, amount]) => (
          <Chip key={value} label={data ? `${label} ${amount}` : label} chosen={status === value} onPress={() => router.setParams({ status: value || undefined })} />
        ))}
      </ScrollView>
      {!data ? (error ? <Problem text={error} onRetry={load} /> : <Loading />) : (
        <FlatList
          data={rows}
          keyExtractor={(row) => row.id}
          contentContainerStyle={styles.list}
          refreshControl={<RefreshControl refreshing={isPulling} onRefresh={pull} tintColor={color.coral} />}
          ListHeaderComponent={error || moreError ? <Notice text={error || moreError} /> : undefined}
          ListEmptyComponent={<Text style={styles.empty}>{total ? "Nobody here." : "No requests yet. Share the link to your page: it’s under My page."}</Text>}
          ListFooterComponent={busy ? <Loading /> : undefined}
          onEndReached={loadMore}
          renderItem={({ item: row }) => (
            <Row
              title={row.clientName}
              text={row.idea}
              detail={row.pricePaise ? rupees(row.pricePaise) : row.budget}
              onPress={() => router.push(`/enquiry/${row.id}`)}
              side={
                <>
                  <Badge status={row.status} />
                  {row.unread > 0 ? <Unread amount={row.unread} /> : row.isDue ? <Ionicons name="notifications" accessibilityLabel="Follow up" size={17} color="#c9422e" /> : null}
                  <Text style={styles.ago}>{timeAgo(row.createdAt)}</Text>
                </>
              }
            />
          )}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  strip: { flexGrow: 0 },
  filters: { gap: 8, paddingHorizontal: 16, paddingBottom: 10 },
  list: { padding: 16, paddingTop: 4, gap: 10, width: "100%", maxWidth: 640, alignSelf: "center" },
  empty: { padding: 28, textAlign: "center", fontSize: 16, lineHeight: 23, color: color.muted },
  ago: { fontSize: 13, color: color.muted },
});
