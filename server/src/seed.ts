import { one, pool, q } from "./db";
import { hashPassword } from "./auth";
import { migrate } from "./migrate";
import { addElement, createProject } from "./services";

const EMAIL = "demo@example.com";

async function fill(boardId: string, domain: string, items: [string, string, string, object][]) {
  const zones = await q("SELECT * FROM zones WHERE board_id=$1", [boardId]);
  for (const [zoneName, type, label, metadata] of items) {
    const zone = zones.find((z) => z.name === zoneName)!;
    await addElement({ ...zone, domain }, { type, label, metadata });
  }
}

async function main() {
  await migrate();
  await q("DELETE FROM users WHERE email=$1", [EMAIL]);
  const user = await one("INSERT INTO users (email, password_hash) VALUES ($1,$2) RETURNING id", [EMAIL, await hashPassword("demo1234")]);

  const room = await createProject(user.id, "Studio apartment", "interior");
  await fill(room.board.id, "interior", [
    ["Seating", "sofa", "Linen sofa", { color: "light grey", material: "linen", price: 899 }],
    ["Seating", "rug", "Wool rug", { color: "sand", material: "wool", price: 240 }],
    ["Seating", "lamp", "Arc lamp", { color: "black", material: "steel" }],
    ["Sleeping", "bed", "Platform bed", { color: "white", material: "ash", price: 650 }],
    ["Work", "desk", "Oak desk", { color: "natural", material: "oak" }],
    ["Work", "plant", "Rubber plant", { color: "green" }],
  ]);

  const outfits = await createProject(user.id, "Autumn capsule wardrobe", "outfit");
  await fill(outfits.board.id, "outfit", [
    ["Tops & layers", "top", "Cream knit sweater", { color: "cream", season: "autumn", formality: "casual" }],
    ["Tops & layers", "outerwear", "Camel coat", { color: "camel", season: "autumn", formality: "smart" }],
    ["Bottoms", "bottom", "Dark jeans", { color: "indigo", formality: "casual" }],
    ["Footwear", "shoes", "Chelsea boots", { color: "brown", season: "autumn" }],
    ["Extras", "accessory", "Wool scarf", { color: "burgundy", season: "winter" }],
  ]);
  console.log(`Seeded demo account -> ${EMAIL} / demo1234`);
}

main().catch((e) => { console.error("Seed failed:", e.message); process.exitCode = 1; }).finally(() => pool.end());
