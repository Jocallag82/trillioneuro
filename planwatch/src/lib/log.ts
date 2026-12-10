// Structured, single-line JSON logs (Vercel captures stdout/stderr). Never log secrets, tokens or emails.
type Level = 'info' | 'warn' | 'error';
export function log(level: Level, event: string, data: Record<string, unknown> = {}) {
  const line = JSON.stringify({ level, event, at: new Date().toISOString(), ...data });
  if (level === 'error') console.error(line);
  else if (level === 'warn') console.warn(line);
  else console.info(line);
}
export const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e)).slice(0, 500);
