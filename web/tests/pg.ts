// Postgres desechable para los tests (requiere PostgreSQL instalado). Imita Neon: un propietario sin superusuario.
import { execFileSync } from "node:child_process";
import { chmodSync, chownSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export function startPg(): { url: string; stop: () => void } | null {
  let bin: string;
  try {
    const v = readdirSync("/usr/lib/postgresql").sort().pop();
    bin = `/usr/lib/postgresql/${v}/bin`;
  } catch {
    return null;
  }
  const dir = mkdtempSync(join(tmpdir(), "pg-"));
  const port = String(55000 + Math.floor(Math.random() * 5000));
  // initdb no se puede ejecutar como root: en ese caso se usa el usuario postgres.
  const asRoot = process.getuid?.() === 0;
  if (asRoot) {
    const uid = Number(execFileSync("id", ["-u", "postgres"]).toString());
    const gid = Number(execFileSync("id", ["-g", "postgres"]).toString());
    chownSync(dir, uid, gid);
    chmodSync(dir, 0o700);
  }
  const run = (cmd: string, args: string[]) =>
    asRoot
      ? execFileSync("runuser", ["-u", "postgres", "--", join(bin, cmd), ...args], { stdio: "pipe" })
      : execFileSync(join(bin, cmd), args, { stdio: "pipe" });
  run("initdb", ["-D", dir, "-U", "postgres", "-A", "trust"]);
  run("pg_ctl", ["-D", dir, "-o", `-k ${dir} -p ${port} -c listen_addresses=''`, "-l", join(dir, "log"), "-w", "start"]);
  const psql = (sql: string) => execFileSync("psql", ["-h", dir, "-p", port, "-U", "postgres", "-v", "ON_ERROR_STOP=1", "-qc", sql]);
  chmodSync(dir, 0o755); // el socket tiene que ser accesible para el usuario de los tests
  psql("create role neondb_owner login createrole");
  psql("create database neondb owner neondb_owner");
  return {
    url: `postgresql://neondb_owner@localhost/neondb?host=${encodeURIComponent(dir)}&port=${port}`,
    stop: () => {
      try { run("pg_ctl", ["-D", dir, "-m", "immediate", "stop"]); } catch { /* */ }
      rmSync(dir, { recursive: true, force: true });
    },
  };
}
