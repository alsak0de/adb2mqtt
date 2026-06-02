import { randomUUID } from "node:crypto";
import { FRIENDLY_KEYS } from "./constants.mjs";

export function resolveKey(value) {
  const key = String(value).trim().toUpperCase();
  if (FRIENDLY_KEYS[key]) return FRIENDLY_KEYS[key];
  if (/^KEYCODE_[A-Z0-9_]+$/.test(key)) return key;
  throw commandError("unknown_key", `Unknown key "${value}"`);
}

export function parseCommand(topic, payload, hostLabels) {
  const parts = topic.split("/");
  if (parts.length < 5 || parts[0] !== "home" || parts[1] !== "adb") return null;
  const label = parts[2];
  if (!hostLabels.has(label) || parts[3] !== "cmd") return null;
  return {
    label,
    verb: parts.slice(4).join("/"),
    payload: parsePayload(payload)
  };
}

export async function executeCommand({ command, host, config, publishResponse, publishError }) {
  const { verb, payload } = command;
  switch (verb) {
    case "key":
      return host.run("key", () => host.adb.keyevent(resolveKey(asString(payload))));
    case "key-batch":
      return executeKeyBatch({ payload, host });
    case "text":
      return host.run("text", () => host.adb.text(asString(payload)));
    case "launch":
      return host.run("launch", () => host.adb.launch(asString(payload)));
    case "stop":
      return host.run("stop", () => host.adb.stop(asString(payload)));
    case "clear":
      requireAllowed(config.allowAppMgmt, "app_mgmt_disabled", "ADB_ALLOW_APP_MGMT=false");
      return host.run("clear", () => host.adb.clear(asString(payload)));
    case "install":
      requireAllowed(config.allowAppMgmt, "app_mgmt_disabled", "ADB_ALLOW_APP_MGMT=false");
      return host.run("install", () => host.adb.install(asString(payload)));
    case "uninstall":
      requireAllowed(config.allowAppMgmt, "app_mgmt_disabled", "ADB_ALLOW_APP_MGMT=false");
      return host.run("uninstall", () => host.adb.uninstall(asString(payload)));
    case "sleep":
      return host.run("sleep", () => host.adb.keyevent(toBoolean(payload) ? "KEYCODE_SLEEP" : "KEYCODE_WAKEUP"));
    case "reboot":
      requireAllowed(config.allowReboot, "reboot_disabled", "ADB_ALLOW_REBOOT=false");
      return host.run("reboot", () => host.adb.reboot(asString(payload, "")));
    case "shell":
      return executeShell({ payload, host, config, publishResponse, publishError });
    case "get-foreground":
      return publishResponse(requestId(payload), await host.getForeground(true));
    case "get-media":
      return publishResponse(requestId(payload), await host.getMedia(true));
    case "get-info":
      return publishResponse(requestId(payload), await host.getInfo(true));
    default:
      throw commandError("unknown_command", `Unknown command "${verb}"`);
  }
}

async function executeKeyBatch({ payload, host }) {
  const batch = Array.isArray(payload) ? { keys: payload, delay_ms: 100 } : payload;
  if (!Array.isArray(batch.keys)) throw commandError("invalid_payload", "key-batch requires an array or {keys}");
  const delayMs = Number.isFinite(batch.delay_ms) ? batch.delay_ms : 100;

  return host.run("key-batch", async () => {
    for (const key of batch.keys) {
      await host.adb.keyevent(resolveKey(key));
      if (delayMs > 0) await sleep(delayMs);
    }
  });
}

async function executeShell({ payload, host, config, publishResponse, publishError }) {
  const id = requestId(payload);
  if (!config.allowShell) {
    const error = commandError("shell_disabled", "ADB_ALLOW_SHELL=false");
    await publishError(error);
    return;
  }

  const shellCommand = typeof payload === "object" && payload ? payload.command : asString(payload);
  try {
    const stdout = await host.run("shell", () => host.adb.shell(shellCommand));
    await publishResponse(id, { request_id: id, exit_code: 0, stdout, stderr: "" });
  } catch (error) {
    const exitCode = Number.isInteger(error.exitCode) ? error.exitCode : 1;
    const stderr = error.stderr || error.message || String(error);
    await publishResponse(id, { request_id: id, exit_code: exitCode, stdout: error.stdout || "", stderr });
    await publishError(commandError("shell_failed", stderr));
  }
}

function requestId(payload) {
  if (typeof payload === "object" && payload?.request_id) return String(payload.request_id);
  return randomUUID();
}

function asString(value, fallback) {
  if (value == null || value === "") {
    if (fallback !== undefined) return fallback;
    throw commandError("invalid_payload", "Payload must be a non-empty string");
  }
  if (typeof value === "object") throw commandError("invalid_payload", "Payload must be a string");
  return String(value);
}

function toBoolean(value) {
  if (typeof value === "boolean") return value;
  if (/^(1|true|yes|on)$/i.test(String(value))) return true;
  if (/^(0|false|no|off)$/i.test(String(value))) return false;
  throw commandError("invalid_payload", "Payload must be boolean");
}

function parsePayload(buffer) {
  const text = Buffer.isBuffer(buffer) ? buffer.toString() : String(buffer ?? "");
  const trimmed = text.trim();
  if (!trimmed) return "";
  try {
    return JSON.parse(trimmed);
  } catch {
    return text;
  }
}

function requireAllowed(allowed, code, message) {
  if (!allowed) throw commandError(code, message);
}

export function commandError(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
