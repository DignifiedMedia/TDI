import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Alert, Linking, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import * as FileSystem from "expo-file-system";
import * as IntentLauncher from "expo-intent-launcher";
import * as Updates from "expo-updates";
import Constants from "expo-constants";

const RELEASES_API = "https://api.github.com/repos/DignifiedMedia/TDI/releases/latest";

type Release = { tag_name: string; name: string; body: string | null; html_url: string; assets: { name: string; browser_download_url: string; size: number }[] };

export function AppUpdatePanel() {
  const [checking, setChecking] = useState(false);
  const [message, setMessage] = useState("Check for the latest TDI version.");
  const [progress, setProgress] = useState(0);
  const [downloading, setDownloading] = useState(false);
  const [apkUri, setApkUri] = useState<string | null>(null);
  const [release, setRelease] = useState<Release | null>(null);
  const task = useRef<FileSystem.DownloadResumable | null>(null);

  const check = useCallback(async () => {
    setChecking(true); setMessage("Checking GitHub Releases…");
    try {
      const response = await fetch(RELEASES_API, { headers: { Accept: "application/vnd.github+json" } });
      if (response.status === 404) throw new Error("No published TDI release was found yet. Publish a GitHub Release with an APK asset first.");
      if (!response.ok) throw new Error(`GitHub check failed (${response.status}). Try again later.`);
      const latest = await response.json() as Release;
      const apk = latest.assets?.find((asset) => asset.name.toLowerCase().endsWith(".apk"));
      if (!apk) throw new Error("The latest GitHub Release has no .apk file attached.");
      const currentVersion = Constants.expoConfig?.version || "0.0.0";
      const versionParts = (value: string) => (value.match(/\\d+/g) || []).map(Number);
      const latestParts = versionParts(latest.tag_name);
      const currentParts = versionParts(currentVersion);
      const newer = latestParts.some((part, index) => part > (currentParts[index] || 0) && latestParts.slice(0, index).every((n, i) => n === (currentParts[i] || 0)));
      setRelease(newer ? latest : null); setApkUri(null); setProgress(0);
      setMessage(newer ? `TDI ${latest.tag_name} is available. Download when ready.` : `You are using TDI ${currentVersion}, the latest published release.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not check for updates.");
    } finally { setChecking(false); }
  }, []);

  useEffect(() => { void check(); }, [check]);\n\n  const download = useCallback(async () => {
    if (!release) return;
    const apk = release.assets.find((asset) => asset.name.toLowerCase().endsWith(".apk"));
    if (!apk) return;
    try {
      setDownloading(true);
      setMessage("Downloading update…");
      const destination = (FileSystem.documentDirectory || FileSystem.cacheDirectory || "") + "tdi-latest.apk";
      task.current = FileSystem.createDownloadResumable(apk.browser_download_url, destination, {}, (state: FileSystem.DownloadProgressData) => {
        if (state.totalBytesExpectedToWrite > 0) setProgress(state.totalBytesWritten / state.totalBytesExpectedToWrite);
      });
      const result = await task.current.downloadAsync();
      if (!result?.uri) throw new Error("Download did not complete.");
      setApkUri(result.uri); setProgress(1); setMessage("Download complete. TDI is still available while you choose when to install.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Download failed. Check your connection and retry.");
    } finally { task.current = null; setDownloading(false); }
  }, [release]);

  const pause = useCallback(async () => {
    if (!task.current) return;
    try { await task.current.pauseAsync(); setMessage("Download paused."); }
    catch { setMessage("Could not pause this download."); }
  }, []);

  const install = useCallback(async () => {
    if (!apkUri || Platform.OS !== "android") return;
    try {
      const contentUri = await FileSystem.getContentUriAsync(apkUri);
      await IntentLauncher.startActivityAsync("android.intent.action.INSTALL_PACKAGE", {
        data: contentUri,
        flags: 1,
        type: "application/vnd.android.package-archive"
      });
    } catch (error) {
      Alert.alert("Installation needs permission", error instanceof Error ? error.message : "Allow TDI to install updates from this source in Android settings, then try again.");
      try { await Linking.openSettings(); } catch { /* Settings may be unavailable on some devices. */ }
    }
  }, [apkUri]);

  const applyOta = useCallback(async () => {
    if (!Updates.isEnabled) { setMessage("In-app updates are not enabled in this build."); return; }
    setChecking(true); setMessage("Checking app improvements…");
    try {
      const update = await Updates.checkForUpdateAsync();
      if (!update.isAvailable) { setMessage("TDI is already up to date."); return; }
      setMessage("Downloading compatible app improvements…");
      await Updates.fetchUpdateAsync();
      Alert.alert("Update ready", "Reload TDI now to apply this compatible update?", [
        { text: "Later", style: "cancel" },
        { text: "Apply now", onPress: () => { void Updates.reloadAsync(); } }
      ]);
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not apply the app update."); }
    finally { setChecking(false); }
  }, []);

  return <View style={s.card}>
    <Text style={s.title}>TDI app updates</Text>
    <Text style={s.copy}>Check official GitHub releases. You can keep using TDI while an APK downloads.</Text>
    <Text style={s.status}>{message}</Text>
    {release && <Text style={s.release}>{release.name || release.tag_name}</Text>}
    {(checking) && <ActivityIndicator color="#B38A48" style={{ marginVertical: 8 }} />}
    {release && !apkUri && <View style={s.track}><View style={[s.fill, { width: `${Math.round(progress * 100)}%` }]} /></View>}
    {release && <Text style={s.meta}>{Math.round(progress * 100)}% downloaded</Text>}
    <View style={s.actions}>
      <Pressable disabled={checking} onPress={check} style={s.secondary}><Text style={s.secondaryText}>Check GitHub</Text></Pressable>
      {release && !apkUri && !downloading && <Pressable onPress={download} style={s.primary}><Text style={s.primaryText}>Download APK</Text></Pressable>}
      {downloading && <Pressable onPress={pause} style={s.secondary}><Text style={s.secondaryText}>Pause download</Text></Pressable>}
      {release && !apkUri && !downloading && progress > 0 && <Pressable onPress={download} style={s.secondary}><Text style={s.secondaryText}>Resume download</Text></Pressable>}
      {apkUri && <Pressable onPress={install} style={s.primary}><Text style={s.primaryText}>Install update</Text></Pressable>}
      <Pressable disabled={checking} onPress={applyOta} style={s.secondary}><Text style={s.secondaryText}>Check app improvements</Text></Pressable>
    </View>
    {release && <Pressable onPress={() => void Linking.openURL(release.html_url)}><Text style={s.link}>View release notes</Text></Pressable>}
    <Text style={s.foot}>APK installation is confirmed by Android. Native APK replacement may briefly close and restart TDI; compatible OTA updates can be applied with an in-app reload.</Text>
  </View>;
}

const s = StyleSheet.create({
  card: { backgroundColor: "#FFF", borderWidth: 1, borderColor: "#E2E4E7", borderRadius: 16, padding: 17, marginTop: 22 },
  title: { color: "#17243D", fontSize: 18, fontWeight: "800" },
  copy: { color: "#737985", fontSize: 13, lineHeight: 19, marginTop: 7 },
  status: { color: "#30394A", fontSize: 13, lineHeight: 19, marginTop: 14 },
  release: { color: "#17243D", fontWeight: "700", marginTop: 8 },
  track: { height: 7, backgroundColor: "#ECEEF1", borderRadius: 8, overflow: "hidden", marginTop: 12 },
  fill: { height: 7, backgroundColor: "#9B63E8" },
  meta: { color: "#737985", fontSize: 11, marginTop: 6 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 14 },
  primary: { backgroundColor: "#17243D", borderRadius: 9, paddingHorizontal: 13, paddingVertical: 11 },
  primaryText: { color: "#FFF", fontSize: 12, fontWeight: "700" },
  secondary: { backgroundColor: "#F1F2F4", borderRadius: 9, paddingHorizontal: 13, paddingVertical: 11 },
  secondaryText: { color: "#17243D", fontSize: 12, fontWeight: "700" },
  link: { color: "#9B743A", fontWeight: "700", fontSize: 12, marginTop: 13 },
  foot: { color: "#858B95", fontSize: 10, lineHeight: 15, marginTop: 13 }
});
