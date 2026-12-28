import type { ExpoConfig } from "expo/config";

/* One project, two apps: Ink Convention for customers and Ink Convention Pro
   for tattoo artists. start.mjs says which one. */
const isPro = process.env.EXPO_PUBLIC_APP === "pro";

const config: ExpoConfig = {
  name: isPro ? "Ink Convention Pro" : "Ink Convention",
  slug: isPro ? "ink-convention-pro" : "ink-convention",
  scheme: isPro ? "inkconventionpro" : "inkconvention",
  version: "0.3.0",
  orientation: "portrait",
  userInterfaceStyle: "light",
  icon: "./assets/icon.png",
  ios: { bundleIdentifier: isPro ? "com.inkconvention.pro" : "com.inkconvention.app" },
  android: {
    package: isPro ? "com.inkconvention.pro" : "com.inkconvention.app", // Never change it after publishing
    adaptiveIcon: {
      foregroundImage: "./assets/icon-front.png",
      backgroundColor: isPro ? "#c9422e" : "#12161d",
    },
  },
  web: { favicon: "./assets/icon.png" },
  plugins: [
    "expo-router",
    "expo-secure-store",
    [
      "expo-image-picker",
      {
        photosPermission: isPro
          ? "Choose photos of your work, or send photos and designs to a client."
          : "Choose a photo to try a tattoo on it.",
        cameraPermission: isPro
          ? "Take a photo of your work, or for a client."
          : "Take a photo to try a tattoo on it.",
        microphonePermission: false,
      },
    ],
  ],
  experiments: { typedRoutes: true },
};

export default config;
