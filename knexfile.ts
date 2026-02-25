import "dotenv/config";
import { makeDbConfig } from "./src/lib/dbOptions";

const dbPath = process.env.DB_PATH;
if (!dbPath) throw new Error("DB_PATH environment variable is required");

export default makeDbConfig(dbPath);
