import { Stack, useLocalSearchParams } from "expo-router";
import { useCallback } from "react";
import { Image, ScrollView, StyleSheet, Text, View } from "react-native";

import { api, photoUrl, rupees, type ArtistPage } from "../../api";
import { color } from "../../theme";
import { Loading, Problem, Tags, useLoad } from "../../ui";

export default function Artist() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const { data: artist, error, load } = useLoad(
    useCallback(() => api<ArtistPage>(`/book/${encodeURIComponent(slug)}`), [slug]),
  );

  if (error) return <Problem text={error} onRetry={load} />;
  if (!artist) return <Loading />;
  const facts = [
    artist.startingPricePaise && ["Prices", `From ${rupees(artist.startingPricePaise)}`],
    artist.startedYear && ["Tattooing since", String(artist.startedYear)],
    artist.hours && ["Open", artist.hours],
  ].filter((fact) => Array.isArray(fact));
  return (
    <ScrollView contentContainerStyle={styles.page}>
      <Stack.Screen options={{ title: artist.name }} />
      <View style={styles.head}>
        {artist.profilePhotoId ? (
          <Image source={{ uri: photoUrl(artist.slug, artist.profilePhotoId) }} style={styles.face} />
        ) : (
          <View style={[styles.face, styles.letter]}><Text style={styles.letterText}>{artist.name[0]}</Text></View>
        )}
        <View style={styles.names}>
          <Text accessibilityRole="header" style={styles.name}>{artist.name}</Text>
          <Text style={styles.city}>{artist.city}</Text>
        </View>
      </View>
      {artist.bio !== "" && <Text style={styles.bio}>{artist.bio}</Text>}
      <Tags all={artist.styles} />
      {facts.length > 0 && (
        <View style={styles.facts}>
          {facts.map(([label, value]) => (
            <Text key={label} style={styles.fact}><Text style={styles.strong}>{label}: </Text>{value}</Text>
          ))}
        </View>
      )}
      <Text accessibilityRole="header" style={styles.title}>Work</Text>
      <View style={styles.grid}>
        {artist.photos.map((photo) => (
          <View key={photo.id} style={styles.cell}>
            <Image
              accessible
              accessibilityLabel={photo.title || `${photo.style} tattoo`.trim()}
              source={{ uri: photoUrl(artist.slug, photo.id) }}
              style={styles.photo}
            />
            {photo.title !== "" && <Text numberOfLines={1} style={styles.caption}>{photo.title}</Text>}
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { padding: 18, gap: 16, width: "100%", maxWidth: 640, alignSelf: "center" },
  head: { flexDirection: "row", alignItems: "center", gap: 14 },
  face: { width: 72, height: 72, borderRadius: 36, backgroundColor: color.peach },
  letter: { alignItems: "center", justifyContent: "center" },
  letterText: { fontSize: 30, fontWeight: "800", color: color.ink },
  names: { flex: 1 },
  name: { fontSize: 25, fontWeight: "800", color: color.ink },
  city: { fontSize: 16, color: color.muted },
  bio: { fontSize: 16, lineHeight: 24, color: color.ink },
  facts: { gap: 6, padding: 14, borderRadius: 14, backgroundColor: color.card, borderWidth: 1, borderColor: color.line },
  fact: { fontSize: 15, lineHeight: 21, color: color.ink },
  strong: { fontWeight: "700" },
  title: { fontSize: 19, fontWeight: "800", color: color.ink },
  grid: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: 10 },
  cell: { width: "48.5%", gap: 4 },
  photo: { width: "100%", aspectRatio: 1, borderRadius: 12, backgroundColor: color.line },
  caption: { fontSize: 14, color: color.muted },
});
