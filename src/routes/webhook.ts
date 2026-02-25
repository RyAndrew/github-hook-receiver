import { FastifyInstance, FastifyRequest, FastifyReply } from "fastify";
import { z } from "zod";
import { config } from "../config";
import { verifySignature } from "../lib/verify";
import { runRemoteCommand, SshResult } from "../lib/ssh";
import { insertWebhookRequest, insertDeployRun } from "../lib/accessLog";

const pushPayloadSchema = z.object({
  ref: z.string(),
  repository: z.object({ full_name: z.string() }),
  head_commit: z
    .object({ id: z.string(), message: z.string() })
    .nullable()
    .optional(),
});

/** Run the configured deploy command on the remote host. */
async function runDeploy(log: (msg: string) => void): Promise<SshResult> {
  return runRemoteCommand(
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
}

/** Insert a deploy_run row, swallowing DB errors so they never surface to callers. */
async function logDeployRun(
  webhookRequestId: number,
  result: Partial<SshResult>,
  durationMs: number,
  error: string | null,
  onError: (msg: string) => void
): Promise<void> {
  await insertDeployRun({
    webhookRequestId,
    command: config.DEPLOY_COMMAND,
    stdout: result.stdout ?? null,
    stderr: result.stderr ?? null,
    exitCode: result.code ?? null,
    durationMs,
    error,
  }).catch((err: Error) =>
    onError(`[db] Failed to persist deploy run: ${err.message}`)
  );
}

export async function webhookRoute(fastify: FastifyInstance): Promise<void> {
  fastify.post(
    "/webhook",
    { config: { rawBody: true } },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const createdAt = new Date().toISOString();
      const requestId = String(request.id); // matches reqId in pino log output
      const ip = request.ip;
      const log = (msg: string) => request.log.info(msg);

      // ── Helper: persist a webhook_request row and swallow DB errors ──────────
      const logRequest = async (
        data: Parameters<typeof insertWebhookRequest>[0]
      ): Promise<number> => {
        try {
          return await insertWebhookRequest(data);
        } catch (err) {
          request.log.error(
            { err: (err as Error).message },
            "[db] Failed to persist webhook request"
          );
          return -1;
        }
      };

      // ── 1. Verify HMAC signature ──────────────────────────────────────────────
      const rawBody = (request as FastifyRequest & { rawBody?: Buffer }).rawBody;
      const signature = request.headers["x-hub-signature-256"] as
        | string
        | undefined;

      if (!rawBody || !verifySignature(rawBody, signature, config.WEBHOOK_SECRET)) {
        request.log.warn("Rejected webhook: invalid or missing signature");
        await logRequest({
          requestId,
          createdAt,
          ip,
          signatureValid: false,
          responseStatus: 401,
          responseBody: JSON.stringify({ error: "Invalid signature" }),
        });
        return reply.status(401).send({ error: "Invalid signature" });
      }

      // ── 2. Validate payload ───────────────────────────────────────────────────
      const parsed = pushPayloadSchema.safeParse(request.body);
      if (!parsed.success) {
        request.log.warn(
          { issues: parsed.error.issues },
          "Rejected webhook: invalid payload"
        );
        await logRequest({
          requestId,
          createdAt,
          ip,
          signatureValid: true,
          responseStatus: 400,
          responseBody: JSON.stringify({ error: "Invalid payload" }),
        });
        return reply.status(400).send({ error: "Invalid payload" });
      }

      const { ref, repository, head_commit } = parsed.data;

      const baseLog = {
        requestId,
        createdAt,
        ip,
        signatureValid: true,
        ref,
        repo: repository.full_name,
        commitId: head_commit?.id ?? null,
        commitMessage: head_commit?.message ?? null,
      };

      // ── 3. Filter branch ──────────────────────────────────────────────────────
      if (ref !== config.DEPLOY_BRANCH) {
        request.log.info(
          { ref },
          `Ignored push to '${ref}' (watching '${config.DEPLOY_BRANCH}')`
        );
        const body = { status: "ignored", ref };
        await logRequest({
          ...baseLog,
          branchMatched: false,
          responseStatus: 200,
          responseBody: JSON.stringify(body),
        });
        return reply.status(200).send(body);
      }

      request.log.info(
        { repo: repository.full_name, commit: head_commit?.id, ref },
        "Received deployable push event"
      );

      // ── 4a. Async deploy: respond immediately, run in background ──────────────
      if (config.ASYNC_DEPLOY) {
        const dbRowId = await logRequest({
          ...baseLog,
          branchMatched: true,
          responseStatus: 200,
          responseBody: JSON.stringify({ status: "accepted" }),
        });

        reply.status(200).send({ status: "accepted" });

        // Fire-and-forget — unhandled rejections are caught explicitly
        (async () => {
          const startedAt = Date.now();
          let sshResult: SshResult | undefined;
          let deployError: string | null = null;

          try {
            sshResult = await runDeploy(log);
            if (sshResult.code !== 0) {
              deployError = `Command exited with code ${sshResult.code}`;
              log(`[deploy] ${deployError}`);
            }
          } catch (err) {
            deployError =
              err instanceof Error ? err.message : String(err);
            log(`[deploy] SSH error: ${deployError}`);
          }

          await logDeployRun(
            dbRowId,
            sshResult ?? {},
            Date.now() - startedAt,
            deployError,
            log
          );
        })();

        return;
      }

      // ── 4b. Sync deploy: wait for result before responding ────────────────────
      const startedAt = Date.now();
      let sshResult: SshResult | undefined;
      let deployError: string | null = null;

      try {
        sshResult = await runDeploy(log);
        if (sshResult.code !== 0) {
          deployError = `Command exited with code ${sshResult.code}`;
        }
      } catch (err) {
        deployError = err instanceof Error ? err.message : String(err);
        log(`[deploy] SSH error: ${deployError}`);
      }

      const durationMs = Date.now() - startedAt;
      const success = sshResult?.code === 0;
      const responseStatus = success ? 200 : 500;
      const responseBody = success
        ? { status: "deployed" }
        : { error: "Deploy failed", detail: deployError };

      const dbRowId = await logRequest({
        ...baseLog,
        branchMatched: true,
        responseStatus,
        responseBody: JSON.stringify(responseBody),
      });

      await logDeployRun(
        dbRowId,
        sshResult ?? {},
        durationMs,
        deployError,
        log
      );

      return reply.status(responseStatus).send(responseBody);
    }
  );
}
