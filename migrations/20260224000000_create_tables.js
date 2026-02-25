/**
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
exports.up = async function (knex) {
  await knex.schema.createTable("webhook_requests", (t) => {
    t.increments("id");
    t.text("request_id").nullable(); // Fastify request.id — matches reqId in pino log lines
    t.text("created_at").notNullable();
    t.text("ip").notNullable();
    t.text("ref").nullable();
    t.text("repo").nullable();
    t.text("commit_id").nullable();
    t.text("commit_message").nullable();
    t.integer("signature_valid").notNullable(); // 0 | 1
    t.integer("branch_matched").nullable();      // 0 | 1 | null
    t.integer("response_status").notNullable();
    t.text("response_body").nullable();
  });

  await knex.schema.createTable("deploy_runs", (t) => {
    t.increments("id");
    t.integer("webhook_request_id").notNullable(); // soft FK — no constraint for resilience
    t.text("created_at").notNullable();
    t.text("command").notNullable();
    t.text("stdout").nullable();
    t.text("stderr").nullable();
    t.integer("exit_code").nullable();
    t.integer("duration_ms").nullable();
    t.text("error").nullable();
  });
};

/**
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
exports.down = async function (knex) {
  await knex.schema.dropTable("deploy_runs");
  await knex.schema.dropTable("webhook_requests");
};
