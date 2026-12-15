import { z } from "zod";

/**
 * A "domain" is configuration, not schema: which zones a new board starts with, which element
 * types exist, and which metadata fields are valid. Adding a domain = adding an entry here.
 */
export interface ElementTypeDef { type: string; label: string; w: number; h: number }
export interface FieldDef { key: string; label: string; kind: "text" | "number" | "select"; options?: string[] }
export interface DomainDef {
  id: string;
  label: string;
  description: string;
  defaultBoardName: string;
  zones: { name: string; w: number; h: number }[];
  elementTypes: ElementTypeDef[];
  fields: FieldDef[];
  metadata: z.ZodObject<z.ZodRawShape>;
}

const seasons = ["spring", "summer", "autumn", "winter", "all-year"] as const;
const formality = ["casual", "smart", "formal"] as const;

export const domains: Record<string, DomainDef> = {
  interior: {
    id: "interior",
    label: "Interior design",
    description: "Lay out furniture and decor room by room.",
    defaultBoardName: "Floor plan",
    zones: [
      { name: "Seating", w: 400, h: 240 },
      { name: "Sleeping", w: 400, h: 240 },
      { name: "Work", w: 400, h: 240 },
    ],
    elementTypes: [
      { type: "sofa", label: "Sofa", w: 120, h: 56 },
      { type: "bed", label: "Bed", w: 120, h: 80 },
      { type: "desk", label: "Desk", w: 110, h: 50 },
      { type: "shelf", label: "Shelf", w: 90, h: 36 },
      { type: "rug", label: "Rug", w: 110, h: 70 },
      { type: "lamp", label: "Lamp", w: 64, h: 40 },
      { type: "plant", label: "Plant", w: 64, h: 40 },
    ],
    fields: [
      { key: "color", label: "Color", kind: "text" },
      { key: "material", label: "Material", kind: "text" },
      { key: "price", label: "Price (USD)", kind: "number" },
    ],
    metadata: z.object({
      color: z.string().max(30).optional(),
      material: z.string().max(40).optional(),
      price: z.number().nonnegative().max(1_000_000).optional(),
    }),
  },
  outfit: {
    id: "outfit",
    label: "Outfit planning",
    description: "Build outfits and capsule wardrobes piece by piece.",
    defaultBoardName: "Outfit board",
    zones: [
      { name: "Tops & layers", w: 320, h: 200 },
      { name: "Bottoms", w: 320, h: 200 },
      { name: "Footwear", w: 320, h: 200 },
      { name: "Extras", w: 320, h: 200 },
    ],
    elementTypes: [
      { type: "top", label: "Top", w: 100, h: 44 },
      { type: "outerwear", label: "Outerwear", w: 100, h: 44 },
      { type: "bottom", label: "Bottom", w: 100, h: 44 },
      { type: "shoes", label: "Shoes", w: 100, h: 44 },
      { type: "bag", label: "Bag", w: 100, h: 44 },
      { type: "accessory", label: "Accessory", w: 100, h: 44 },
    ],
    fields: [
      { key: "color", label: "Color", kind: "text" },
      { key: "brand", label: "Brand", kind: "text" },
      { key: "season", label: "Season", kind: "select", options: [...seasons] },
      { key: "formality", label: "Formality", kind: "select", options: [...formality] },
    ],
    metadata: z.object({
      color: z.string().max(30).optional(),
      brand: z.string().max(40).optional(),
      season: z.enum(seasons).optional(),
      formality: z.enum(formality).optional(),
    }),
  },
};

export const getDomain = (id: string) => domains[id];

/** Safe-to-send version (no Zod objects). */
export const publicDomains = () =>
  Object.values(domains).map(({ metadata, ...rest }) => rest);

/** Validate and strip unknown keys; throws ZodError on bad values. */
export const parseMetadata = (domainId: string, data: unknown) => domains[domainId].metadata.parse(data ?? {});
