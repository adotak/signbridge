import { useState } from "react";
import { Pressable, SafeAreaView, StyleSheet, Text, View } from "react-native";
import { MACHINE_SIGN_DISCLAIMER } from "@signbridge/sign-core";
import { HudArScreen } from "./src/screens/HudArScreen";
import { CounterScreen } from "./src/screens/CounterScreen";
import { EmergencyScreen } from "./src/screens/EmergencyScreen";

type Tab = "hud" | "counter" | "emergency";

export default function App() {
  const [tab, setTab] = useState<Tab>("hud");

  return (
    <SafeAreaView style={styles.root}>
      <View style={styles.nav} accessibilityRole="tablist">
        {(
          [
            ["hud", "HUD AR"],
            ["counter", "Counter"],
            ["emergency", "Emergency"],
          ] as const
        ).map(([id, label]) => (
          <Pressable
            key={id}
            style={[styles.tab, tab === id && styles.tabActive]}
            onPress={() => setTab(id)}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === id }}
          >
            <Text style={tab === id ? styles.tabTextActive : styles.tabText}>{label}</Text>
          </Pressable>
        ))}
      </View>

      <View style={styles.body}>
        {tab === "hud" ? (
          <HudArScreen />
        ) : tab === "counter" ? (
          <CounterScreen />
        ) : (
          <EmergencyScreen />
        )}
      </View>

      <View style={styles.disclaimer} accessibilityRole="text">
        <Text style={styles.disclaimerText}>{MACHINE_SIGN_DISCLAIMER}</Text>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#fbfaf6" },
  nav: { flexDirection: "row", borderBottomWidth: 2, borderColor: "#111", backgroundColor: "#fff" },
  tab: { flex: 1, minHeight: 48, justifyContent: "center", alignItems: "center" },
  tabActive: { backgroundColor: "#0b4f9c" },
  tabText: { fontWeight: "700", color: "#111" },
  tabTextActive: { fontWeight: "700", color: "#fff" },
  body: { flex: 1 },
  disclaimer: { backgroundColor: "#fff4d6", padding: 8, borderTopWidth: 2, borderColor: "#8a5a00" },
  disclaimerText: { fontSize: 11, color: "#111", textAlign: "center" },
});
