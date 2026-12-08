import { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import * as Speech from "expo-speech";

export function CounterScreen() {
  const [signerText, setSignerText] = useState("Need medicine for headache.");
  const [hearingText, setHearingText] = useState("");
  const [hearingDisplay, setHearingDisplay] = useState("Hearing reply appears here…");

  return (
    <View style={styles.container}>
      <View style={styles.card}>
        <Text style={styles.heading}>Signer → Text & Speech</Text>
        <TextInput
          style={styles.input}
          value={signerText}
          onChangeText={setSignerText}
          accessibilityLabel="Signer message"
        />
        <Pressable
          style={styles.btn}
          onPress={() => Speech.speak(signerText, { language: "en-US" })}
          accessibilityRole="button"
        >
          <Text style={styles.btnText}>Speak Aloud</Text>
        </Pressable>
      </View>

      <View style={styles.card}>
        <Text style={styles.heading}>Hearing → Captions & Sign</Text>
        <Text style={styles.bigCaption}>{hearingDisplay}</Text>
        <TextInput
          style={styles.input}
          value={hearingText}
          onChangeText={setHearingText}
          placeholder="Type reply for Deaf signer…"
          accessibilityLabel="Hearing reply"
        />
        <Pressable
          style={styles.btn}
          onPress={() => {
            if (hearingText.trim()) {
              setHearingDisplay(hearingText.trim());
              setHearingText("");
            }
          }}
          accessibilityRole="button"
        >
          <Text style={styles.btnText}>Show to Signer</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 16, gap: 16, backgroundColor: "#fbfaf6" },
  card: {
    backgroundColor: "#fff",
    borderWidth: 2,
    borderColor: "#111",
    borderRadius: 12,
    padding: 14,
    gap: 10,
  },
  heading: { fontSize: 18, fontWeight: "700" },
  input: {
    borderWidth: 2,
    borderColor: "#111",
    borderRadius: 8,
    padding: 10,
    minHeight: 44,
    fontSize: 16,
  },
  bigCaption: {
    backgroundColor: "#000",
    color: "#fef08a",
    padding: 12,
    borderRadius: 8,
    fontSize: 18,
    fontWeight: "700",
  },
  btn: {
    backgroundColor: "#0b4f9c",
    padding: 12,
    borderRadius: 8,
    alignItems: "center",
    minHeight: 44,
  },
  btnText: { color: "#fff", fontWeight: "700", fontSize: 15 },
});
