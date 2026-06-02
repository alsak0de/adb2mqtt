import { spawn } from "node:child_process";
import adbkit from "@devicefarmer/adbkit";

export async function ensureAdbServer(config, logger) {
  const adb = spawn("adb", ["start-server"], {
    env: { ...process.env, ADB_VENDOR_KEYS: config.adbKeyDir },
    stdio: ["ignore", "pipe", "pipe"]
  });

  let stdout = "";
  let stderr = "";
  adb.stdout.on("data", (chunk) => {
    stdout += chunk.toString();
  });
  adb.stderr.on("data", (chunk) => {
    stderr += chunk.toString();
  });

  const exitCode = await new Promise((resolve) => {
    adb.once("close", resolve);
  });

  if (exitCode !== 0) {
    throw new Error(`adb start-server failed: ${stderr || stdout || `exit ${exitCode}`}`);
  }

  logger.debug("adb server ready", { host: config.adbServerHost, port: config.adbServerPort });
}

export function createAdbClientFactory(config) {
  return (hostConfig) => {
    const client = adbkit.createClient({
      host: config.adbServerHost,
      port: config.adbServerPort
    });
    return new AdbHostClient({ client, hostConfig });
  };
}

export class AdbHostClient {
  constructor({ client, hostConfig }) {
    this.client = client;
    this.hostConfig = hostConfig;
  }

  async connect() {
    const result = await this.client.connect(this.hostConfig.host, this.hostConfig.port);
    const devices = await this.client.listDevices();
    const device = devices.find((candidate) => candidate.id === this.hostConfig.serial);
    if (device?.type === "unauthorized") {
      const error = new Error("device unauthorized");
      error.code = "unauthorized";
      throw error;
    }
    return result;
  }

  async disconnect() {
    return this.client.disconnect(this.hostConfig.host, this.hostConfig.port);
  }

  async shell(command) {
    const stream = await this.client.shell(this.hostConfig.serial, command);
    const stdout = await adbkit.util.readAll(stream);
    return stdout.toString();
  }

  async keyevent(keycode) {
    return this.shell(`input keyevent ${shellEscape(keycode)}`);
  }

  async text(value) {
    const escaped = String(value).replace(/%/g, "%25").replace(/\s/g, "%s");
    return this.shell(`input text ${shellEscape(escaped)}`);
  }

  async launch(target) {
    if (target.includes("/")) return this.shell(`am start -n ${shellEscape(target)}`);
    return this.shell(`monkey -p ${shellEscape(target)} 1`);
  }

  async stop(packageName) {
    return this.shell(`am force-stop ${shellEscape(packageName)}`);
  }

  async clear(packageName) {
    return this.shell(`pm clear ${shellEscape(packageName)}`);
  }

  async install(pathOrUrl) {
    return this.client.install(this.hostConfig.serial, pathOrUrl);
  }

  async uninstall(packageName) {
    return this.client.uninstall(this.hostConfig.serial, packageName);
  }

  async reboot(mode) {
    return this.client.reboot(this.hostConfig.serial, mode || undefined);
  }
}

export function shellEscape(value) {
  const text = String(value);
  if (/^[A-Za-z0-9_./:@%+=,-]+$/.test(text)) return text;
  return `'${text.replace(/'/g, "'\\''")}'`;
}
