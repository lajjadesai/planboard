import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { pool, q } from "../src/db";
import { migrate } from "../src/migrate";

const app = createApp();
const stamp = Date.now();
const emails = [`a-${stamp}@test.dev`, `b-${stamp}@test.dev`];
const tokens: string[] = [];

beforeAll(async () => {
  await migrate();
  for (const email of emails) {
    const res = await request(app).post("/api/auth/register").send({ email, password: "password123" });
    expect(res.status).toBe(201);
    tokens.push(res.body.token);
  }
});
afterAll(async () => {
  await q("DELETE FROM users WHERE email = ANY($1)", [emails]);
  await pool.end();
});

const as = (i: number) => ({ Authorization: `Bearer ${tokens[i]}` });

describe("auth", () => {
  it("rejects duplicate emails, bad passwords and missing tokens", async () => {
    expect((await request(app).post("/api/auth/register").send({ email: emails[0], password: "password123" })).status).toBe(409);
    expect((await request(app).post("/api/auth/login").send({ email: emails[0], password: "wrong-password" })).status).toBe(401);
    expect((await request(app).get("/api/projects")).status).toBe(401);
  });
});

describe("project > board > zone > element flow", () => {
  it("creates a project with default zones, adds and edits elements, and enforces ownership", async () => {
    const created = await request(app).post("/api/projects").set(as(0)).send({ name: "Test room", domain: "interior" });
    expect(created.status).toBe(201);
    const boardId = created.body.board.id;

    const board = await request(app).get(`/api/boards/${boardId}`).set(as(0));
    expect(board.body.zones).toHaveLength(3);
    const zoneId = board.body.zones[0].id;

    const el = await request(app).post(`/api/zones/${zoneId}/elements`).set(as(0)).send({ type: "sofa", metadata: { color: "teal", price: 500 } });
    expect(el.status).toBe(201);
    expect(el.body.metadata).toEqual({ color: "teal", price: 500 });

    const bad = await request(app).post(`/api/zones/${zoneId}/elements`).set(as(0)).send({ type: "sofa", metadata: { price: -1 } });
    expect(bad.status).toBe(400);
    expect((await request(app).post(`/api/zones/${zoneId}/elements`).set(as(0)).send({ type: "dress" })).status).toBe(400);

    const moved = await request(app).patch(`/api/elements/${el.body.id}`).set(as(0)).send({ x: 33, y: 44, label: "Teal sofa" });
    expect(moved.body).toMatchObject({ x: 33, y: 44, label: "Teal sofa" });

    // another user cannot see or change it
    expect((await request(app).get(`/api/boards/${boardId}`).set(as(1))).status).toBe(404);
    expect((await request(app).patch(`/api/elements/${el.body.id}`).set(as(1)).send({ x: 1 })).status).toBe(404);
    expect((await request(app).delete(`/api/projects/${created.body.project.id}`).set(as(1))).status).toBe(404);
    expect((await request(app).get(`/api/boards/not-a-uuid`).set(as(0))).status).toBe(404);

    const ai = await request(app).post(`/api/boards/${boardId}/suggest`).set(as(0)).send({ prompt: "cozy reading corner" });
    expect(ai.body.suggestions.length).toBeGreaterThan(0);

    expect((await request(app).delete(`/api/projects/${created.body.project.id}`).set(as(0))).status).toBe(204);
    expect((await request(app).get(`/api/boards/${boardId}`).set(as(0))).status).toBe(404);
  });

  it("supports a second domain with its own metadata rules", async () => {
    const created = await request(app).post("/api/projects").set(as(0)).send({ name: "Wardrobe", domain: "outfit" });
    const board = await request(app).get(`/api/boards/${created.body.board.id}`).set(as(0));
    expect(board.body.zones).toHaveLength(4);
    const zoneId = board.body.zones[0].id;
    expect((await request(app).post(`/api/zones/${zoneId}/elements`).set(as(0)).send({ type: "top", metadata: { season: "winter" } })).status).toBe(201);
    expect((await request(app).post(`/api/zones/${zoneId}/elements`).set(as(0)).send({ type: "top", metadata: { season: "monsoon" } })).status).toBe(400);
  });
});
