export function loadConfig(env = process.env) {
  const hosts = parseHosts(required(env.ADB_HOSTS, "ADB_HOSTS"));

  return {
    hosts,
    adbServerHost: env.ADB_SERVER_HOST || "127.0.0.1",
    adbServerPort: parseInteger(env.ADB_SERVER_PORT, 5037, "ADB_SERVER_PORT"),
    adbKeyDir: env.ADB_KEY_DIR || "/root/.android",
    mqttUrl: env.MQTT_URL || "mqtt://localhost:1883",
    mqttUsername: env.MQTT_USERNAME || "",
    mqttPassword: env.MQTT_PASSWORD || "",
    mqttPublishRaw: parseBoolean(env.MQTT_PUBLISH_RAW, true),
    mqttIgnoreRetainedCommands: parseBoolean(env.MQTT_IGNORE_RETAINED_COMMANDS, true),
    pollForegroundMs: parseInteger(env.ADB_POLL_FOREGROUND_MS, 5000, "ADB_POLL_FOREGROUND_MS"),
    pollMediaMs: parseInteger(env.ADB_POLL_MEDIA_MS, 5000, "ADB_POLL_MEDIA_MS"),
    pollScreenMs: parseInteger(env.ADB_POLL_SCREEN_MS, 10000, "ADB_POLL_SCREEN_MS"),
    reconnectBackoffMs: parseInteger(env.ADB_RECONNECT_BACKOFF_MS, 1000, "ADB_RECONNECT_BACKOFF_MS"),
    reconnectMaxMs: parseInteger(env.ADB_RECONNECT_MAX_MS, 60000, "ADB_RECONNECT_MAX_MS"),
    unauthorizedBackoffMs: parseInteger(env.ADB_UNAUTHORIZED_BACKOFF_MS, 30000, "ADB_UNAUTHORIZED_BACKOFF_MS"),
    commandTimeoutMs: parseInteger(env.ADB_COMMAND_TIMEOUT_MS, 5000, "ADB_COMMAND_TIMEOUT_MS"),
    allowShell: parseBoolean(env.ADB_ALLOW_SHELL, false),
    allowAppMgmt: parseBoolean(env.ADB_ALLOW_APP_MGMT, false),
    allowReboot: parseBoolean(env.ADB_ALLOW_REBOOT, false),
    logLevel: env.LOG_LEVEL || "info"
  };
}

export function parseHosts(value) {
  const seen = new Map();
  const hosts = value
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean)
    .map((raw) => parseHost(raw));

  if (hosts.length === 0) throw new Error("ADB_HOSTS must contain at least one host");

  for (const host of hosts) {
    const existing = seen.get(host.label);
    if (existing) {
      throw new Error(
        `ADB_HOSTS label collision after sanitisation: "${existing.raw}" and "${host.raw}" both produce "${host.label}"`
      );
    }
    seen.set(host.label, host);
  }

  return hosts;
}

export function sanitiseLabel(value) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32);
}

function parseHost(raw) {
  const at = raw.lastIndexOf("@");
  const labelInput = at >= 0 ? raw.slice(0, at) : raw;
  const target = at >= 0 ? raw.slice(at + 1) : raw;
  const colon = target.lastIndexOf(":");
  if (colon <= 0 || colon === target.length - 1) {
    throw new Error(`Invalid ADB_HOSTS entry "${raw}"; expected [label@]host:port`);
  }

  const host = target.slice(0, colon);
  const port = parseInteger(target.slice(colon + 1), undefined, "ADB_HOSTS port");
  const label = sanitiseLabel(labelInput);
  if (!label) throw new Error(`ADB_HOSTS entry "${raw}" produces an empty label after sanitisation`);

  return { raw, label, host, port, serial: `${host}:${port}` };
}

function required(value, name) {
  if (!value) throw new Error(`${name} is required`);
  return value;
}

function parseInteger(value, fallback, name) {
  if (value == null || value === "") {
    if (fallback === undefined) throw new Error(`${name} is required`);
    return fallback;
  }
  const parsed = Number.parseInt(String(value), 10);
  if (!Number.isFinite(parsed) || parsed < 0) throw new Error(`${name} must be a non-negative integer`);
  return parsed;
}

function parseBoolean(value, fallback) {
  if (value == null || value === "") return fallback;
  if (/^(1|true|yes|on)$/i.test(value)) return true;
  if (/^(0|false|no|off)$/i.test(value)) return false;
  throw new Error(`Invalid boolean value "${value}"`);
}
