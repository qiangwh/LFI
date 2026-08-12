import { spawn } from "node:child_process";
import { accessSync, constants } from "node:fs";
import net from "node:net";
import { homedir } from "node:os";
import { delimiter, join } from "node:path";

const root = new URL("..", import.meta.url);
const children = new Set();

function start(command, args, options = {}) {
  const child = spawn(command, args, {
    cwd: root,
    stdio: "inherit",
    shell: false,
    ...options,
  });
  children.add(child);
  child.once("exit", () => children.delete(child));
  child.once("error", (error) => {
    children.delete(child);
    console.error(`无法启动 ${command}：${error.message}`);
    stop(1);
  });
  return child;
}

function findExecutable(command) {
  const fileName = process.platform === "win32" ? `${command}.exe` : command;
  const pathCandidates = (process.env.PATH || "")
    .split(delimiter)
    .filter(Boolean)
    .map((directory) => join(directory, fileName));
  const candidates = [...pathCandidates, join(homedir(), ".cargo", "bin", fileName)];

  for (const candidate of candidates) {
    try {
      accessSync(candidate, constants.X_OK);
      return candidate;
    } catch {
      // Try the next PATH entry or Rust's default installation directory.
    }
  }
  return undefined;
}

function stop(exitCode = 0) {
  for (const child of children) {
    if (!child.killed) child.kill("SIGTERM");
  }
  windowExit(exitCode);
}

function windowExit(exitCode) {
  setTimeout(() => process.exit(exitCode), 80).unref();
}

function waitForPort(port, host = "127.0.0.1", timeoutMs = 20_000) {
  const startedAt = Date.now();
  return new Promise((resolve, reject) => {
    const attempt = () => {
      const socket = net.createConnection({ port, host });
      socket.once("connect", () => {
        socket.destroy();
        resolve();
      });
      socket.once("error", () => {
        socket.destroy();
        if (Date.now() - startedAt >= timeoutMs) {
          reject(new Error(`Vite did not start on ${host}:${port} within ${timeoutMs}ms`));
        } else {
          setTimeout(attempt, 180);
        }
      });
    };
    attempt();
  });
}

async function main() {
  const cargoCommand = findExecutable("cargo");
  if (!cargoCommand) {
    console.error(`
未检测到 Rust/Cargo，桌面版暂时无法启动。

请先安装 Rust：
  curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh

安装完成后执行：
  source "$HOME/.cargo/env"
  cargo --version
  npm run desktop
`);
    process.exitCode = 1;
    return;
  }

  const vite = start(process.platform === "win32" ? "npm.cmd" : "npm", ["run", "dev"]);
  vite.once("exit", (code) => {
    if (children.size === 0) windowExit(code ?? 1);
  });

  try {
    await waitForPort(1420);
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    stop(1);
    return;
  }

  const cargo = start(cargoCommand, ["run", "--manifest-path", "src-tauri/Cargo.toml"]);
  cargo.once("exit", (code) => stop(code ?? 0));
}

for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) {
  process.on(signal, () => stop(0));
}

await main();
