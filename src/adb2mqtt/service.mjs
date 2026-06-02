import { BASE_TOPIC } from "./constants.mjs";
import { executeCommand, parseCommand } from "./commands.mjs";
import { errorEvent } from "./errors.mjs";
import { parseForeground, parseInfo, parseMediaSession, parseScreen } from "./parsers.mjs";
import { HostQueue } from "./queue.mjs";

export class Adb2MqttService {
  constructor({ config, mqtt, adbFactory, logger }) {
    this.config = config;
    this.mqtt = mqtt;
    this.adbFactory = adbFactory;
    this.logger = logger;
    this.hosts = new Map();
    this.started = false;

    for (const hostConfig of config.hosts) {
      this.hosts.set(hostConfig.label, new HostRuntime({ service: this, hostConfig }));
    }
  }

  async start() {
    if (this.started) return;
    this.started = true;

    this.mqtt.onMessage((topic, payload, packet) => void this.#handleMessage(topic, payload, packet));
    await this.mqtt.onceConnect();
    await this.mqtt.publish(`${BASE_TOPIC}/availability`, "online", { retain: true });
    await this.mqtt.publish(`${BASE_TOPIC}/hosts`, this.#hostsPayload(), { retain: true });
    await this.mqtt.subscribe(`${BASE_TOPIC}/+/cmd/#`);

    for (const host of this.hosts.values()) {
      host.start();
    }
  }

  async stop() {
    if (!this.started) return;
    this.started = false;

    const publishes = [this.mqtt.publish(`${BASE_TOPIC}/availability`, "offline", { retain: true })];
    for (const host of this.hosts.values()) {
      host.stop();
      publishes.push(this.mqtt.publish(host.topic("availability"), "offline", { retain: true }));
      publishes.push(host.disconnect().catch(() => undefined));
    }
    await Promise.race([Promise.allSettled(publishes), sleep(1000)]);
    await this.mqtt.end();
  }

  async publishHostState(host, topic, payload, options = {}) {
    await this.mqtt.publish(host.topic(topic), payload, { retain: true, ...options });
  }

  async publishHostEvent(host, topic, payload) {
    await this.mqtt.publish(host.topic(topic), payload, { retain: false });
  }

  async publishBridgeEvent(topic, payload) {
    await this.mqtt.publish(`${BASE_TOPIC}/${topic}`, payload, { retain: false });
  }

  async publishHosts() {
    await this.mqtt.publish(`${BASE_TOPIC}/hosts`, this.#hostsPayload(), { retain: true });
  }

  async #handleMessage(topic, payload, packet) {
    if (this.config.mqttIgnoreRetainedCommands && packet?.retain) {
      this.logger.warn("ignored retained command", { topic });
      return;
    }

    const parsed = parseCommand(topic, payload, new Set(this.hosts.keys()));
    if (!parsed) return;

    const host = this.hosts.get(parsed.label);
    try {
      await executeCommand({
        command: parsed,
        host,
        config: this.config,
        publishResponse: (requestId, response) => this.publishHostEvent(host, `response/${requestId}`, response),
        publishError: (error) => host.publishError(error.code || "command_error", error.message)
      });
    } catch (error) {
      await host.publishError(error.code || "command_error", error.message);
    }
  }

  #hostsPayload() {
    return [...this.hosts.values()].map((host) => ({
      label: host.hostConfig.label,
      host: host.hostConfig.host,
      port: host.hostConfig.port,
      state: host.state
    }));
  }
}

export class HostRuntime {
  constructor({ service, hostConfig }) {
    this.service = service;
    this.config = service.config;
    this.hostConfig = hostConfig;
    this.adb = service.adbFactory(hostConfig);
    this.state = "offline";
    this.lastPublished = new Map();
    this.timers = new Set();
    this.stopped = false;
    this.backoffMs = this.config.reconnectBackoffMs;
    this.queue = new HostQueue({
      timeoutMs: this.config.commandTimeoutMs,
      onTimeout: () => void this.markDisconnected("timeout")
    });
  }

  topic(suffix) {
    return `${BASE_TOPIC}/${this.hostConfig.label}/${suffix}`;
  }

