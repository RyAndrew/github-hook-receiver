import "dotenv/config";
import { z } from "zod";

const envSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535),

  WEBHOOK_SECRET: z.string().min(1),

  SSH_HOST: z.string().min(1),
  SSH_PORT: z.coerce.number().int().min(1).max(65535),
  SSH_USER: z.string().min(1),
  SSH_PRIVATE_KEY_PATH: z.string().min(1),
  SSH_TIMEOUT_MS: z.coerce.number().int().positive(),

  DEPLOY_COMMAND: z.string().min(1),
  DEPLOY_BRANCH: z.string().min(1),

  ASYNC_DEPLOY: z.enum(["true", "false"]).transform((v) => v === "true"),

  DB_PATH: z.string().min(1),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error("Invalid environment configuration:");
  for (const issue of parsed.error.issues) {
    console.error(`  ${issue.path.join(".")}: ${issue.message}`);
  }
  process.exit(1);
}

export const config = parsed.data;
export type Config = typeof config;
