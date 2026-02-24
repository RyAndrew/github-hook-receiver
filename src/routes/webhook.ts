import { FastifyInstance, FastifyRequest, FastifyReply } from "fastify";
import { z } from "zod";
import { config } from "../config";
import { verifySignature } from "../lib/verify";
import { runRemoteCommand } from "../lib/ssh";

const pushPayloadSchema = z.object({
  ref: z.string(),
  repository: z.object({
    full_name: z.string(),
  }),
  head_commit: z
    .object({
      id: z.string(),
      message: z.string(),
    })
    .nullable()
    .optional(),
});

async function deploy(log: (msg: string) => void): Promise<void> {
  const result = await runRemoteCommand(
    {
      host: config.SSH_HOST,
      port: config.SSH_PORT,
      username: config.SSH_USER,
      privateKeyPath: config.SSH_PRIVATE_KEY_PATH,
      timeoutMs: config.SSH_TIMEOUT_MS,
    },
    config.DEPLOY_COMMAND,
    log
  );

  if (result.code !== 0) {
    throw new Error(`Deploy command exited with code ${result.code}`);
  }
}

export async function webhookRoute(fastify: FastifyInstance): Promise<void> {
  fastify.post(
    "/webhook",
    {
      config: { rawBody: true },
    },
    async (request: FastifyRequest, reply: FastifyReply) => {
      // 1. Verify HMAC signature
      const rawBody = (request as FastifyRequest & { rawBody?: Buffer }).rawBody;
      const signature = request.headers["x-hub-signature-256"] as
        | string
        | undefined;

      if (!rawBody || !verifySignature(rawBody, signature, config.WEBHOOK_SECRET)) {
        request.log.warn("Rejected webhook: invalid or missing signature");
        return reply.status(401).send({ error: "Invalid signature" });
      }

      // 2. Parse and validate payload
      const parsed = pushPayloadSchema.safeParse(request.body);
      if (!parsed.success) {
        request.log.warn({ issues: parsed.error.issues }, "Rejected webhook: invalid payload");
        return reply.status(400).send({ error: "Invalid payload" });
      }

      const { ref, repository, head_commit } = parsed.data;

      // 3. Filter branch
      if (ref !== config.DEPLOY_BRANCH) {
        request.log.info(
          { ref },
          `Ignored push to '${ref}' (watching '${config.DEPLOY_BRANCH}')`
        );
        return reply.status(200).send({ status: "ignored", ref });
      }

      request.log.info(
        { repo: repository.full_name, commit: head_commit?.id, ref },
        "Received deployable push event"
      );

      const log = (msg: string) => request.log.info(msg);

      if (config.ASYNC_DEPLOY) {
        // Fire-and-forget: respond immediately, deploy in background
        reply.status(200).send({ status: "accepted" });

        deploy(log).catch((err: Error) => {
          request.log.error({ err: err.message }, "Async deploy failed");
        });
      } else {
        // Wait for deploy and return result
        try {
          await deploy(log);
          return reply.status(200).send({ status: "deployed" });
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          request.log.error({ err: message }, "Synchronous deploy failed");
          return reply.status(500).send({ error: "Deploy failed", detail: message });
        }
      }
    }
  );
}
