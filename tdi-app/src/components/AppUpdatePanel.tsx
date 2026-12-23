import { StyleSheet, Text, View } from "react-native";

// This package is retained as the previous studio build while users move to
// the canonical Dignified Media client (com.dignifiedmedia.client).
export function AppUpdatePanel() {
  return (
    <View style={s.card}>
      <Text style={s.title}>Previous app version</Text>
      <Text style={s.copy}>
        This is the earlier Dignified Media installation. Open the app icon labelled
        “Dignified Media” (without “Previous”) for the current app and its in-app updater.
      </Text>
      <Text style={s.foot}>In the current app, open Profile → Settings → Check for updates.</Text>
    </View>
  );
}

const s = StyleSheet.create({
  card: {
    backgroundColor: "#FFF",
    borderWidth: 1,
    borderColor: "#E2E4E7",
    borderRadius: 16,
    padding: 17,
    marginTop: 22
  },
  title: { color: "#17243D", fontSize: 18, fontWeight: "800" },
  copy: { color: "#737985", fontSize: 13, lineHeight: 20, marginTop: 9 },
  foot: { color: "#9B743A", fontSize: 12, lineHeight: 18, marginTop: 12, fontWeight: "700" }
});
