#!/usr/bin/env node

import { loadConfig } from "../src/adb2mqtt/config.mjs";
import { createAdbClientFactory, ensureAdbServer } from "../src/adb2mqtt/adb-client.mjs";
import { createLogger } from "../src/adb2mqtt/log.mjs";
import { createMqttTransport } from "../src/adb2mqtt/mqtt-transport.mjs";
import { Adb2MqttService } from "../src/adb2mqtt/service.mjs";

const logger = createLogger(process.env.LOG_LEVEL ?? "info");

async function main() {
  const config = loadConfig(process.env);
  await ensureAdbServer(config, logger);

  const mqtt = createMqttTransport(config, logger);
  const adbFactory = createAdbClientFactory(config);
  const service = new Adb2MqttService({ config, mqtt, adbFactory, logger });

  const shutdown = async (signal) => {
    logger.info("shutdown requested", { signal });
    await service.stop();
  };

  process.once("SIGTERM", () => void shutdown("SIGTERM"));
  process.once("SIGINT", () => void shutdown("SIGINT"));

  await service.start();
}

main().catch((error) => {
  logger.error("adb2mqtt failed", { error: error instanceof Error ? error.message : String(error) });
  process.exitCode = 1;
});
