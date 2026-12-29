// The 20 tattoo styles a client can pick when booking. Images live in web/public/themes/tattoo-01.jpg to tattoo-20.jpg, in this order.
export const TATTOO_THEMES = [
  { id: "realism", title: "Realism", description: "Lifelike portraits and natural detail, shaded in soft, believable tones." },
  { id: "black-and-grey", title: "Black & Grey", description: "Bold contrast and smooth grey shading, built for depth and drama." },
  { id: "traditional", title: "Traditional", description: "Classic flash with strong outlines, solid colour and timeless motifs." },
  { id: "neo-traditional", title: "Neo-Traditional", description: "Traditional bones with richer colour, more detail and modern touches." },
  { id: "japanese", title: "Japanese", description: "Irezumi-inspired designs with dragons, koi, waves and flowing negative space." },
  { id: "blackwork", title: "Blackwork", description: "Solid black ink, sharp shapes and bold patterns." },
  { id: "fine-line", title: "Fine Line", description: "Delicate single-needle lines for minimal, precise pieces." },
  { id: "dotwork", title: "Dotwork", description: "Patterns and shading built from tiny dots." },
  { id: "watercolour", title: "Watercolour", description: "Loose splashes of colour that look like paint on skin." },
  { id: "lettering", title: "Lettering", description: "Script, block and custom lettering for names, words and quotes." },
  { id: "tribal", title: "Tribal", description: "Bold, flowing bands inspired by Polynesian and tribal designs." },
  { id: "geometric", title: "Geometric", description: "Precise shapes, lines and symmetry." },
  { id: "mandala", title: "Mandala", description: "Circular patterns built on symmetry." },
  { id: "portrait", title: "Portrait", description: "Faces and figures drawn with careful likeness." },
  { id: "religious", title: "Religious", description: "Sacred symbols and figures, drawn with care." },
  { id: "biomechanical", title: "Biomechanical", description: "Machine and anatomy blended into one design." },
  { id: "old-school", title: "Old School", description: "Simple, bold flash with heavy outlines and classic colours." },
  { id: "illustrative", title: "Illustrative", description: "Sketch-like artwork with visible linework and character." },
  { id: "abstract", title: "Abstract", description: "Free-form shapes and bold strokes with no fixed subject." },
  { id: "minimal", title: "Minimal", description: "Small, simple designs with lots of open skin." },
] as const;

export type TattooTheme = (typeof TATTOO_THEMES)[number];

export function findTattooTheme(id: string | null | undefined): TattooTheme | null {
  return TATTOO_THEMES.find((item) => item.id === id) ?? null;
}
