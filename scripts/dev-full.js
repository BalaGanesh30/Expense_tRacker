import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(scriptDir, '..');

const processes = [
  {
    name: 'backend',
    command: process.execPath,
    args: ['--watch', 'server/index.js'],
  },
  {
    name: 'frontend',
    command: process.execPath,
    args: ['node_modules/vite/bin/vite.js'],
  },
];

const children = processes.map((processConfig) =>
  spawn(processConfig.command, processConfig.args, {
    cwd: rootDir,
    stdio: 'inherit',
    env: {
      ...process.env,
      FORCE_COLOR: '1',
    },
  }),
);

let shuttingDown = false;

function shutdown(exitCode = 0) {
  if (shuttingDown) {
    return;
  }

  shuttingDown = true;

  for (const child of children) {
    if (!child.killed) {
      child.kill();
    }
  }

  setTimeout(() => {
    process.exit(exitCode);
  }, 100);
}

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => shutdown(0));
}

children.forEach((child, index) => {
  child.on('exit', (code) => {
    if (shuttingDown) {
      return;
    }

    const exitCode = code ?? 0;

    if (exitCode !== 0) {
      console.error(`${processes[index].name} exited with code ${exitCode}`);
    }

    shutdown(exitCode);
  });
});
