import { useState } from "react";
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import * as Speech from "expo-speech";
import { buildEmergencyShareUrl, QUICK_PHRASES, type QuickPhrase } from "../logic/quickPhrases";

export function EmergencyScreen() {
  const [selected, setSelected] = useState<QuickPhrase | null>(null);
  const [lang, setLang] = useState<"en" | "ur" | "ps">("en");

  if (selected) {
    return (
      <View style={[styles.fullCard, selected.emergency && styles.emergencyBg]}>
        <Text style={styles.fullGloss}>SIGN: {selected.glosses.join(" ")}</Text>
        <Text style={styles.fullText}>{selected.text[lang]}</Text>
        <View style={styles.row}>
          <Pressable style={styles.btn} onPress={() => Speech.speak(selected.text[lang])}>
            <Text style={styles.btnText}>Speak</Text>
          </Pressable>
          <Pressable
            style={styles.btn}
            onPress={() => void Linking.openURL(buildEmergencyShareUrl(selected, lang))}
          >
            <Text style={styles.btnText}>Share (WhatsApp)</Text>
          </Pressable>
          <Pressable style={styles.secBtn} onPress={() => setSelected(null)}>
            <Text style={styles.secText}>Back</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.list}>
      <View style={styles.row}>
        {(["en", "ur", "ps"] as const).map((l) => (
          <Pressable
            key={l}
            style={[styles.langBtn, lang === l && styles.langActive]}
            onPress={() => setLang(l)}
          >
            <Text style={lang === l ? styles.btnText : styles.secText}>{l.toUpperCase()}</Text>
          </Pressable>
        ))}
      </View>
      {QUICK_PHRASES.map((qp) => (
        <Pressable
          key={qp.id}
          style={[styles.card, qp.emergency && styles.emergencyCard]}
          onPress={() => setSelected(qp)}
          accessibilityRole="button"
        >
          <Text style={styles.cardGloss}>{qp.glosses.join(" · ")}</Text>
          <Text style={styles.cardText}>{qp.text[lang]}</Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, gap: 12 },
  row: { flexDirection: "row", gap: 8, flexWrap: "wrap" },
  langBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: "#111",
  },
  langActive: { backgroundColor: "#0b4f9c", borderColor: "#0b4f9c" },
  card: {
    backgroundColor: "#fff",
    borderWidth: 2,
    borderColor: "#111",
    borderRadius: 12,
    padding: 16,
    gap: 4,
  },
  emergencyCard: { borderColor: "#b91c1c", backgroundColor: "#fef2f2" },
  cardGloss: { fontSize: 12, fontWeight: "700", color: "#555" },
  cardText: { fontSize: 18, fontWeight: "700" },
  fullCard: { flex: 1, justifyContent: "center", padding: 24, gap: 20, backgroundColor: "#fff" },
  emergencyBg: { backgroundColor: "#fee2e2" },
  fullGloss: { fontSize: 16, fontWeight: "800", color: "#0b4f9c" },
  fullText: { fontSize: 32, fontWeight: "800", lineHeight: 42 },
  btn: { backgroundColor: "#0b4f9c", padding: 14, borderRadius: 10, minHeight: 48 },
  btnText: { color: "#fff", fontWeight: "700", fontSize: 16 },
  secBtn: { borderWidth: 2, borderColor: "#111", padding: 14, borderRadius: 10, minHeight: 48 },
  secText: { color: "#111", fontWeight: "700", fontSize: 16 },
});
