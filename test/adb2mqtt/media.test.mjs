import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parseMediaSession } from "../../src/adb2mqtt/parsers.mjs";

const fixtureDir = fileURLToPath(new URL("./fixtures", import.meta.url));

const expected = {
  "netflix-playing.dumpsys": {
    package: "com.netflix.ninja",
    state: "playing",
    position_ms: 142000,
    duration_ms: 5460000,
    metadata: {
      title: "Blade Runner 2049",
      artist: null,
      album: null,
      subtitle: null,
      art_uri: null
    },
    actions: ["play", "pause", "seek_to"]
  },
  "netflix-paused.dumpsys": {
    package: "com.netflix.ninja",
    state: "paused",
    position_ms: 245000,
    duration_ms: 5460000,
    metadata: {
      title: "Blade Runner 2049",
      artist: null,
      album: null,
      subtitle: null,
      art_uri: null
    },
    actions: ["play", "pause", "seek_to"]
  },
  "amazon-prime.dumpsys": {
    package: "com.amazon.amazonvideo.livingroom",
    state: "playing",
    position_ms: 1000,
    duration_ms: 3600000,
    metadata: {
      title: "The Expanse",
      artist: "Prime Video",
      album: null,
      subtitle: null,
      art_uri: null
    },
    actions: ["play", "pause", "seek_to"]
  },
  "plex-subtitle.dumpsys": {
    package: "com.plexapp.android",
    state: "playing",
    position_ms: 90000,
    duration_ms: 1320000,
    metadata: {
      title: "The One Where Everybody Finds Out",
      artist: null,
      album: "Friends",
      subtitle: "Friends - S05E14",
      art_uri: null
    },
    actions: ["play", "pause", "skip_next", "skip_prev", "seek_to"]
  },
  "movistar-empty.dumpsys": {
    package: "es.movistarplus.androidtv",
    state: "playing",
    position_ms: 0,
    duration_ms: null,
    metadata: {
      title: null,
      artist: null,
      album: null,
      subtitle: null,
      art_uri: null
    },
    actions: ["play", "pause"]
  }
};

describe("media-session golden fixtures", () => {
  for (const [name, output] of Object.entries(expected)) {
    it(`normalises ${name}`, () => {
      const fixture = readFileSync(join(fixtureDir, name), "utf8");
      expect(parseMediaSession(fixture)).toEqual(output);
    });
  }

  it("fails if a fixture lacks a paired assertion", () => {
    const fixtureNames = readdirSync(fixtureDir).filter((name) => name.endsWith(".dumpsys")).sort();
    expect(fixtureNames).toEqual(Object.keys(expected).sort());
  });
});
