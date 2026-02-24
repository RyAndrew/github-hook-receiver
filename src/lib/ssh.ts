import { readFileSync } from "fs";
import { Client } from "ssh2";

export interface SshOptions {
  host: string;
  port: number;
  username: string;
  privateKeyPath: string;
  timeoutMs: number;
}

export interface SshResult {
  stdout: string;
  stderr: string;
  code: number;
}

/**
 * Executes a command on a remote host via SSH using private key authentication.
 * Streams stdout/stderr to the provided logger as they arrive, then resolves
 * with the full output and exit code.
 */
export function runRemoteCommand(
  options: SshOptions,
  command: string,
  log: (msg: string) => void
): Promise<SshResult> {
  return new Promise((resolve, reject) => {
    const conn = new Client();
    let stdout = "";
    let stderr = "";

    const privateKey = readFileSync(options.privateKeyPath);

    const cleanup = (err?: Error) => {
      conn.end();
      if (err) reject(err);
    };

    const timer = setTimeout(() => {
      cleanup(new Error(`SSH connection timed out after ${options.timeoutMs}ms`));
    }, options.timeoutMs);

    conn
      .on("ready", () => {
        clearTimeout(timer);
        log(`[ssh] Connected to ${options.host}:${options.port}, running command`);

        conn.exec(command, (err, stream) => {
          if (err) {
            cleanup(err);
            return;
          }

          stream
            .on("close", (code: number | null) => {
              const exitCode = code ?? 1;
              log(`[ssh] Command exited with code ${exitCode}`);
              conn.end();
              resolve({ stdout, stderr, code: exitCode });
            })
            .on("data", (chunk: Buffer) => {
              const text = chunk.toString();
              stdout += text;
              log(`[ssh:stdout] ${text.trimEnd()}`);
            })
            .stderr.on("data", (chunk: Buffer) => {
              const text = chunk.toString();
              stderr += text;
              log(`[ssh:stderr] ${text.trimEnd()}`);
            });
        });
      })
      .on("error", (err) => {
        clearTimeout(timer);
        cleanup(err);
      })
      .connect({
        host: options.host,
        port: options.port,
        username: options.username,
        privateKey,
        readyTimeout: options.timeoutMs,
      });
  });
}
