const { withAndroidManifest } = require("@expo/config-plugins");

module.exports = function withTdiApkInstall(config) {
  return withAndroidManifest(config, (mod) => {
    const manifest = mod.modResults.manifest;
    const permissions = manifest["uses-permission"] || [];
    const permission = "android.permission.REQUEST_INSTALL_PACKAGES";
    if (!permissions.some((item) => item.$?.["android:name"] === permission)) {
      permissions.push({ $: { "android:name": permission } });
    }
    manifest["uses-permission"] = permissions;
    return mod;
  });
};
