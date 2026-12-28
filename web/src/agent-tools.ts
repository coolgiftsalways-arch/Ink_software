import { TOOLS } from "../../server/tools.ts";

/* Lets an AI assistant inside the browser look up artists (WebMCP). It can only read
   what everybody can see. Browsers without WebMCP skip this. */
type Input = { artist?: string };

async function read(path: string) {
  const response = await fetch(`/api${path}`);
  return { content: [{ type: "text" as const, text: await response.text() }] };
}

const run: Record<string, (input: Input) => ReturnType<typeof read>> = {
  list_artists: () => read("/artists"),
  get_artist: ({ artist }) => read(`/book/${encodeURIComponent(artist ?? "")}`),
};

export function offerTools() {
  const { modelContext } = navigator as { modelContext?: { registerTool?: (tool: object) => unknown } };
  if (!modelContext?.registerTool) return;
  try {
    for (const tool of TOOLS) {
      Promise.resolve(modelContext.registerTool({ ...tool, execute: run[tool.name] })).catch(() => {});
    }
  } catch (error) {
    console.warn("WebMCP:", error); // Still an experiment in browsers. The site works without it.
  }
}
