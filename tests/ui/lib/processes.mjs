import { spawn, spawnSync } from 'node:child_process';

/** Runs a program to its end and returns its stdout. Fails with the program's own message. */
export function run(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    const output = { stdout: [], stderr: [] };
    child.stdout.on('data', (chunk) => output.stdout.push(chunk));
    child.stderr.on('data', (chunk) => output.stderr.push(chunk));
    child.once('error', reject);
    child.once('close', (code) => {
      const [stdout, stderr] = [output.stdout, output.stderr].map((chunks) => Buffer.concat(chunks).toString('utf8'));
      if (code === 0) resolve(stdout);
      else reject(new Error(`${command} exited with ${code}\n${stderr || stdout}`));
    });
  });
}

const running = new Set();

/** Registers a process so that it and its children are stopped when the test run ends for any reason. */
export function stopWithTestRun(child) {
  running.add(child);
  child.once('exit', () => running.delete(child));
}

/** Stops a process and everything it started, such as a running FFmpeg. */
export function stopTree(child) {
  if (child.exitCode !== null || child.signalCode !== null) return;
  spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true });
}

process.on('exit', () => running.forEach(stopTree));
for (const signal of ['SIGINT', 'SIGBREAK', 'SIGHUP', 'SIGTERM']) {
  process.once(signal, () => process.exit(130));
}
