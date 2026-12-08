import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { CameraView, useCameraPermissions } from "expo-camera";
import * as Haptics from "expo-haptics";
import { SoundEventDebouncer, type SoundAlert, type SoundEventLabel } from "../logic/soundEvents";

const debouncer = new SoundEventDebouncer(3000, 0.65);

export function HudArScreen() {
  const [permission, requestPermission] = useCameraPermissions();
  const [caption, setCaption] = useState("Listening for nearby speech (HUD AR)…");
  const [glosses, setGlosses] = useState("HELLO CLASS");
  const [alert, setAlert] = useState<SoundAlert | null>(null);
  const [chromeHidden, setChromeHidden] = useState(false);

  const triggerSoundAlert = async (label: SoundEventLabel) => {
    const fired = debouncer.evaluate(label, 0.92);
    if (!fired) return;
    setAlert(fired);
    setCaption((prev) => `${fired.captionTag} ${prev}`);
    if (fired.haptic === "urgent_pulse") {
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    } else {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    }
  };

  if (!permission?.granted) {
    return (
      <View style={styles.center}>
        <Text style={styles.title}>Camera permission required for HUD AR</Text>
        <Text style={styles.sub}>
          Raw video stays on-device; captions & sign HUD overlay locally.
        </Text>
        <Pressable
          style={styles.btn}
          onPress={() => void requestPermission()}
          accessibilityRole="button"
        >
          <Text style={styles.btnText}>Grant Camera Access</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <CameraView style={StyleSheet.absoluteFill} facing="back" />
      {/* Safety: tap to hide/show chrome so view is never blocked */}
      <Pressable
        style={styles.hudOverlay}
        onPress={() => setChromeHidden((h) => !h)}
        accessibilityLabel="Toggle HUD controls"
      >
        {alert ? (
          <View style={styles.alertBanner} accessibilityLiveRegion="assertive">
            <Text style={styles.alertText}>ALERT: {alert.captionTag}</Text>
          </View>
        ) : null}

        <View style={styles.captionBox} accessibilityLiveRegion="polite">
          <Text style={styles.glossText}>PSL: {glosses}</Text>
          <Text style={styles.captionText}>{caption}</Text>
        </View>

        {!chromeHidden ? (
          <View style={styles.controlsRow}>
            <Pressable
              style={styles.smallBtn}
              onPress={() => {
                setCaption("Are you coming to class tomorrow?");
                setGlosses("TOMORROW YOU COME CLASS");
              }}
            >
              <Text style={styles.btnText}>Simulate Speech</Text>
            </Pressable>
            <Pressable style={styles.smallBtn} onPress={() => void triggerSoundAlert("doorbell")}>
              <Text style={styles.btnText}>Test Doorbell</Text>
            </Pressable>
            <Pressable style={styles.smallBtn} onPress={() => void triggerSoundAlert("alarm")}>
              <Text style={styles.btnText}>Test Alarm</Text>
            </Pressable>
          </View>
        ) : null}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#000" },
  center: { flex: 1, justifyContent: "center", alignItems: "center", padding: 24, gap: 12 },
  title: { fontSize: 20, fontWeight: "700", textAlign: "center" },
  sub: { fontSize: 14, textAlign: "center", color: "#444" },
  hudOverlay: { flex: 1, justifyContent: "flex-end", padding: 16, gap: 12 },
  alertBanner: { backgroundColor: "#b91c1c", padding: 12, borderRadius: 10 },
  alertText: { color: "#fff", fontWeight: "800", fontSize: 16, textAlign: "center" },
  captionBox: {
    backgroundColor: "rgba(0,0,0,0.85)",
    borderColor: "#fde047",
    borderWidth: 2,
    borderRadius: 12,
    padding: 14,
  },
  glossText: { color: "#fde047", fontWeight: "700", fontSize: 14, marginBottom: 4 },
  captionText: { color: "#fff", fontSize: 20, fontWeight: "600" },
  controlsRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  btn: { backgroundColor: "#0b4f9c", paddingHorizontal: 20, paddingVertical: 14, borderRadius: 10 },
  smallBtn: {
    backgroundColor: "#0b4f9c",
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 8,
  },
  btnText: { color: "#fff", fontWeight: "700", fontSize: 14 },
});
