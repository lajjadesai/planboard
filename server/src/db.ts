import pg from "pg";
import { config } from "./config";

export const pool = new pg.Pool({ connectionString: config.databaseUrl });

const camel = (s: string) => s.replace(/_([a-z])/g, (_, c) => c.toUpperCase());

/** Run a query and return rows with top-level snake_case keys converted to camelCase. */
export async function q<T = any>(text: string, params: unknown[] = []): Promise<T[]> {
  const res = await pool.query(text, params);
  return res.rows.map((row) =>
    Object.fromEntries(Object.entries(row).map(([k, v]) => [camel(k), v]))
  ) as T[];
}
export const one = async <T = any>(text: string, params: unknown[] = []) => (await q<T>(text, params))[0];
