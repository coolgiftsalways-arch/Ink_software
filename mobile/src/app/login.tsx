import { useState } from "react";
import { Image, KeyboardAvoidingView, ScrollView, StyleSheet, Text } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { useSession } from "../session";
import { color } from "../theme";
import { Button, Field, Notice, useWork } from "../ui";

export default function LogIn() {
  const { logIn } = useSession();
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const { busy, error, run } = useWork();
  const submit = () => run("log in", () => logIn(phone, password));

  return (
    <SafeAreaView style={{ flex: 1 }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.page}>
          <Image source={require("../../assets/icon.png")} style={styles.logo} accessibilityLabel="" />
          <Text accessibilityRole="header" style={styles.name}>Ink Convention Pro</Text>
          <Text style={styles.lead}>For tattoo artists. Use the same mobile number and password as on the website.</Text>
          <Field label="Mobile number" value={phone} onChangeText={setPhone} keyboardType="phone-pad" autoComplete="tel" textContentType="telephoneNumber" placeholder="98765 43210" />
          <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" autoComplete="current-password" textContentType="password" returnKeyType="go" onSubmitEditing={submit} />
          <Notice text={error} />
          <Button label="Log in" busy={busy !== ""} onPress={submit} />
          <Text style={styles.small}>New here, or forgot your password? Do that on the website first.</Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flexGrow: 1, justifyContent: "center", padding: 24, gap: 14, width: "100%", maxWidth: 460, alignSelf: "center" },
  logo: { width: 64, height: 64, borderRadius: 16 },
  name: { fontSize: 28, fontWeight: "800", color: color.ink },
  lead: { fontSize: 16, lineHeight: 23, color: color.muted },
  small: { fontSize: 14, lineHeight: 20, color: color.muted },
});
