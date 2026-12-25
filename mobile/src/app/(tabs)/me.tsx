import { useCallback, useState } from "react";
import { Image, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from "react-native";

import { api, photoUrl, type Photo, type Studio } from "../../api";
import { pickPhoto, prepare } from "../../photos";
import { useSession } from "../../session";
import { color } from "../../theme";
import { Button, Field, Loading, Notice, Problem, useLoad } from "../../ui";

export default function Me() {
  const { studio, isLoading, problem, retry } = useSession();
  if (isLoading) return <Loading />;
  if (problem) return <Problem text={problem} onRetry={retry} />;
  return studio ? <MyWork studio={studio} /> : <LogIn />;
}

function LogIn() {
  const { logIn } = useSession();
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await logIn(phone, password);
    } catch (loginError) {
      setError((loginError as Error).message);
    }
    setBusy(false);
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.page}>
        <Text style={styles.lead}>For tattoo artists. Use the same mobile number and password as on the website.</Text>
        <Field label="Mobile number" value={phone} onChangeText={setPhone} keyboardType="phone-pad" autoComplete="tel" textContentType="telephoneNumber" placeholder="98765 43210" />
        <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" autoComplete="current-password" textContentType="password" returnKeyType="go" onSubmitEditing={submit} />
        <Notice text={error} />
        <Button label="Log in" busy={busy} onPress={submit} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function MyWork({ studio }: { studio: Studio }) {
  const { logOut } = useSession();
  const { data: photos, setData, error, load } = useLoad(
    useCallback(async () => (await api<{ photos: Photo[] }>("/portfolio")).photos, []),
  );
  const [busy, setBusy] = useState("");
  const [note, setNote] = useState({ text: "", good: false });

  async function add(from: "gallery" | "camera") {
    setNote({ text: "", good: false });
    try {
      const photo = await pickPhoto(from);
      if (!photo) return;
      setBusy(from);
      const files = await prepare(photo);
      const fresh = await api<{ photos: Photo[] }>("/portfolio/photos", "POST", { kind: "work", ...files });
      setData(fresh.photos);
      setNote({ text: "Photo added. It’s on your website too.", good: true });
    } catch (addError) {
      setNote({ text: (addError as Error).message, good: false });
    }
    setBusy("");
  }

  return (
    <ScrollView contentContainerStyle={styles.page}>
      <View>
        <Text accessibilityRole="header" style={styles.name}>{studio.name}</Text>
        <Text style={styles.lead}>{studio.city}</Text>
      </View>
      <Text style={styles.lead}>Add photos of tattoos you made, if your client agreed. Everybody can see them.</Text>
      <Button label="Take a photo" icon="camera" busy={busy === "camera"} onPress={() => add("camera")} />
      <Button label="Choose from gallery" icon="images" kind="light" busy={busy === "gallery"} onPress={() => add("gallery")} />
      <Notice text={note.text} good={note.good} />
      {error ? <Problem text={error} onRetry={load} /> : !photos ? <Loading /> : (
        <View style={styles.grid}>
          {photos.map((photo) => (
            <Image key={photo.id} accessible accessibilityLabel={photo.title || "Tattoo photo"} source={{ uri: photoUrl(studio.slug, photo.id) }} style={styles.photo} />
          ))}
        </View>
      )}
      <Button label="Log out" kind="light" icon="log-out-outline" onPress={() => void logOut()} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { padding: 18, gap: 14, width: "100%", maxWidth: 560, alignSelf: "center" },
  lead: { fontSize: 16, lineHeight: 23, color: color.muted },
  name: { fontSize: 25, fontWeight: "800", color: color.ink },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  photo: { width: "31.5%", aspectRatio: 1, borderRadius: 10, backgroundColor: color.line },
});
