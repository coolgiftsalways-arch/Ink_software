import Ionicons from "@expo/vector-icons/Ionicons";
import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { ActivityIndicator, Alert, AppState, Linking, Platform, Pressable, StyleSheet, Text, TextInput, View, type TextInputProps } from "react-native";

import { STATUS_LABELS, type Status } from "./api";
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
      accessibilityLabel={label}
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
      <TextInput accessibilityLabel={label} placeholderTextColor="#8b8d92" style={[styles.input, input.multiline && styles.lines]} {...input} />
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

/* One choice, or several, from a short list. */
export function Choices<T extends string | number>({
  label,
  options,
  isChosen,
  onChoose,
}: {
  label?: string;
  options: (readonly [T, string])[];
  isChosen: (value: T) => boolean;
  onChoose: (value: T) => void;
}) {
  return (
    <View style={styles.field}>
      {label && <Text style={styles.label}>{label}</Text>}
      <View style={styles.tags} accessibilityLabel={label}>
        {options.map(([value, text]) => (
          <Chip key={value} label={text} chosen={isChosen(value)} onPress={() => onChoose(value)} />
        ))}
      </View>
    </View>
  );
}

export function Chip({ label, chosen, onPress }: { label: string; chosen: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: chosen }}
      onPress={onPress}
      style={[styles.chip, chosen && styles.chosen]}
    >
      <Text style={[styles.chipText, chosen && styles.chosenText]}>{label}</Text>
    </Pressable>
  );
}

export function Card({ children }: { children: ReactNode }) {
  return <View style={styles.card}>{children}</View>;
}

export function Title({ children }: { children: ReactNode }) {
  return <Text accessibilityRole="header" style={styles.title}>{children}</Text>;
}

/* A line that opens another screen. */
export function Row({
  title,
  text,
  detail,
  side,
  onPress,
}: {
  title: string;
  text: string;
  detail?: string;
  side?: ReactNode;
  onPress: () => void;
}) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      <View style={styles.rowText}>
        <Text numberOfLines={1} style={styles.rowTitle}>{title}</Text>
        <Text numberOfLines={1} style={styles.rowIdea}>{text}</Text>
        {detail ? <Text style={styles.rowDetail}>{detail}</Text> : null}
      </View>
      <View style={styles.rowSide}>{side}</View>
    </Pressable>
  );
}

export function Unread({ amount }: { amount: number }) {
  if (!amount) return null;
  return <Text accessibilityLabel={`${amount} new`} style={styles.unread}>{amount}</Text>;
}

const STATUS_COLORS: Record<Status, string> = {
  new: color.peach,
  quoted: "#f2e3a9",
  booked: color.mint,
  completed: "#e3e0d6",
  declined: "#e3e0d6",
};
export function Badge({ status }: { status: Status }) {
  return <Text style={[styles.tag, { backgroundColor: STATUS_COLORS[status], fontWeight: "600" }]}>{STATUS_LABELS[status]}</Text>;
}

/* Asks first. A browser has its own question. */
export function confirm(question: string, yes: string, work: () => void) {
  if (Platform.OS === "web") {
    if (window.confirm(question)) work();
    return;
  }
  Alert.alert(question, undefined, [
    { text: "No", style: "cancel" },
    { text: yes, style: "destructive", onPress: work },
  ]);
}

/* Opens WhatsApp with a message that is ready to send. */
export const whatsApp = (phone: string, text: string) =>
  void Linking.openURL(`https://wa.me/${phone}?text=${encodeURIComponent(text)}`);

/* Something that keeps itself up to date while its screen is open. */
export function useLive<T>(work: () => Promise<T>, seconds: number) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState("");
  const [isPulling, setIsPulling] = useState(false);
  const latest = useRef(0); // An answer from before a change is too old

  const show = useCallback((fresh: T) => {
    latest.current += 1;
    setData(fresh);
    setError("");
  }, []);
  const load = useCallback(async () => {
    const mine = ++latest.current;
    try {
      const fresh = await work();
      if (mine === latest.current) show(fresh);
    } catch (loadError) {
      if (mine === latest.current) setError((loadError as Error).message);
    }
  }, [work, show]);
  const pull = useCallback(async () => {
    setIsPulling(true);
    await load();
    setIsPulling(false);
  }, [load]);

  useEffect(() => setData(undefined), [work]); // A different question
  useFocusEffect(
    useCallback(() => {
      const run = () => {
        if (AppState.currentState === "active") void load();
      };
      void load();
      const timer = setInterval(run, seconds * 1000);
      const back = AppState.addEventListener("change", run);
      return () => {
        latest.current += 1;
        clearInterval(timer);
        back.remove();
      };
    }, [load, seconds]),
  );
  return { data, error, isPulling, load, pull, show };
}

/* Runs one piece of work at a time and remembers what went wrong. */
export function useWork() {
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const isBusy = useRef(false);
  const run = async (name: string, work: () => Promise<unknown>) => {
    if (isBusy.current) return false;
    isBusy.current = true;
    setBusy(name);
    setError("");
    try {
      await work();
      return true;
    } catch (failure) {
      setError((failure as Error).message);
      return false;
    } finally {
      isBusy.current = false;
      setBusy("");
    }
  };
  return { busy, error, run };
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
  lines: { minHeight: 110, paddingVertical: 12, textAlignVertical: "top" },
  chip: { minHeight: 40, justifyContent: "center", paddingHorizontal: 14, borderRadius: 99, backgroundColor: color.card, borderWidth: 1, borderColor: color.line },
  chosen: { backgroundColor: color.ink, borderColor: color.ink },
  chipText: { fontSize: 15, color: color.ink },
  chosenText: { color: "#fff", fontWeight: "600" },
  card: { gap: 12, padding: 16, borderRadius: 16, backgroundColor: color.card, borderWidth: 1, borderColor: color.line },
  title: { fontSize: 18, fontWeight: "800", color: color.ink },
  row: { flexDirection: "row", gap: 12, padding: 14, borderRadius: 14, backgroundColor: color.card, borderWidth: 1, borderColor: color.line },
  rowText: { flex: 1, gap: 3 },
  rowTitle: { fontSize: 16, fontWeight: "700", color: color.ink },
  rowIdea: { fontSize: 15, color: color.muted },
  rowDetail: { fontSize: 14, color: color.ink },
  rowSide: { alignItems: "flex-end", gap: 6 },
  unread: { minWidth: 24, paddingHorizontal: 7, paddingVertical: 3, borderRadius: 99, overflow: "hidden", textAlign: "center", fontSize: 13, fontWeight: "700", color: "#fff", backgroundColor: "#c9422e" },
  loading: { padding: 48 },
  problem: { gap: 12, padding: 20 },
});
