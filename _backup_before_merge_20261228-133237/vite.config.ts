import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig(({ isSsrBuild }) => ({
  root: "web",
  plugins: [react()],
  // The manifest says which CSS a page needs. The server draws the public pages.
  build: { outDir: "../dist/web", emptyOutDir: true, manifest: !isSsrBuild, copyPublicDir: !isSsrBuild },
  ssr: { noExternal: true },
}));
