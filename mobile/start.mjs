/* Starts one of the two apps: "node start.mjs pro" is the one for artists.
   Each has its own port, so both can run at the same time. */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";

const [app, ...options] = process.argv.slice(2);
const isPro = app === "pro";
const expo = createRequire(import.meta.url).resolve("expo/bin/cli");
const child = spawn(process.execPath, [expo, "start", "--port", isPro ? "8082" : "8081", ...options], {
  stdio: "inherit",
  env: { ...process.env, EXPO_PUBLIC_APP: isPro ? "pro" : "customer" },
});
child.on("exit", (code) => process.exit(code ?? 0));
