import { describe, expect, it } from "vitest";
import * as adbkit from "@devicefarmer/adbkit";
import { resolveAdbkitApi } from "../../src/adb2mqtt/adb-client.mjs";

describe("adbkit package smoke", () => {
  it("exposes Adb.createClient and util.readAll in the installed version", () => {
    const { Adb, util } = resolveAdbkitApi(adbkit);

    expect(typeof Adb?.createClient).toBe("function");
    expect(typeof util?.readAll).toBe("function");

    const client = Adb.createClient({ host: "127.0.0.1", port: 5037 });
    expect(typeof client.connect).toBe("function");
    expect(typeof client.listDevices).toBe("function");
    expect(typeof client.getDevice).toBe("function");

    const device = client.getDevice("127.0.0.1:5555");
    expect(typeof device.shell).toBe("function");
    expect(typeof device.install).toBe("function");
    expect(typeof device.uninstall).toBe("function");
    expect(typeof device.reboot).toBe("function");
  });
});
