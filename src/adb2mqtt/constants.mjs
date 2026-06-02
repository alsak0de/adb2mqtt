export const BASE_TOPIC = "home/adb";

export const FRIENDLY_KEYS = Object.freeze({
  HOME: "KEYCODE_HOME",
  BACK: "KEYCODE_BACK",
  OK: "KEYCODE_DPAD_CENTER",
  PLAY_PAUSE: "KEYCODE_MEDIA_PLAY_PAUSE",
  NEXT: "KEYCODE_MEDIA_NEXT",
  PREV: "KEYCODE_MEDIA_PREVIOUS",
  UP: "KEYCODE_DPAD_UP",
  DOWN: "KEYCODE_DPAD_DOWN",
  LEFT: "KEYCODE_DPAD_LEFT",
  RIGHT: "KEYCODE_DPAD_RIGHT",
  VOLUME_UP: "KEYCODE_VOLUME_UP",
  VOLUME_DOWN: "KEYCODE_VOLUME_DOWN",
  MUTE: "KEYCODE_VOLUME_MUTE",
  POWER: "KEYCODE_POWER",
  SLEEP: "KEYCODE_SLEEP",
  WAKEUP: "KEYCODE_WAKEUP"
});

export const MEDIA_SHAPE = Object.freeze({
  package: null,
  state: "unknown",
  position_ms: null,
  duration_ms: null,
  metadata: Object.freeze({
    title: null,
    artist: null,
    album: null,
    subtitle: null,
    art_uri: null
  }),
  actions: Object.freeze([])
});
