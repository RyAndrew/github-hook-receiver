import { createHmac, timingSafeEqual } from "crypto";

/**
 * Verifies the X-Hub-Signature-256 header sent by GitHub.
 * Uses timing-safe comparison to prevent timing attacks.
 */
export function verifySignature(
  rawBody: Buffer,
  signatureHeader: string | undefined,
  secret: string
): boolean {
  if (!signatureHeader) return false;

  const digest = `sha256=${createHmac("sha256", secret)
    .update(rawBody)
    .digest("hex")}`;

  const sigBuf = Buffer.from(signatureHeader);
  const digestBuf = Buffer.from(digest);

  if (sigBuf.length !== digestBuf.length) return false;

  return timingSafeEqual(sigBuf, digestBuf);
}
