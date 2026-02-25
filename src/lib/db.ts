import Knex from "knex";
import { config } from "../config";
import { makeDbConfig } from "./dbOptions";

export const db = Knex(makeDbConfig(config.DB_PATH));

/** Run all pending migrations. Safe to call on every startup. */
export async function initDb(): Promise<void> {
  await db.migrate.latest();
}
