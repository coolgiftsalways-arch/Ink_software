/* What AI assistants can look up, through the MCP server and in the browser (WebMCP). */
export const TOOLS = [
  {
    name: "list_artists",
    description: "Lists tattoo artists on Ink Convention with their city, styles, starting price in paise and rating.",
    inputSchema: { type: "object", properties: {} },
    annotations: { readOnlyHint: true },
  },
  {
    name: "get_artist",
    description: "Reads the public page of one tattoo artist: bio, styles, prices, opening hours and reviews.",
    inputSchema: {
      type: "object",
      properties: { artist: { type: "string", description: "The slug from list_artists" } },
      required: ["artist"],
    },
    annotations: { readOnlyHint: true },
  },
];
