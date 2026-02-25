import Fastify, { FastifyRequest } from "fastify";
import formbody from "@fastify/formbody";
import { config } from "./config";
import { initDb } from "./lib/db";
import { webhookRoute } from "./routes/webhook";

const fastify = Fastify({
  logger: {
    transport:
      process.env.NODE_ENV !== "production"
        ? { target: "pino-pretty", options: { translateTime: "HH:MM:ss", ignore: "pid,hostname" } }
        : undefined,
  },
});

// Capture raw body before JSON parsing so signature verification has access to it.
// Fastify v5 content-type parsers must return a value or throw (no callback).
fastify.addContentTypeParser(
  "application/json",
  { parseAs: "buffer" },
  (req: FastifyRequest & { rawBody?: Buffer }, body: Buffer) => {
    req.rawBody = body;
    return JSON.parse(body.toString()) as unknown;
  }
);

fastify.register(formbody);
fastify.register(webhookRoute);

fastify.get("/health", async () => ({ status: "ok" }));

const start = async () => {
  try {
    await initDb();
    fastify.log.info(`Database ready at ${config.DB_PATH}`);
    await fastify.listen({ port: config.PORT, host: "0.0.0.0" });
  } catch (err) {
    fastify.log.error(err);
    process.exit(1);
  }
};

start();
