export function errorEvent({ scope = "host", host, code, message, context }) {
  const event = {
    t: new Date().toISOString(),
    scope,
    code,
    message
  };
  if (host) event.host = host;
  if (context && Object.keys(context).length > 0) event.context = context;
  return event;
}
