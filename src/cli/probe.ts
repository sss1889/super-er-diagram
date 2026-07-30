import { Socket } from "node:net";

const KNOWN_PORTS: Array<{ port: number; label: string; scheme: string }> = [
  { port: 5432, label: "PostgreSQL", scheme: "postgres" },
  { port: 3306, label: "MySQL", scheme: "mysql" },
];

function portOpen(port: number, timeoutMs = 300): Promise<boolean> {
  return new Promise((resolvePromise) => {
    const sock = new Socket();
    const done = (ok: boolean) => {
      sock.destroy();
      resolvePromise(ok);
    };
    sock.setTimeout(timeoutMs);
    sock.once("connect", () => done(true));
    sock.once("timeout", () => done(false));
    sock.once("error", () => done(false));
    sock.connect(port, "127.0.0.1");
  });
}

/**
 * Best-effort scan of well-known local database ports, used only to enrich
 * the "no database URL" error with actionable hints. Never blocks long and
 * never fails.
 */
export async function detectLocalDbHints(): Promise<string[]> {
  const results = await Promise.all(KNOWN_PORTS.map((k) => portOpen(k.port)));
  return KNOWN_PORTS.filter((_, i) => results[i]).map(
    (k) => `${k.label} on localhost:${k.port} (try --url ${k.scheme}://USER:PASS@localhost:${k.port}/DBNAME)`,
  );
}
