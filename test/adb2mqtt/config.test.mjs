import { describe, expect, it } from "vitest";
import { loadConfig, parseHosts, sanitiseLabel } from "../../src/adb2mqtt/config.mjs";

describe("config", () => {
  it("sanitises labels with the documented rules", () => {
    expect(sanitiseLabel(" Fire TV_Main.Room:5555 ")).toBe("fire-tv-main-room-5555");
    expect(sanitiseLabel("ABC".repeat(20))).toHaveLength(32);
  });

  it("refuses post-sanitisation label collisions and names both raw inputs", () => {
    expect(() => parseHosts("Fire TV@192.0.2.1:5555,fire_tv@192.0.2.2:5555")).toThrow(
      /Fire TV@192\.0\.2\.1:5555.*fire_tv@192\.0\.2\.2:5555.*fire-tv/
    );
  });

  it("refuses empty labels", () => {
    expect(() => parseHosts("!!!@192.0.2.1:5555")).toThrow(/empty label/);
  });

  it("does not expose MQTT_ADB_BASE_TOPIC", () => {
    const config = loadConfig({ ADB_HOSTS: "firetv@192.0.2.1:5555", MQTT_ADB_BASE_TOPIC: "bad/topic" });
    expect(config).not.toHaveProperty("mqttAdbBaseTopic");
  });
});
