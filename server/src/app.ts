import express, { NextFunction, Request, Response } from "express";
import cors from "cors";
import { z, ZodError } from "zod";
import { one, q } from "./db";
import { checkPassword, hashPassword, requireAuth, signToken } from "./auth";
import { getDomain, parseMetadata, publicDomains } from "./domains";
import { addElement, createBoard, createProject } from "./services";
import { suggest } from "./ai";

class HttpError extends Error { constructor(public status: number, message: string) { super(message); } }
const notFound = () => new HttpError(404, "Not found.");
const handler = (fn: (req: Request, res: Response) => Promise<unknown>) => (req: Request, res: Response, next: NextFunction) =>
  fn(req, res).catch(next);

// ---- request schemas -------------------------------------------------------------------------
const credentials = z.object({ email: z.string().trim().toLowerCase().email("Enter a valid email."), password: z.string().min(8, "Password needs at least 8 characters.").max(100) });
const name = z.string().trim().min(1, "Name is required.").max(80);
const coord = z.number().int().min(-5000).max(5000);
const size = z.number().int().min(80).max(2000);
const projectBody = z.object({ name, domain: z.string().refine((d) => !!getDomain(d), "Unknown domain.") });
const nameBody = z.object({ name });
const zoneBody = z.object({ name, x: coord.default(40), y: coord.default(40), w: size.default(320), h: size.default(220) });
const zonePatch = z.object({ name: name.optional(), x: coord.optional(), y: coord.optional(), w: size.optional(), h: size.optional() });
const elementBody = z.object({ type: z.string(), label: z.string().trim().min(1).max(60).optional(), x: coord.optional(), y: coord.optional(), metadata: z.unknown().optional() });
const elementPatch = z.object({ label: z.string().trim().min(1).max(60).optional(), x: coord.optional(), y: coord.optional(), metadata: z.unknown().optional() });

// ---- ownership lookups (every row is reached through projects.user_id) -----------------------
const ownProject = (id: string, uid: string) => one("SELECT * FROM projects WHERE id=$1 AND user_id=$2", [id, uid]);
const ownBoard = (id: string, uid: string) =>
  one("SELECT b.*, p.domain FROM boards b JOIN projects p ON p.id=b.project_id WHERE b.id=$1 AND p.user_id=$2", [id, uid]);
const ownZone = (id: string, uid: string) =>
  one("SELECT z.*, p.domain FROM zones z JOIN boards b ON b.id=z.board_id JOIN projects p ON p.id=b.project_id WHERE z.id=$1 AND p.user_id=$2", [id, uid]);
const ownElement = (id: string, uid: string) =>
  one(`SELECT e.*, z.w AS zone_w, z.h AS zone_h, p.domain FROM elements e JOIN zones z ON z.id=e.zone_id
       JOIN boards b ON b.id=z.board_id JOIN projects p ON p.id=b.project_id WHERE e.id=$1 AND p.user_id=$2`, [id, uid]);

async function patchRow(table: "zones" | "elements", id: string, data: Record<string, unknown>) {
  const entries = Object.entries(data).filter(([, v]) => v !== undefined); // keys come from the zod schemas above
  if (!entries.length) return one(`SELECT * FROM ${table} WHERE id=$1`, [id]);
  const sets = entries.map(([k], i) => `${k}=$${i + 2}`).join(", ");
  return one(`UPDATE ${table} SET ${sets} WHERE id=$1 RETURNING *`, [id, ...entries.map(([k, v]) => (k === "metadata" ? JSON.stringify(v) : v))]);
}

