import { z } from "zod";
import { config } from "./config";
import { DomainDef } from "./domains";

export interface Suggestion { zoneName: string; type: string; label: string; metadata: Record<string, unknown> }
export interface SuggestResult { suggestions: Suggestion[]; source: "claude" | "rules" }

type Item = [zone: string, type: string, label: string, meta: Record<string, unknown>];
const rules: Record<string, { match: RegExp; items: Item[] }[]> = {
  interior: [
    { match: /minimal|modern|clean|scandi/, items: [
      ["Seating", "sofa", "Low-profile linen sofa", { color: "light grey", material: "linen" }],
      ["Seating", "lamp", "Arc floor lamp", { color: "black", material: "steel" }],
      ["Work", "desk", "Slim oak desk", { color: "natural", material: "oak" }],
      ["Sleeping", "bed", "Platform bed", { color: "white", material: "ash" }],
      ["Sleeping", "plant", "Olive tree", { color: "green" }]] },
    { match: /cozy|warm|rustic|boho/, items: [
      ["Seating", "sofa", "Deep velvet sofa", { color: "rust", material: "velvet" }],
      ["Seating", "rug", "Wool kilim rug", { color: "sand", material: "wool" }],
      ["Sleeping", "bed", "Upholstered bed", { color: "cream", material: "cotton" }],
      ["Work", "shelf", "Reclaimed wood shelf", { color: "brown", material: "pine" }],
      ["Seating", "plant", "Monstera", { color: "green" }]] },
    { match: /./, items: [
      ["Seating", "sofa", "Three-seat sofa", { color: "navy" }],
      ["Seating", "rug", "Area rug", { color: "grey" }],
      ["Sleeping", "bed", "Queen bed", { color: "white" }],
      ["Work", "desk", "Writing desk", { color: "walnut", material: "walnut" }],
      ["Work", "lamp", "Desk lamp", { color: "brass" }]] },
  ],
  outfit: [
    { match: /formal|work|office|interview|smart/, items: [
      ["Tops & layers", "top", "White oxford shirt", { color: "white", formality: "smart" }],
      ["Tops & layers", "outerwear", "Navy blazer", { color: "navy", formality: "formal" }],
      ["Bottoms", "bottom", "Tailored trousers", { color: "charcoal", formality: "formal" }],
      ["Footwear", "shoes", "Leather loafers", { color: "brown", formality: "smart" }],
      ["Extras", "bag", "Structured tote", { color: "black", formality: "smart" }]] },
    { match: /summer|beach|hot|warm/, items: [
      ["Tops & layers", "top", "Linen short-sleeve shirt", { color: "sky blue", season: "summer" }],
      ["Bottoms", "bottom", "Cotton shorts", { color: "khaki", season: "summer" }],
      ["Footwear", "shoes", "Leather sandals", { color: "tan", season: "summer" }],
      ["Extras", "accessory", "Sunglasses", { color: "black", season: "summer" }]] },
    { match: /winter|cold|snow|chicago/, items: [
      ["Tops & layers", "top", "Merino turtleneck", { color: "oatmeal", season: "winter" }],
      ["Tops & layers", "outerwear", "Wool overcoat", { color: "camel", season: "winter" }],
      ["Bottoms", "bottom", "Lined jeans", { color: "indigo", season: "winter" }],
      ["Footwear", "shoes", "Waterproof boots", { color: "black", season: "winter" }],
      ["Extras", "accessory", "Knit scarf", { color: "grey", season: "winter" }]] },
    { match: /./, items: [
      ["Tops & layers", "top", "Everyday tee", { color: "white", formality: "casual" }],
      ["Tops & layers", "outerwear", "Denim jacket", { color: "blue", formality: "casual" }],
      ["Bottoms", "bottom", "Straight jeans", { color: "indigo", formality: "casual" }],
      ["Footwear", "shoes", "White sneakers", { color: "white", formality: "casual" }],
      ["Extras", "bag", "Canvas backpack", { color: "olive", formality: "casual" }]] },
  ],
};

export function ruleSuggestions(domain: DomainDef, prompt: string): Suggestion[] {
  const text = prompt.toLowerCase();
  const set = (rules[domain.id] ?? []).find((r) => r.match.test(text));
  return (set?.items ?? []).map(([zoneName, type, label, metadata]) => ({ zoneName, type, label, metadata }));
}

const aiShape = z.array(z.object({ zoneName: z.string(), type: z.string(), label: z.string().max(60), metadata: z.record(z.unknown()).optional() }));

async function claudeSuggestions(domain: DomainDef, prompt: string, zoneNames: string[]): Promise<Suggestion[]> {
  const system =
    `You help plan a ${domain.label} board. Reply with ONLY a JSON array (no prose, no code fences) of up to 8 items. ` +
    `Each item: {"zoneName": one of ${JSON.stringify(zoneNames)}, "type": one of ${JSON.stringify(domain.elementTypes.map((t) => t.type))}, ` +
    `"label": short name, "metadata": object using only these keys: ${JSON.stringify(domain.fields.map((f) => f.key))}}.`;
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": config.anthropicKey!, "anthropic-version": "2023-06-01" },
    body: JSON.stringify({ model: config.anthropicModel, max_tokens: 1000, system, messages: [{ role: "user", content: prompt }] }),
  });
  if (!res.ok) throw new Error(`Anthropic API ${res.status}`);
  const data: any = await res.json();
  const text: string = (data.content ?? []).filter((b: any) => b.type === "text").map((b: any) => b.text).join("");
  const parsed = aiShape.parse(JSON.parse(text.replace(/```json|```/g, "").trim()));
  return parsed.map((s) => ({ ...s, metadata: s.metadata ?? {} }));
}

/** Sanitize any suggestion list against the domain config so the UI can add items blindly. */
export function sanitize(domain: DomainDef, zoneNames: string[], list: Suggestion[]): Suggestion[] {
  const types = new Set(domain.elementTypes.map((t) => t.type));
  return list
    .filter((s) => types.has(s.type))
    .slice(0, 8)
    .map((s) => {
      const meta = domain.metadata.safeParse(s.metadata);
      return {
        ...s,
        zoneName: zoneNames.includes(s.zoneName) ? s.zoneName : zoneNames[0],
        metadata: meta.success ? meta.data : {},
      };
    });
}

export async function suggest(domain: DomainDef, prompt: string, zoneNames: string[]): Promise<SuggestResult> {
  if (config.anthropicKey) {
    try {
      const list = sanitize(domain, zoneNames, await claudeSuggestions(domain, prompt, zoneNames));
      if (list.length) return { suggestions: list, source: "claude" };
    } catch (e) {
      console.warn("Claude suggestions failed, using rules:", (e as Error).message);
    }
  }
  return { suggestions: sanitize(domain, zoneNames, ruleSuggestions(domain, prompt)), source: "rules" };
}
