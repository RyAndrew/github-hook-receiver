import { db } from "./db";

// ── Types ─────────────────────────────────────────────────────────────────────

export interface WebhookRequestInsert {
  requestId: string; // Fastify request.id — matches reqId in pino log lines
  createdAt: string;
  ip: string;
  ref?: string | null;
  repo?: string | null;
  commitId?: string | null;
  commitMessage?: string | null;
  signatureValid: boolean;
  branchMatched?: boolean | null;
  responseStatus: number;
  responseBody?: string | null;
}

export interface DeployRunInsert {
  webhookRequestId: number;
  command: string;
  stdout?: string | null;
  stderr?: string | null;
  exitCode?: number | null;
  durationMs?: number | null;
  error?: string | null;
}

// ── Inserts ───────────────────────────────────────────────────────────────────

/** Persists an inbound webhook request record. Returns the new row id. */
export async function insertWebhookRequest(
  data: WebhookRequestInsert
): Promise<number> {
  const [id] = await db("webhook_requests").insert({
    request_id: data.requestId,
    created_at: data.createdAt,
    ip: data.ip,
    ref: data.ref ?? null,
    repo: data.repo ?? null,
    commit_id: data.commitId ?? null,
    commit_message: data.commitMessage ?? null,
    signature_valid: data.signatureValid ? 1 : 0,
    branch_matched:
      data.branchMatched == null ? null : data.branchMatched ? 1 : 0,
    response_status: data.responseStatus,
    response_body: data.responseBody ?? null,
  });
  return id as number;
}

/** Persists the output of an SSH deploy run. */
export async function insertDeployRun(data: DeployRunInsert): Promise<void> {
  await db("deploy_runs").insert({
    webhook_request_id: data.webhookRequestId,
    created_at: new Date().toISOString(),
    command: data.command,
    stdout: data.stdout ?? null,
    stderr: data.stderr ?? null,
    exit_code: data.exitCode ?? null,
    duration_ms: data.durationMs ?? null,
    error: data.error ?? null,
  });
}