export function createApp() {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: "100kb" }));
  const uid = (res: Response) => res.locals.userId as string;

  app.get("/api/health", (_req, res) => res.json({ ok: true }));
  app.get("/api/domains", (_req, res) => res.json(publicDomains()));

  // ---- auth ----------------------------------------------------------------------------------
  app.post("/api/auth/register", handler(async (req, res) => {
    const { email, password } = credentials.parse(req.body);
    if (await one("SELECT 1 FROM users WHERE email=$1", [email])) throw new HttpError(409, "That email is already registered.");
    const user = await one("INSERT INTO users (email, password_hash) VALUES ($1,$2) RETURNING id, email", [email, await hashPassword(password)]);
    res.status(201).json({ token: signToken(user.id), user });
  }));
  app.post("/api/auth/login", handler(async (req, res) => {
    const { email, password } = credentials.parse(req.body);
    const user = await one("SELECT * FROM users WHERE email=$1", [email]);
    if (!user || !(await checkPassword(password, user.passwordHash))) throw new HttpError(401, "Email or password is incorrect.");
    res.json({ token: signToken(user.id), user: { id: user.id, email: user.email } });
  }));

  app.use("/api", requireAuth);
  app.get("/api/me", handler(async (_req, res) => res.json(await one("SELECT id, email FROM users WHERE id=$1", [uid(res)]))));

  // ---- projects ------------------------------------------------------------------------------
  app.get("/api/projects", handler(async (_req, res) => {
    res.json(await q(`SELECT p.*, (SELECT count(*)::int FROM boards b WHERE b.project_id=p.id) AS board_count
                      FROM projects p WHERE p.user_id=$1 ORDER BY p.created_at DESC`, [uid(res)]));
  }));
  app.post("/api/projects", handler(async (req, res) => {
    const { name, domain } = projectBody.parse(req.body);
    res.status(201).json(await createProject(uid(res), name, domain));
  }));
  app.get("/api/projects/:id", handler(async (req, res) => {
    const project = await ownProject(req.params.id, uid(res));
    if (!project) throw notFound();
    res.json({ ...project, boards: await q("SELECT * FROM boards WHERE project_id=$1 ORDER BY created_at", [project.id]) });
  }));
  app.delete("/api/projects/:id", handler(async (req, res) => {
    if (!(await ownProject(req.params.id, uid(res)))) throw notFound();
    await q("DELETE FROM projects WHERE id=$1", [req.params.id]);
    res.status(204).end();
  }));

  // ---- boards --------------------------------------------------------------------------------
  app.post("/api/projects/:id/boards", handler(async (req, res) => {
    const project = await ownProject(req.params.id, uid(res));
    if (!project) throw notFound();
    res.status(201).json(await createBoard(project.id, project.domain, nameBody.parse(req.body).name));
  }));
  app.get("/api/boards/:id", handler(async (req, res) => {
    const board = await ownBoard(req.params.id, uid(res));
    if (!board) throw notFound();
    const zones = await q("SELECT * FROM zones WHERE board_id=$1 ORDER BY y, x", [board.id]);
    const elements = await q("SELECT * FROM elements WHERE zone_id = ANY($1::uuid[]) ORDER BY created_at", [zones.map((z) => z.id)]);
    res.json({ board, zones: zones.map((z) => ({ ...z, elements: elements.filter((e) => e.zoneId === z.id) })) });
  }));
  app.delete("/api/boards/:id", handler(async (req, res) => {
    if (!(await ownBoard(req.params.id, uid(res)))) throw notFound();
    await q("DELETE FROM boards WHERE id=$1", [req.params.id]);
    res.status(204).end();
  }));
  app.post("/api/boards/:id/suggest", handler(async (req, res) => {
    const board = await ownBoard(req.params.id, uid(res));
    if (!board) throw notFound();
    const { prompt } = z.object({ prompt: z.string().trim().min(2).max(300) }).parse(req.body);
    const zones = await q("SELECT name FROM zones WHERE board_id=$1 ORDER BY y, x", [board.id]);
    res.json(await suggest(getDomain(board.domain), prompt, zones.map((z) => z.name)));
  }));

  // ---- zones ---------------------------------------------------------------------------------
  app.post("/api/boards/:id/zones", handler(async (req, res) => {
    if (!(await ownBoard(req.params.id, uid(res)))) throw notFound();
    const z = zoneBody.parse(req.body);
    res.status(201).json(await one("INSERT INTO zones (board_id, name, x, y, w, h) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *", [req.params.id, z.name, z.x, z.y, z.w, z.h]));
  }));
  app.patch("/api/zones/:id", handler(async (req, res) => {
    if (!(await ownZone(req.params.id, uid(res)))) throw notFound();
    res.json(await patchRow("zones", req.params.id, zonePatch.parse(req.body)));
  }));
  app.delete("/api/zones/:id", handler(async (req, res) => {
    if (!(await ownZone(req.params.id, uid(res)))) throw notFound();
    await q("DELETE FROM zones WHERE id=$1", [req.params.id]);
    res.status(204).end();
  }));

  // ---- elements ------------------------------------------------------------------------------
  app.post("/api/zones/:id/elements", handler(async (req, res) => {
    const zone = await ownZone(req.params.id, uid(res));
    if (!zone) throw notFound();
    res.status(201).json(await addElement(zone, elementBody.parse(req.body)));
  }));
  app.patch("/api/elements/:id", handler(async (req, res) => {
    const el = await ownElement(req.params.id, uid(res));
    if (!el) throw notFound();
    const body = elementPatch.parse(req.body);
    res.json(await patchRow("elements", req.params.id, { ...body, metadata: body.metadata === undefined ? undefined : parseMetadata(el.domain, body.metadata) }));
  }));
  app.delete("/api/elements/:id", handler(async (req, res) => {
    if (!(await ownElement(req.params.id, uid(res)))) throw notFound();
    await q("DELETE FROM elements WHERE id=$1", [req.params.id]);
    res.status(204).end();
  }));

  // ---- errors --------------------------------------------------------------------------------
  app.use("/api", (_req, _res, next) => next(notFound()));
  app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof ZodError) {
      const issue = err.issues[0];
      return res.status(400).json({ error: issue.message, field: issue.path.join(".") || undefined });
    }
    if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
    if (err?.status === 400 || err?.type === "entity.parse.failed") return res.status(400).json({ error: err.message });
    if (err?.code === "22P02") return res.status(404).json({ error: "Not found." }); // malformed uuid
    console.error(err);
    res.status(500).json({ error: "Something went wrong on the server." });
  });
  return app;
}
