import { MEDIA_SHAPE } from "./constants.mjs";

export function parseForeground(output) {
  const text = String(output);
  const match =
    text.match(/mCurrentFocus=Window\{[^}]*\s([A-Za-z0-9_.]+\/[A-Za-z0-9_.$/]+)\}/) ??
    text.match(/mFocusedApp=.*\s([A-Za-z0-9_.]+\/[A-Za-z0-9_.$/]+)/) ??
    text.match(/ACTIVITY\s+([A-Za-z0-9_.]+\/[A-Za-z0-9_.$/]+)/);

  if (!match) return { package: null, activity: null };
  const activity = match[1];
  const packageName = activity.split("/")[0] || null;
  return { package: packageName, activity };
}

export function parseScreen(output) {
  const text = String(output);
  const awake = /mWakefulness=(Awake|Dreaming)|mInteractive=true|Display Power:\s*state=ON/i.test(text);
  const screen = /mScreenOn=true|Display Power:\s*state=ON|mInteractive=true/i.test(text) ? "on" : "off";
  return { screen, awake };
}

export function parseInfo(props, hostConfig) {
  const values = parseProps(props);
  return {
    model: values["ro.product.model"] ?? null,
    manufacturer: values["ro.product.manufacturer"] ?? null,
    android_version: values["ro.build.version.release"] ?? null,
    serial: values["ro.serialno"] ?? hostConfig.serial,
    ip: hostConfig.host,
    port: hostConfig.port
  };
}

export function parseMediaSession(output) {
  const text = String(output ?? "");
  if (!text.trim() || /No sessions|Sessions Stack - have 0/i.test(text)) return {};

  const packageName = pickFirst(text, [
    /package=([A-Za-z0-9_.]+)/,
    /ownerPid=\d+,\s*uid=\d+,\s*package=([A-Za-z0-9_.]+)/,
    /MediaSessionRecord\{[^}]*\s([A-Za-z0-9_.]+)\/[A-Za-z0-9_.]+\s/
  ]);
  if (!packageName) return {};

  const metadata = parseMetadata(text);
  const state = parsePlaybackState(text);
  const actions = parseActions(text);

  return {
    ...cloneShape(),
    package: packageName,
    state,
    position_ms: parseNumber(pickFirst(text, [/position=(\d+)/, /mPosition=(\d+)/])),
    duration_ms: parseNumber(metadata.duration_ms),
    metadata: {
      title: metadata.title ?? null,
      artist: metadata.artist ?? null,
      album: metadata.album ?? null,
      subtitle: metadata.subtitle ?? null,
      art_uri: metadata.art_uri ?? null
    },
    actions
  };
}

function parseMetadata(text) {
  const raw = {};
  const pairs = [
    ["title", /(?:android\.media\.metadata\.TITLE|METADATA_KEY_TITLE)=([^,\n]+)/i],
    ["artist", /(?:android\.media\.metadata\.ARTIST|METADATA_KEY_ARTIST)=([^,\n]+)/i],
    ["album", /(?:android\.media\.metadata\.ALBUM|METADATA_KEY_ALBUM)=([^,\n]+)/i],
    ["subtitle", /(?:android\.media\.metadata\.DISPLAY_SUBTITLE|METADATA_KEY_DISPLAY_SUBTITLE|SUBTITLE)=([^,\n]+)/i],
    ["art_uri", /(?:android\.media\.metadata\.ART_URI|METADATA_KEY_ART_URI)=([^,\n]+)/i],
    ["duration_ms", /(?:android\.media\.metadata\.DURATION|METADATA_KEY_DURATION)=(\d+)/i]
  ];
  for (const [key, pattern] of pairs) {
    const value = pickFirst(text, [pattern]);
    if (value != null) raw[key] = cleanValue(value);
  }
  return raw;
}

function parsePlaybackState(text) {
  const state = pickFirst(text, [/state=PlaybackState \{state=(\d+)/, /PlaybackState\{state=(\d+)/, /state=(\d+)/]);
  const code = Number.parseInt(state, 10);
  if (code === 3) return "playing";
  if (code === 2) return "paused";
  if (code === 1 || code === 0) return "stopped";
  if (code === 6 || code === 8) return "buffering";
  return "unknown";
}

function parseActions(text) {
  const actionText = pickFirst(text, [/actions=([A-Z0-9_|,\s]+)/i, /Actions:\s*([A-Z0-9_|,\s]+)/i]);
  if (!actionText) return [];
  const map = new Map([
    ["ACTION_PLAY", "play"],
    ["PLAY", "play"],
    ["ACTION_PAUSE", "pause"],
    ["PAUSE", "pause"],
    ["ACTION_SKIP_TO_NEXT", "skip_next"],
    ["SKIP_TO_NEXT", "skip_next"],
    ["ACTION_SKIP_TO_PREVIOUS", "skip_prev"],
    ["SKIP_TO_PREVIOUS", "skip_prev"],
    ["ACTION_SEEK_TO", "seek_to"],
    ["SEEK_TO", "seek_to"]
  ]);
  const actions = new Set();
  for (const part of actionText.split(/[|,\s]+/)) {
    const normalized = map.get(part.trim().toUpperCase());
    if (normalized) actions.add(normalized);
  }
  return [...actions];
}

function parseProps(output) {
  const values = {};
  for (const line of String(output).split("\n")) {
    const match = line.match(/^\[([^\]]+)\]: \[([^\]]*)\]$/);
    if (match) values[match[1]] = match[2];
  }
  return values;
}

function pickFirst(text, patterns) {
  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match?.[1] != null) return cleanValue(match[1]);
  }
  return null;
}

function cleanValue(value) {
  const trimmed = String(value).trim();
  if (!trimmed || trimmed === "null") return null;
  return trimmed;
}

function parseNumber(value) {
  if (value == null) return null;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : null;
}

function cloneShape() {
  return {
    package: MEDIA_SHAPE.package,
    state: MEDIA_SHAPE.state,
    position_ms: MEDIA_SHAPE.position_ms,
    duration_ms: MEDIA_SHAPE.duration_ms,
    metadata: { ...MEDIA_SHAPE.metadata },
    actions: []
  };
}
