import { describe, expect, it, vi } from "vitest";
import { executeCommand, parseCommand, resolveKey } from "../../src/adb2mqtt/commands.mjs";

function host() {
  return {
    adb: {
      keyevent: vi.fn(),
      launch: vi.fn(),
      shell: vi.fn()
    },
    run: (_name, task) => task(),
    getForeground: vi.fn(async () => ({ package: "a.b", activity: "a.b/.Main" })),
    getMedia: vi.fn(async () => ({ package: "a.b" })),
    getInfo: vi.fn(async () => ({ model: "x" }))
  };
}

describe("commands", () => {
  it("resolves friendly and raw key codes", () => {
    expect(resolveKey("HOME")).toBe("KEYCODE_HOME");
    expect(resolveKey("KEYCODE_HOME")).toBe("KEYCODE_HOME");
    expect(() => resolveKey("NOPE")).toThrow(/Unknown key/);
  });

  it("parses command topics under the fixed base topic", () => {
    expect(parseCommand("home/adb/firetv/cmd/key", Buffer.from("HOME"), new Set(["firetv"]))).toMatchObject({
      label: "firetv",
      verb: "key",
      payload: "HOME"
    });
    expect(parseCommand("custom/adb/firetv/cmd/key", Buffer.from("HOME"), new Set(["firetv"]))).toBeNull();
  });

  it("routes launch package and activity forms", async () => {
    const runtime = host();
    await executeCommand({
      command: { verb: "launch", payload: "com.netflix.ninja" },
      host: runtime,
      config: {},
      publishResponse: vi.fn(),
      publishError: vi.fn()
    });
    await executeCommand({
      command: { verb: "launch", payload: "com.netflix.ninja/.MainActivity" },
      host: runtime,
      config: {},
      publishResponse: vi.fn(),
      publishError: vi.fn()
    });
    expect(runtime.adb.launch).toHaveBeenNthCalledWith(1, "com.netflix.ninja");
    expect(runtime.adb.launch).toHaveBeenNthCalledWith(2, "com.netflix.ninja/.MainActivity");
  });

  it("gates app management and reboot", async () => {
    await expect(
      executeCommand({
        command: { verb: "clear", payload: "com.example" },
        host: host(),
        config: { allowAppMgmt: false },
        publishResponse: vi.fn(),
        publishError: vi.fn()
      })
    ).rejects.toMatchObject({ code: "app_mgmt_disabled" });

    await expect(
      executeCommand({
        command: { verb: "reboot", payload: "" },
        host: host(),
        config: { allowReboot: false },
        publishResponse: vi.fn(),
        publishError: vi.fn()
      })
    ).rejects.toMatchObject({ code: "reboot_disabled" });
  });

  it("publishes shell-disabled refusal on event/error path", async () => {
    const publishError = vi.fn();
    await executeCommand({
      command: { verb: "shell", payload: { request_id: "r1", command: "id" } },
      host: host(),
      config: { allowShell: false },
      publishResponse: vi.fn(),
      publishError
    });
    expect(publishError).toHaveBeenCalledWith(expect.objectContaining({ code: "shell_disabled" }));
  });

  it("publishes shell responses on response/request_id", async () => {
    const runtime = host();
    runtime.adb.shell.mockResolvedValue("ok\n");
    const publishResponse = vi.fn();
    await executeCommand({
      command: { verb: "shell", payload: { request_id: "r1", command: "echo ok" } },
      host: runtime,
      config: { allowShell: true },
      publishResponse,
      publishError: vi.fn()
    });
    expect(publishResponse).toHaveBeenCalledWith("r1", {
      request_id: "r1",
      exit_code: 0,
      stdout: "ok\n",
      stderr: ""
    });
  });

  it("supports per-batch delay_ms for key-batch", async () => {
    const runtime = host();
    await executeCommand({
      command: { verb: "key-batch", payload: { keys: ["HOME", "BACK"], delay_ms: 0 } },
      host: runtime,
      config: {},
      publishResponse: vi.fn(),
      publishError: vi.fn()
    });
    expect(runtime.adb.keyevent).toHaveBeenCalledWith("KEYCODE_HOME");
    expect(runtime.adb.keyevent).toHaveBeenCalledWith("KEYCODE_BACK");
  });
});
