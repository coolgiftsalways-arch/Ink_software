/*
  Starts the live site: the website and the API together, on one domain.
  Run "npm run build" first. "npm start" and the host both use this file.
*/
import fs from "node:fs";

process.chdir(import.meta.dirname); // Some hosts start it from another folder.

if (fs.existsSync("dist/server/server/index.js") && fs.existsSync("dist/web/index.html")) {
  import("./dist/server/server/index.js").catch((error) => {
    console.error("❌ Could not start:", error);
    process.exit(1);
  });
} else {
  console.error('❌ The site is not built yet. Run "npm run build" first.');
  process.exit(1);
}
