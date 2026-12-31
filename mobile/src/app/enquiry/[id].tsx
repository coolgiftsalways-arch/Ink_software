import { useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { Image, KeyboardAvoidingView, Linking, ScrollView, StyleSheet, Text, View } from "react-native";
import { useHeaderHeight } from "expo-router/react-navigation";

import { api, photoUrl, rupees, type Enquiry, type Status } from "../../api";
import { BookingForm } from "../../artist/BookingForm";
import { hello, QuoteForm } from "../../artist/QuoteForm";
import { clock, indiaDay, longDay } from "../../dates";
import { useStudio } from "../../session";
import { color } from "../../theme";
import { Badge, Button, Card, confirm, Loading, Notice, Problem, Title, Unread, useLive, useWork, whatsApp } from "../../ui";

const ROOM_LABELS = {
  none: "Chat with the client and show the design on their own skin.",
  design: "Your design is waiting for their answer.",
  change: "The client wants a change.",
  approved: "The client approved the design.",
};
const DEPOSIT_LABELS = { asked: "Waiting for the deposit", paid: "They say they paid. Check the deposit", received: "Deposit received", refunded: "You sent the deposit back" };

export default function EnquiryScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const studio = useStudio();
  const headerHeight = useHeaderHeight();
  const [form, setForm] = useState<"quote" | "booking">();
  const { data: enquiry, error, load, show } = useLive(
    useCallback(async () => (await api<{ enquiry: Enquiry }>(`/enquiries/${id}`)).enquiry, [id]),
    15,
  );
  const work = useWork();
  if (!enquiry) return error ? <Problem text={error} onRetry={load} /> : <Loading />;

  const { status, clientPhone, startsAt, endsAt, design, deposit } = enquiry;
  const quote = enquiry.quotes[0];
  const hi = hello(enquiry.clientName, studio.name);
  const change = (to: Status) =>
    void work.run(to, async () => show((await api<{ enquiry: Enquiry }>(`/enquiries/${id}`, "PATCH", { status: to })).enquiry));
  const forms = {
    enquiry,
    onCancel: () => setForm(undefined),
    onSaved: (fresh: Enquiry) => {
      setForm(undefined);
      show(fresh);
    },
  };
  const isFollowUp = status === "quoted" && enquiry.isDue && design !== "approved";
  const message =
    status === "new" ? `${hi} Thanks for your tattoo request!`
    : isFollowUp ? `${hi} Did you get a chance to look at my quote of ${rupees(quote?.amountPaise ?? 0)}? Would you like to book it?`
    : status === "quoted" && quote ? quote.message
    : status === "booked" && startsAt ? `${hi} Your tattoo is booked for ${longDay(indiaDay(startsAt))} at ${clock(startsAt)}.`
    : hi;
  const details: [string, string][] = [
    ["Idea", enquiry.idea],
    ["Placement", enquiry.placement],
    ["Size", enquiry.size],
    ["Budget", enquiry.budget],
    ["Preferred date", enquiry.preferredDate ? longDay(enquiry.preferredDate) : "Any day"],
    ["Phone", `+${clientPhone}`],
  ];

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding" keyboardVerticalOffset={headerHeight}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.page}>
        <View style={styles.head}>
          <Text accessibilityRole="header" style={styles.name}>{enquiry.clientName}</Text>
          <Badge status={status} />
        </View>
        <Notice text={error || work.error} />
        {form === "quote" && <QuoteForm {...forms} />}
        {form === "booking" && <BookingForm {...forms} />}
        {!form && (
          <>
            {startsAt && endsAt && (
              <Card>
                <Text style={styles.big}>{longDay(indiaDay(startsAt))}</Text>
                <Text style={styles.text}>{clock(startsAt)} to {clock(endsAt)}</Text>
              </Card>
            )}
            {quote && status !== "new" && !startsAt && (
              <Card>
                <Text style={styles.big}>{rupees(quote.amountPaise)}</Text>
                <Text style={styles.text}>
                  {design === "approved" ? "They approved the design. Choose the date together."
                    : isFollowUp ? "No booking yet. It’s time to follow up."
                    : enquiry.followUpOn ? `You’ll be reminded on ${longDay(enquiry.followUpOn)}.`
                    : "No follow-up planned."}
                </Text>
              </Card>
            )}
            {status === "new" && <Button label="Make a quote" icon="pricetag-outline" onPress={() => setForm("quote")} />}
            {status === "quoted" && <Button label="Book a date" icon="calendar" onPress={() => setForm("booking")} />}
            {status === "booked" && startsAt && Date.parse(startsAt) <= Date.now() && (
              <Button label="Tattoo done" icon="checkmark" busy={work.busy === "completed"} onPress={() => change("completed")} />
            )}
            <View style={styles.pair}>
              <View style={styles.half}><Button label={isFollowUp ? "Follow up" : status === "quoted" ? "Send quote" : "WhatsApp"} kind="light" icon="logo-whatsapp" onPress={() => whatsApp(clientPhone, message)} /></View>
              <View style={styles.half}><Button label="Call" kind="light" icon="call" onPress={() => void Linking.openURL(`tel:+${clientPhone}`)} /></View>
            </View>
            {isFollowUp && (
              <Button
                label="I’ve messaged them"
                kind="light"
                busy={work.busy === "followed"}
                onPress={() => void work.run("followed", async () => show((await api<{ enquiry: Enquiry }>(`/enquiries/${id}/followed-up`, "POST")).enquiry))}
              />
            )}
            {status === "quoted" && <Button label="Change quote" kind="light" onPress={() => setForm("quote")} />}
            {status === "booked" && <Button label={startsAt ? "Change date" : "Choose the date"} kind="light" onPress={() => setForm("booking")} />}

            <Card>
              <View style={styles.head}><Title>Design Room</Title><Unread amount={enquiry.unread} /></View>
              <Text style={styles.text}>
                {ROOM_LABELS[design ?? "none"]}
                {deposit && deposit.state !== "waived" ? ` ${DEPOSIT_LABELS[deposit.state]} (${rupees(deposit.amountPaise)}).` : ""}
              </Text>
              <Button label="Chat and designs" kind="light" icon="chatbubbles" onPress={() => router.push(`/chat/${id}`)} />
            </Card>
          </>
        )}
        <Card>
          {enquiry.photoId && (
            <View style={styles.like}>
              <Image source={{ uri: photoUrl(studio.slug, enquiry.photoId) }} style={styles.photo} accessibilityLabel={enquiry.photoTitle || "Your work"} />
              <Text style={[styles.text, { flex: 1 }]}>Wants something like this{enquiry.photoTitle ? `: ${enquiry.photoTitle}` : ""}</Text>
            </View>
          )}
          {details.map(([label, value]) => (
            <View key={label}>
              <Text style={styles.label}>{label}</Text>
              <Text selectable style={styles.value}>{value}</Text>
            </View>
          ))}
        </Card>
        {!form && (status === "new" || status === "quoted") && <Button label="Decline" kind="light" busy={work.busy === "declined"} onPress={() => confirm("Decline this request?", "Decline", () => change("declined"))} />}
        {!form && status === "booked" && (
          <Button label="Cancel this booking" kind="light" busy={work.busy === "quoted"} onPress={() => confirm("Cancel this booking? The client is not told automatically, so please message them.", "Cancel it", () => change("quoted"))} />
        )}
        {status === "completed" && <Button label="Move back to Booked" kind="light" busy={work.busy === "booked"} onPress={() => change("booked")} />}
        {status === "declined" && <Button label={quote ? "Move back to Quoted" : "Move back to New"} kind="light" busy={work.busy !== ""} onPress={() => change(quote ? "quoted" : "new")} />}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  page: { padding: 16, paddingBottom: 40, gap: 12, width: "100%", maxWidth: 600, alignSelf: "center" },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  name: { flex: 1, fontSize: 24, fontWeight: "800", color: color.ink },
  big: { fontSize: 20, fontWeight: "800", color: color.ink },
  text: { fontSize: 15, lineHeight: 22, color: color.muted },
  pair: { flexDirection: "row", gap: 10 },
  half: { flex: 1 },
  like: { flexDirection: "row", alignItems: "center", gap: 12 },
  photo: { width: 72, height: 72, borderRadius: 10, backgroundColor: color.line },
  label: { fontSize: 14, color: color.muted },
  value: { fontSize: 16, lineHeight: 23, color: color.ink },
});
