import { describe, expect, it } from "vitest";
import { maskSecrets } from "../../src/adb2mqtt/log.mjs";

describe("maskSecrets", () => {
  it("masks MQTT passwords and key-like fields", () => {
    expect(
      maskSecrets({
        url: "mqtt://user:secret@example.test:1883",
        adbkey: "private",
        nested: { token: "abc" }
      })
    ).toEqual({
      url: "mqtt://user:***@example.test:1883",
      adbkey: "***",
      nested: { token: "***" }
    });
  });
});
