import mqtt from "mqtt";
import { BASE_TOPIC } from "./constants.mjs";

export function createMqttTransport(config, logger) {
  const client = mqtt.connect(config.mqttUrl, {
    username: config.mqttUsername || undefined,
    password: config.mqttPassword || undefined,
    will: {
      topic: `${BASE_TOPIC}/availability`,
      payload: "offline",
      qos: 1,
      retain: true
    }
  });

  client.on("error", (error) => logger.error("mqtt error", { error: error.message }));

  return {
    onMessage(handler) {
      client.on("message", (topic, payload, packet) => handler(topic, payload, packet));
    },
    onceConnect() {
      if (client.connected) return Promise.resolve();
      return new Promise((resolve) => client.once("connect", resolve));
    },
    subscribe(topic) {
      return new Promise((resolve, reject) => {
        client.subscribe(topic, { qos: 1 }, (error) => (error ? reject(error) : resolve()));
      });
    },
    publish(topic, payload, options = {}) {
      const body = typeof payload === "string" || Buffer.isBuffer(payload) ? payload : JSON.stringify(payload);
      return new Promise((resolve, reject) => {
        client.publish(topic, body, { qos: 1, ...options }, (error) => (error ? reject(error) : resolve()));
      });
    },
    end() {
      return new Promise((resolve) => client.end(false, {}, resolve));
    }
  };
}
