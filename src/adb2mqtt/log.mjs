const LEVELS = Object.freeze({
  silent: 0,
  error: 1,
  warn: 2,
  info: 3,
  debug: 4
});

export function createLogger(level = "info", sink = console) {
  const threshold = LEVELS[level] ?? LEVELS.info;

  function write(name, message, context) {
    if ((LEVELS[name] ?? 0) > threshold || threshold === 0) return;
    const payload = context === undefined ? "" : ` ${JSON.stringify(maskSecrets(context))}`;
    sink[name === "debug" ? "log" : name](`[adb2mqtt] ${name}: ${message}${payload}`);
  }

  return {
    debug: (message, context) => write("debug", message, context),
    info: (message, context) => write("info", message, context),
    warn: (message, context) => write("warn", message, context),
    error: (message, context) => write("error", message, context)
  };
}

export function maskSecrets(value) {
  if (value == null) return value;
  if (typeof value === "string") return maskString(value);
  if (Array.isArray(value)) return value.map(maskSecrets);
  if (typeof value !== "object") return value;

  return Object.fromEntries(
    Object.entries(value).map(([key, child]) => {
      if (/password|token|secret|key/i.test(key)) return [key, "***"];
      return [key, maskSecrets(child)];
    })
  );
}

function maskString(value) {
  return value
    .replace(/(mqtt:\/\/[^:\s/]+:)([^@\s/]+)(@)/gi, "$1***$3")
    .replace(/(password=)[^&\s]+/gi, "$1***")
    .replace(/(token=)[^&\s]+/gi, "$1***");
}
