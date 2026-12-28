import { useCallback, useState } from "react";
import { Image, KeyboardAvoidingView, Linking, Pressable, ScrollView, Share, StyleSheet, Text, View } from "react-native";

import { api, photoUrl, SERVER, type Portfolio } from "../../api";
import { readAmount } from "../../artist/QuoteForm";
import { pickPhoto, prepare } from "../../photos";
import { useSession, useStudio } from "../../session";
import { color } from "../../theme";
import { Button, Card, Choices, confirm, Field, Loading, Notice, Problem, Title, useLoad, useWork } from "../../ui";

/* The page that customers see. */
export default function MyPage() {
  const studio = useStudio();
  const { logOut } = useSession();
  const { data, setData, error, load } = useLoad(useCallback(() => api<Portfolio>("/portfolio"), []));
  const work = useWork();
  const [note, setNote] = useState("");
  const link = `${SERVER}/book/${studio.slug}`;

  const change = (name: string, done: string, job: () => Promise<Portfolio | null>) => {
    setNote("");
    void work.run(name, async () => {
      const fresh = await job();
      if (!fresh) return; // They changed their mind
      setData(fresh);
      setNote(done);
    });
  };
  const add = (from: "gallery" | "camera", kind: "work" | "profile") =>
    change(`${kind} ${from}`, "Photo added. It’s on your page now.", async () => {
      const photo = await pickPhoto(from);
      return photo && api<Portfolio>("/portfolio/photos", "POST", { ...(await prepare(photo)), kind });
    });
  const remove = (id: string) =>
    confirm("Delete this photo from your page?", "Delete", () =>
      change("delete", "Photo deleted.", () => api<Portfolio>(`/portfolio/photos/${id}`, "DELETE")),
    );

  if (!data) return error ? <Problem text={error} onRetry={load} /> : <Loading />;
  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.page}>
        <View style={styles.head}>
          {data.profilePhotoId ? (
            <Image source={{ uri: photoUrl(studio.slug, data.profilePhotoId) }} style={styles.face} />
          ) : (
            <View style={[styles.face, styles.letter]}><Text style={styles.letterText}>{studio.name[0]}</Text></View>
          )}
          <View style={{ flex: 1, gap: 4 }}>
            <Text accessibilityRole="header" style={styles.name}>{studio.name}</Text>
            <Text style={styles.city}>{studio.city}</Text>
          </View>
        </View>
        <Button label={data.profilePhotoId ? "Change profile photo" : "Add a profile photo"} kind="light" icon="person-circle-outline" busy={work.busy === "profile gallery"} onPress={() => add("gallery", "profile")} />
        <Button label="Share my page" icon="share-social-outline" onPress={() => void Share.share({ message: link }).catch(() => Linking.openURL(link))} />

        <Title>{`Your work (${data.photos.length})`}</Title>
        <Text style={styles.text}>Add tattoos you made, if your client agreed. Everybody can see them. Tap a photo to delete it.</Text>
        <View style={styles.pair}>
          <View style={styles.half}><Button label="Camera" kind="light" icon="camera" busy={work.busy === "work camera"} onPress={() => add("camera", "work")} /></View>
          <View style={styles.half}><Button label="Gallery" kind="light" icon="images" busy={work.busy === "work gallery"} onPress={() => add("gallery", "work")} /></View>
        </View>
        <Notice text={work.error || note} good={!work.error} />
        <View style={styles.grid}>
          {data.photos.map((photo) => (
            <Pressable key={photo.id} accessibilityRole="button" accessibilityLabel={`Delete ${photo.title || "photo"}`} onPress={() => remove(photo.id)} style={styles.cell}>
              <Image source={{ uri: photoUrl(studio.slug, photo.id) }} style={styles.photo} />
            </Pressable>
          ))}
        </View>
        <Details portfolio={data} onSaved={setData} />
        <Button label="Log out" kind="light" icon="log-out-outline" onPress={() => void logOut()} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function Details({ portfolio, onSaved }: { portfolio: Portfolio; onSaved: (portfolio: Portfolio) => void }) {
  const { startedYear, startingPricePaise, ...rest } = portfolio.details;
  const [form, setForm] = useState({
    ...rest, // Questions and the address setting are changed on the website, and stay.
    startedYear: startedYear ? String(startedYear) : "",
    startingPrice: startingPricePaise ? String(startingPricePaise / 100) : "",
  });
  const [isSaved, setSaved] = useState(false);
  const { busy, error, run } = useWork();
  const set = (values: Partial<typeof form>) => {
    setForm((old) => ({ ...old, ...values }));
    setSaved(false);
  };
  const toggle = (style: string) => {
    if (form.styles.includes(style)) set({ styles: form.styles.filter((other) => other !== style) });
    else if (form.styles.length < 8) set({ styles: [...form.styles, style] });
  };
  const save = () =>
    run("save", async () => {
      const body = { ...form, startedYear: form.startedYear ? Number(form.startedYear) : null, startingPrice: form.startingPrice ? readAmount(form.startingPrice) : null };
      onSaved(await api<Portfolio>("/portfolio", "PUT", body));
      setSaved(true);
    });
  return (
    <Card>
      <Title>About you</Title>
      <Field label="Your story" value={form.bio} onChangeText={(bio) => set({ bio })} multiline maxLength={1200} placeholder="What you love to tattoo, and what a client can expect" />
      <Choices label="Your styles (up to 8)" options={portfolio.allStyles.map((style) => [style, style] as const)} isChosen={(style) => form.styles.includes(style)} onChoose={toggle} />
      <Field label="Prices start at ₹" value={form.startingPrice} onChangeText={(startingPrice) => set({ startingPrice })} keyboardType="number-pad" placeholder="3000" />
      <Field label="Tattooing since" value={form.startedYear} onChangeText={(year) => set({ startedYear: year })} keyboardType="number-pad" placeholder="2018" maxLength={4} />
      <Field label="Opening hours" value={form.hours} onChangeText={(hours) => set({ hours })} placeholder="Tuesday to Sunday, 11 am to 8 pm" maxLength={200} />
      <Field label="Instagram" value={form.instagram} onChangeText={(instagram) => set({ instagram })} autoCapitalize="none" placeholder="@yourname" maxLength={120} />
      <Notice text={error || (isSaved ? "Saved. Your page is up to date." : "")} good={!error} />
      <Button label="Save details" busy={busy !== ""} onPress={save} />
    </Card>
  );
}

const styles = StyleSheet.create({
  page: { padding: 16, gap: 14, width: "100%", maxWidth: 600, alignSelf: "center" },
  head: { flexDirection: "row", alignItems: "center", gap: 14 },
  face: { width: 68, height: 68, borderRadius: 34, backgroundColor: color.peach },
  letter: { alignItems: "center", justifyContent: "center" },
  letterText: { fontSize: 28, fontWeight: "800", color: color.ink },
  name: { fontSize: 22, fontWeight: "800", color: color.ink },
  city: { fontSize: 16, color: color.muted },
  text: { fontSize: 15, lineHeight: 22, color: color.muted },
  pair: { flexDirection: "row", gap: 10 },
  half: { flex: 1 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  cell: { width: "31.5%" },
  photo: { width: "100%", aspectRatio: 1, borderRadius: 10, backgroundColor: color.line },
});
