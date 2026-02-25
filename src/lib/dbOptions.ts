import { mkdirSync } from "fs";
import { dirname, resolve } from "path";
import type { Knex } from "knex";

/**
 * Returns the knex config for a given DB path.
 * Creates the parent directory if it doesn't exist.
 * Imported by both src/lib/db.ts (runtime) and knexfile.ts (CLI).
 */
export function makeDbConfig(dbPath: string): Knex.Config {
  mkdirSync(dirname(dbPath), { recursive: true });
  return {
    client: "better-sqlite3",
    connection: { filename: dbPath },
    useNullAsDefault: true,
    migrations: {
      // __dirname is src/lib/ in dev (tsx) and dist/lib/ in prod —
      // both resolve two levels up to the project root's migrations/.
      directory: resolve(__dirname, "../../migrations"),
      loadExtensions: [".js"],
    },
  };
}
