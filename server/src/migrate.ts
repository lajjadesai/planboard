import fs from "fs";
import path from "path";
import { pool } from "./db";

export async function migrate() {
  const sql = fs.readFileSync(path.resolve(__dirname, "../schema.sql"), "utf8");
  await pool.query(sql);
}

if (require.main === module) {
  migrate()
    .then(() => console.log("Database schema is up to date."))
    .catch((e) => { console.error("Migration failed:", e.message); process.exitCode = 1; })
    .finally(() => pool.end());
}
