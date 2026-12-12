// Menyalakan server Next.js sementara lalu menjalankan test kontrak HTTP (unittest),
// supaya `npm test` tidak lagi melewati 6 test hanya karena server belum hidup.
import { spawn, spawnSync } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";

const PORT = Number(process.env.EZQUIZ_TEST_PORT || 3100);
const BASE = `http://127.0.0.1:${PORT}`;
const isWindows = process.platform === "win32";

const PYTHONS = [
  process.env.EZQUIZ_PYTHON,
  "C:/Users/ILHAM-PC/AppData/Local/Programs/Python/Python310/python.exe",
  isWindows ? "python" : "python3",
].filter(Boolean);

function findPython() {
  for (const candidate of PYTHONS) {
    const probe = spawnSync(candidate, ["-c", "import requests, pytest"], { stdio: "ignore" });
    if (probe.status === 0) return candidate;
  }
  return PYTHONS[0];
}

async function waitForServer(timeoutMs = 120_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(BASE + "/", { signal: AbortSignal.timeout(3000) });
      if (res.ok) return true;
    } catch {}
    await delay(700);
  }
  return false;
}

const server = spawn(
  process.execPath,
  ["node_modules/next/dist/bin/next", "dev", "-p", String(PORT), "-H", "127.0.0.1"],
  { stdio: "ignore", env: { ...process.env, NO_PROXY: "127.0.0.1,localhost", NODE_ENV: "development" } },
);

let exitCode = 1;
try {
  if (!(await waitForServer())) throw new Error(`Server uji tidak siap di ${BASE}`);
  const tests = spawn(findPython(), ["-m", "pytest", "tests", "-v"], {
    stdio: "inherit",
    env: { ...process.env, EZQUIZ_BASE_URL: BASE, NO_PROXY: "127.0.0.1,localhost" },
  });
  exitCode = await new Promise((resolve) => tests.on("exit", (code) => resolve(code ?? 1)));
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
} finally {
  server.kill("SIGTERM");
  if (isWindows) spawn("taskkill", ["/F", "/T", "/PID", String(server.pid)], { stdio: "ignore" });
}
process.exit(exitCode);
