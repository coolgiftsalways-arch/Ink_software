import { Link } from "expo-router";
import { useCallback } from "react";
import { FlatList, Image, Pressable, RefreshControl, StyleSheet, Text, View } from "react-native";

import { api, photoUrl, rupees, type ArtistCard } from "../../api";
import { color } from "../../theme";
import { Loading, Problem, Tags, useLoad } from "../../ui";

export default function Artists() {
  const { data, error, isLoading, load } = useLoad(
    useCallback(async () => (await api<{ artists: ArtistCard[] }>("/artists")).artists, []),
  );

  if (error && !data) return <Problem text={error} onRetry={load} />;
  if (!data) return <Loading />;
  return (
    <FlatList
      data={data}
      keyExtractor={(artist) => artist.slug}
      contentContainerStyle={styles.list}
      refreshControl={<RefreshControl refreshing={isLoading} onRefresh={load} tintColor={color.coral} />}
      ListEmptyComponent={<Text style={styles.empty}>No artist shows their work yet. Add a photo in My studio.</Text>}
      renderItem={({ item }) => <Card artist={item} />}
    />
  );
}

function Card({ artist }: { artist: ArtistCard }) {
  return (
    <Link href={{ pathname: "/artist/[slug]", params: { slug: artist.slug } }} asChild>
      <Pressable accessibilityRole="link" accessibilityLabel={`${artist.name}, ${artist.city}`} style={styles.card}>
        <Image source={{ uri: photoUrl(artist.slug, artist.coverId) }} style={styles.cover} />
        <View style={styles.text}>
          <Text style={styles.name}>{artist.name}</Text>
          <Text style={styles.place}>
            {[artist.city, artist.startingPricePaise && `from ${rupees(artist.startingPricePaise)}`].filter(Boolean).join(", ")}
          </Text>
          <Tags all={artist.styles.slice(0, 3)} />
        </View>
      </Pressable>
    </Link>
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, gap: 14, width: "100%", maxWidth: 640, alignSelf: "center" },
  empty: { padding: 32, textAlign: "center", fontSize: 16, lineHeight: 23, color: color.muted },
  card: { overflow: "hidden", backgroundColor: color.card, borderWidth: 1, borderColor: color.line, borderRadius: 16 },
  cover: { width: "100%", aspectRatio: 1.7, backgroundColor: color.line },
  text: { padding: 14, gap: 6 },
  name: { fontSize: 19, fontWeight: "800", color: color.ink },
  place: { fontSize: 15, color: color.muted },
});
