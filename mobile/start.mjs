/* Starts one of the two apps: "node start.mjs pro" is the one for artists.
   Each has its own port, so both can run at the same time.
   With "--live" the app uses the live site, with real artists and clients. */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";

const [app, ...rest] = process.argv.slice(2);
const isLive = rest.includes("--live");
const options = rest.filter((option) => option !== "--live");
const isPro = app === "pro";
const expo = createRequire(import.meta.url).resolve("expo/bin/cli");
const child = spawn(process.execPath, [expo, "start", "--port", isPro ? "8082" : "8081", ...options], {
  stdio: "inherit",
  env: {
    ...process.env,
    EXPO_PUBLIC_APP: isPro ? "pro" : "customer",
    ...(isLive && { EXPO_PUBLIC_API_URL: "https://inkconvention.com" }),
  },
});
child.on("exit", (code) => process.exit(code ?? 0));
