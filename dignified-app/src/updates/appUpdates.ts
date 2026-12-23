import { Alert, Linking, Platform } from "react-native";
import * as FileSystem from "expo-file-system";
import * as IntentLauncher from "expo-intent-launcher";
import * as Updates from "expo-updates";

const RELEASES_API = "https://api.github.com/repos/DignifiedMedia/TDI/releases?per_page=50";
const APK_ASSET_NAME = "Dignified-Media-Android.apk";

type ReleaseAsset = {
  name: string;
  browser_download_url: string;
  size: number;
};

type GitHubRelease = {
  tag_name: string;
  name: string | null;
  body: string | null;
  html_url: string;
  published_at: string | null;
  assets: ReleaseAsset[];
};

function versionParts(value: string): number[] {
  return (value.match(/\d+/g) ?? []).map(Number);
}

function isNewerVersion(candidate: string, current: string): boolean {
  const next = versionParts(candidate);
  const installed = versionParts(current);
  for (let index = 0; index < Math.max(next.length, installed.length); index += 1) {
    const left = next[index] ?? 0;
    const right = installed[index] ?? 0;
    if (left !== right) return left > right;
  }
  return false;
}

async function applyCompatibleOtaUpdate(): Promise<boolean> {
  if (!Updates.isEnabled) return false;
  const update = await Updates.checkForUpdateAsync();
  if (!update.isAvailable) return false;
  await Updates.fetchUpdateAsync();
  Alert.alert(
    "App improvement ready",
    "A compatible update has downloaded. Restart Dignified Media to apply it.",
    [
      { text: "Later", style: "cancel" },
      { text: "Restart now", onPress: () => { void Updates.reloadAsync(); } }
    ]
  );
  return true;
}

async function downloadAndInstall(asset: ReleaseAsset, tag: string): Promise<void> {
  try {
    const directory = FileSystem.cacheDirectory ?? FileSystem.documentDirectory;
    if (!directory) throw new Error("Android did not provide a writable download directory.");

    const safeTag = tag.replace(/[^a-z0-9.-]/gi, "-");
    const destination = directory + "dignified-media-" + safeTag + ".apk";
    Alert.alert("Downloading update", "Dignified Media will remain available while the APK downloads.");
    const result = await FileSystem.downloadAsync(asset.browser_download_url, destination);
    if (result.status < 200 || result.status >= 300) {
      throw new Error("APK download failed (HTTP " + result.status + ").");
    }

    const contentUri = await FileSystem.getContentUriAsync(result.uri);
    await IntentLauncher.startActivityAsync("android.intent.action.INSTALL_PACKAGE", {
      data: contentUri,
      flags: 1,
      type: "application/vnd.android.package-archive"
    });
  } catch (error) {
    Alert.alert(
      "Could not start installation",
      (error instanceof Error ? error.message : "The installation could not be started.") +
        "\n\nAllow Dignified Media to install unknown apps in Android settings, then check for updates again.",
      [
        { text: "Cancel", style: "cancel" },
        { text: "Open settings", onPress: () => { void Linking.openSettings(); } }
      ]
    );
  }
}

export async function checkDignifiedMediaUpdate(currentVersion: string): Promise<void> {
  if (Platform.OS !== "android") {
    try {
      if (await applyCompatibleOtaUpdate()) return;
      Alert.alert("You're up to date", "No compatible Dignified Media update is available.");
    } catch (error) {
      Alert.alert("Update check failed", error instanceof Error ? error.message : "Please try again.");
    }
    return;
  }

  try {
    const response = await fetch(RELEASES_API, {
      headers: { Accept: "application/vnd.github+json" }
    });
    if (!response.ok) throw new Error("GitHub update check failed (HTTP " + response.status + ").");

    const releases = await response.json() as GitHubRelease[];
    const release = releases
      .filter((item) => item.assets?.some((asset) => asset.name === APK_ASSET_NAME))
      .sort((left, right) => Date.parse(right.published_at ?? "") - Date.parse(left.published_at ?? ""))[0];

    if (!release) {
      if (await applyCompatibleOtaUpdate()) return;
      Alert.alert(
        "No update published yet",
        "A Dignified Media APK release has not been published yet. Check again after the next Android release is published."
      );
      return;
    }

    if (!isNewerVersion(release.tag_name, currentVersion)) {
      if (await applyCompatibleOtaUpdate()) return;
      Alert.alert("You're up to date", "You are using Dignified Media " + currentVersion + ", the latest published version.");
      return;
    }

    const asset = release.assets.find((item) => item.name === APK_ASSET_NAME);
    if (!asset) throw new Error("The latest Dignified Media release is missing its APK file.");

    Alert.alert(
      release.name || "Dignified Media " + release.tag_name,
      release.body || "Version " + release.tag_name + " is ready to download and install.",
      [
        { text: "Later", style: "cancel" },
        { text: "Download and install", onPress: () => { void downloadAndInstall(asset, release.tag_name); } }
      ]
    );
  } catch (error) {
    Alert.alert("Update check failed", error instanceof Error ? error.message : "Please check your connection and try again.");
  }
}
