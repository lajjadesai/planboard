import { one, q } from "./db";
import { getDomain, parseMetadata } from "./domains";

export async function createBoard(projectId: string, domainId: string, name?: string) {
  const domain = getDomain(domainId);
  const board = await one("INSERT INTO boards (project_id, name) VALUES ($1,$2) RETURNING *", [projectId, name ?? domain.defaultBoardName]);
  const maxW = Math.max(...domain.zones.map((z) => z.w));
  const maxH = Math.max(...domain.zones.map((z) => z.h));
  for (const [i, z] of domain.zones.entries()) {
    await q("INSERT INTO zones (board_id, name, x, y, w, h) VALUES ($1,$2,$3,$4,$5,$6)", [
      board.id, z.name, 40 + (i % 2) * (maxW + 40), 40 + Math.floor(i / 2) * (maxH + 70), z.w, z.h,
    ]);
  }
  return board;
}

export async function createProject(userId: string, name: string, domainId: string) {
  const project = await one("INSERT INTO projects (user_id, name, domain) VALUES ($1,$2,$3) RETURNING *", [userId, name, domainId]);
  const board = await createBoard(project.id, domainId);
  return { project, board };
}

interface NewElement { type: string; label?: string; x?: number; y?: number; metadata?: unknown }

/** Insert an element into a zone; if no position is given it takes the next free grid slot. */
export async function addElement(zone: { id: string; w: number; h: number; domain: string }, input: NewElement) {
  const domain = getDomain(zone.domain);
  const def = domain.elementTypes.find((t) => t.type === input.type);
  if (!def) throw Object.assign(new Error(`Unknown element type "${input.type}" for ${domain.label}.`), { status: 400 });
  const metadata = parseMetadata(zone.domain, input.metadata);
  let { x, y } = input;
  if (x === undefined || y === undefined) {
    const { count } = await one("SELECT count(*)::int AS count FROM elements WHERE zone_id=$1", [zone.id]);
    const cols = Math.max(1, Math.floor((zone.w - 10) / (def.w + 10)));
    x = 10 + (count % cols) * (def.w + 10);
    y = 10 + Math.floor(count / cols) * (def.h + 10);
  }
  return one(
    "INSERT INTO elements (zone_id, type, label, x, y, w, h, metadata) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *",
    [zone.id, input.type, input.label ?? def.label, x, y, def.w, def.h, JSON.stringify(metadata)]
  );
}
