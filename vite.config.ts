import react from "@vitejs/plugin-react";
import type { AtRule, Container, Plugin, Rule } from "postcss";
import { defineConfig } from "vite";

/* On a touch screen the last button you tapped keeps its :hover colours. So
   every :hover in the styles only counts for a mouse. */
const hoverForMouse: Plugin = {
  postcssPlugin: "hover-for-mouse",
  Once(root, { AtRule }) {
    root.walkRules(/:hover/, (rule: Rule) => {
      const parent = rule.parent as Container | AtRule | undefined;
      if (parent?.type === "atrule" && (parent as AtRule).params === MOUSE) return;
      const withHover = rule.selectors.filter((selector) => selector.includes(":hover"));
      const others = rule.selectors.filter((selector) => !selector.includes(":hover"));
      const forMouse = new AtRule({ name: "media", params: MOUSE, source: rule.source });
      forMouse.append(rule.clone({ selectors: withHover }));
      rule.after(forMouse);
      if (others.length) rule.selectors = others;
      else rule.remove();
    });
  },
};
const MOUSE = "(hover: hover) and (pointer: fine)";

/* Until a font has arrived, text is written in one that the phone has (stand-in
   in Style/fonts.css), made as wide and as high. So nothing jumps when it comes. */
const STAND_INS = ["DM Sans Variable", "Manrope Variable", "Inter Variable", "Bebas Neue", "Oswald Variable", "Playfair Display Variable", "Cormorant Garamond Variable"];
const fontStandIns: Plugin = {
  postcssPlugin: "font-stand-ins",
  Once(root) {
    root.walkDecls(/^(font-family|--t-font)$/, (decl) => {
      if ((decl.parent as AtRule | undefined)?.name === "font-face") return;
      for (const name of STAND_INS) {
        decl.value = decl.value.replace(`"${name}"`, `"${name}", "${name.replace(" Variable", "")} stand-in"`);
      }
    });
  },
};

/* The glass effect draws everything behind it again in every frame of a scroll,
   too much for many phones. There the bars are plain; their colours are almost solid. */
const glassForMouse: Plugin = {
  postcssPlugin: "glass-for-mouse",
  Once(root, { AtRule }) {
    root.walkDecls(/^(-webkit-)?backdrop-filter$/, (decl) => {
      const rule = decl.parent as Rule;
      if ((rule.parent as AtRule | undefined)?.params === MOUSE) return;
      const forMouse = new AtRule({ name: "media", params: MOUSE, source: rule.source });
      forMouse.append(rule.clone({ nodes: [] }).append(decl.clone()));
      rule.after(forMouse);
      decl.remove();
    });
  },
};

/* 100vh is higher than the screen while a phone shows its address bar, so the
   bottom of a full-screen part is hidden. svh is what you really see. */
const realHeight: Plugin = {
  postcssPlugin: "real-height",
  Once(root) {
    root.walkDecls(/^(min-|max-)?height$/, (decl) => {
      const parent = decl.parent as Rule;
      if (!/\b100vh\b/.test(decl.value) || parent.some((other) => other.type === "decl" && other.value.includes("svh"))) return;
      decl.cloneAfter({ value: decl.value.replaceAll("100vh", "100svh") });
    });
  },
};

export default defineConfig(({ isSsrBuild }) => ({
  root: "web",
  plugins: [react()],
  css: { postcss: { plugins: [hoverForMouse, glassForMouse, realHeight, fontStandIns] } },
  // The manifest says which files a page needs. The server draws the public pages.
  build: {
    outDir: "../dist/web",
    emptyOutDir: true,
    manifest: !isSsrBuild,
    copyPublicDir: !isSsrBuild,
    rolldownOptions: isSsrBuild ? {} : {
      output: {
        codeSplitting: {
          groups: [
            // Stays the same in most updates, so phones keep it.
            { name: "react", test: /node_modules\/(react|react-dom|react-router|scheduler)\// },
            { name: "icons", test: /node_modules\/lucide-react\// }, // Not a file for every icon
          ],
        },
      },
    },
  },
  ssr: { noExternal: true },
}));
