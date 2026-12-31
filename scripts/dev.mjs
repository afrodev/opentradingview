import { spawn } from "node:child_process";

const server = spawn("npx", ["tsx", "server/index.ts"], { stdio: "inherit" });
const vite = spawn("npx", ["vite"], { stdio: "inherit" });

function shutdown() {
  server.kill("SIGTERM");
  vite.kill("SIGTERM");
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

server.on("exit", (code) => {
  if (code) process.exit(code);
});
vite.on("exit", (code) => {
  if (code) process.exit(code ?? 0);
});
