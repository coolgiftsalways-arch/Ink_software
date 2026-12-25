import Ionicons from "@expo/vector-icons/Ionicons";
import { useCallback, useEffect, useRef, useState, type ComponentProps } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View, type TextInputProps } from "react-native";

import { color } from "./theme";

export type IconName = ComponentProps<typeof Ionicons>["name"];

export function Button({
  label,
  icon,
  kind = "coral",
  busy = false,
  onPress,
}: {
  label: string;
  icon?: IconName;
  kind?: "coral" | "light";
  busy?: boolean;
  onPress: () => void;
}) {
  const front = kind === "coral" ? "#fff" : color.ink;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ busy, disabled: busy }}
      disabled={busy}
      onPress={onPress}
      style={({ pressed }) => [styles.button, kind === "light" && styles.light, (pressed || busy) && styles.pressed]}
    >
      {busy ? <ActivityIndicator color={front} /> : icon && <Ionicons name={icon} size={19} color={front} />}
      <Text style={[styles.buttonText, { color: front }]}>{label}</Text>
    </Pressable>
  );
}

export function Field({ label, ...input }: { label: string } & TextInputProps) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput accessibilityLabel={label} placeholderTextColor="#8b8d92" style={styles.input} {...input} />
    </View>
  );
}

export function Notice({ text, good = false }: { text: string; good?: boolean }) {
  if (!text) return null;
  return (
    <Text accessibilityRole="alert" style={[styles.notice, good && styles.good]}>
      {text}
    </Text>
  );
}

export function Tags({ all }: { all: string[] }) {
  return (
    <View style={styles.tags}>
      {all.map((tag) => <Text key={tag} style={styles.tag}>{tag}</Text>)}
    </View>
  );
}

export function Loading() {
  return <ActivityIndicator accessibilityLabel="Loading" color={color.coral} size="large" style={styles.loading} />;
}

export function Problem({ text, onRetry }: { text: string; onRetry: () => void }) {
  return (
    <View style={styles.problem}>
      <Notice text={text} />
      <Button label="Try again" kind="light" icon="refresh" onPress={onRetry} />
    </View>
  );
}

/* Loads something, and can load it again. An answer that arrives too late,
   after a newer question, is ignored. */
export function useLoad<T>(work: () => Promise<T>) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const latest = useRef(0);

  const load = useCallback(async () => {
    const mine = ++latest.current;
    setIsLoading(true);
    setError("");
    try {
      const fresh = await work();
      if (mine === latest.current) setData(fresh);
    } catch (loadError) {
      if (mine === latest.current) setError((loadError as Error).message);
    }
    if (mine === latest.current) setIsLoading(false);
  }, [work]);

  useEffect(() => {
    void load();
    return () => void latest.current++;
  }, [load]);

  return { data, setData, error, isLoading, load };
}

const styles = StyleSheet.create({
  button: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, minHeight: 48, paddingHorizontal: 18, borderRadius: 12, backgroundColor: "#c9422e" },
  light: { backgroundColor: color.card, borderWidth: 1, borderColor: color.line },
  pressed: { opacity: 0.65 },
  buttonText: { fontSize: 16, fontWeight: "700" },
  field: { gap: 6 },
  label: { fontSize: 15, fontWeight: "600", color: color.ink },
  input: { minHeight: 48, paddingHorizontal: 14, fontSize: 16, color: color.ink, backgroundColor: color.card, borderWidth: 1, borderColor: "#a9a69c", borderRadius: 12 },
  notice: { padding: 13, borderRadius: 12, overflow: "hidden", fontSize: 15, lineHeight: 21, color: color.red, backgroundColor: "#f8ddd8" },
  good: { color: color.green, backgroundColor: color.mint },
  tags: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  tag: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 99, overflow: "hidden", fontSize: 13, color: color.ink, backgroundColor: "#ebe7db" },
  loading: { padding: 48 },
  problem: { gap: 12, padding: 20 },
});