  start() {
    this.stopped = false;
    void this.connectLoop();
  }

  stop() {
    this.stopped = true;
    for (const timer of this.timers) clearInterval(timer);
    this.timers.clear();
  }

  run(name, task) {
    return this.queue.enqueue(name, task);
  }

  disconnect() {
    return this.adb.disconnect?.();
  }

  async connectLoop() {
    while (!this.stopped) {
      try {
        await this.run("connect", () => this.adb.connect());
        await this.setState("connected");
        await this.publishAvailability("online");
        this.backoffMs = this.config.reconnectBackoffMs;
        await this.refreshAll(true);
        this.registerPolling();
        return;
      } catch (error) {
        if (error.code === "unauthorized") {
          await this.setState("unauthorized");
          await this.publishAvailability("online");
          await this.publishError("unauthorized", "ADB device is unauthorized; accept the debugging prompt on the device");
          await sleep(this.config.unauthorizedBackoffMs);
        } else {
          await this.markDisconnected(error.code || "disconnected", error.message);
          await sleep(this.backoffMs);
          this.backoffMs = Math.min(this.backoffMs * 2, this.config.reconnectMaxMs);
        }
      }
    }
  }

  registerPolling() {
    for (const timer of this.timers) clearInterval(timer);
    this.timers.clear();
    this.addPoll(this.config.pollForegroundMs, () => this.getForeground(false));
    this.addPoll(this.config.pollMediaMs, () => this.getMedia(false));
    this.addPoll(this.config.pollScreenMs, () => this.getScreen(false));
  }

  addPoll(ms, fn) {
    if (ms <= 0) return;
    const timer = setInterval(() => void fn().catch((error) => this.handleAdbError(error)), ms);
    this.timers.add(timer);
  }

  async refreshAll(force) {
    await Promise.allSettled([this.getInfo(force), this.getForeground(force), this.getMedia(force), this.getScreen(force)]);
  }

  async getInfo(force) {
    const props = await this.run("get-info", () => this.adb.shell("getprop"));
    const info = parseInfo(props, this.hostConfig);
    await this.publishState("info", info, force);
    return info;
  }

  async getForeground(force) {
    const output = await this.run("get-foreground", () => this.adb.shell("dumpsys window windows"));
    const foreground = parseForeground(output);
    if (foreground.package !== null) await this.publishState("foreground-package", foreground.package, force);
    await this.publishState("foreground-activity", foreground.activity, force);
    return foreground;
  }

  async getMedia(force) {
    const output = await this.run("get-media", () => this.adb.shell("dumpsys media_session"));
    const media = parseMediaSession(output);
    await this.publishState("media-session", media, force);
    return media;
  }

  async getScreen(force) {
    const output = await this.run("get-screen", () => this.adb.shell("dumpsys power"));
    const state = parseScreen(output);
    await this.publishState("screen", state.screen, force);
    await this.publishState("awake", state.awake, force);
    return state;
  }

  async publishState(topic, payload, force = false) {
    const serialized = JSON.stringify(payload);
    if (!force && this.lastPublished.get(topic) === serialized) return;
    this.lastPublished.set(topic, serialized);
    await this.service.publishHostState(this, topic, typeof payload === "string" ? payload : payload);
  }

  async setState(state) {
    this.state = state;
    await this.publishState("state", state, true);
    await this.service.publishHosts();
  }

  async publishAvailability(value) {
    await this.publishState("availability", value, true);
  }

  async markDisconnected(code = "disconnected", message = "ADB device disconnected") {
    this.stopPollingOnly();
    await this.setState("disconnected");
    await this.publishAvailability("offline");
    if (code !== "timeout") await this.publishError(code, message);
    if (!this.stopped) void this.connectLoop();
  }

  stopPollingOnly() {
    for (const timer of this.timers) clearInterval(timer);
    this.timers.clear();
  }

  async handleAdbError(error) {
    await this.markDisconnected(error.code || "disconnected", error.message);
  }

  async publishError(code, message, context = {}) {
    await this.service.publishHostEvent(
      this,
      "event/error",
      errorEvent({ scope: "host", host: this.hostConfig.label, code, message, context })
    );
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
