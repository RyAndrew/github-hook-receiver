import "dotenv/config";
import { z } from "zod";

const envSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),

  WEBHOOK_SECRET: z.string().min(1, "WEBHOOK_SECRET is required"),

  SSH_HOST: z.string().min(1, "SSH_HOST is required"),
  SSH_PORT: z.coerce.number().int().min(1).max(65535).default(22),
  SSH_USER: z.string().min(1, "SSH_USER is required"),
  SSH_PRIVATE_KEY_PATH: z.string().min(1, "SSH_PRIVATE_KEY_PATH is required"),
  SSH_TIMEOUT_MS: z.coerce.number().int().positive().default(30_000),

  DEPLOY_COMMAND: z.string().min(1, "DEPLOY_COMMAND is required"),
  DEPLOY_BRANCH: z.string().default("refs/heads/main"),

  ASYNC_DEPLOY: z
    .enum(["true", "false"])
    .transform((v) => v === "true")
    .default("true"),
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
