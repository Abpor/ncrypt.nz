import { closeSync, mkdirSync, mkdtempSync, openSync, readFileSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SCRATCH = path.join(ROOT, 'tests/.tmp-child-output');

// The managed local sandbox can return EPERM from spawnSync after the child has
// run and can discard piped output. File-backed stdio keeps CLI assertions real
// both there and on ordinary CI runners.
export function runNodeCli(script, args, options = {}) {
  mkdirSync(SCRATCH, { recursive: true });
  const directory = mkdtempSync(path.join(SCRATCH, 'run-'));
  const stdoutFile = path.join(directory, 'stdout'); const stderrFile = path.join(directory, 'stderr');
  const stdoutFd = openSync(stdoutFile, 'w'); const stderrFd = openSync(stderrFile, 'w');
  let result;
  try {
    result = spawnSync(process.execPath, [script, ...args], { ...options, encoding: undefined, stdio: ['ignore', stdoutFd, stderrFd] });
  } finally {
    closeSync(stdoutFd); closeSync(stderrFd);
  }
  const captured = { ...result, stdout: readFileSync(stdoutFile, 'utf8'), stderr: readFileSync(stderrFile, 'utf8') };
  rmSync(directory, { recursive: true, force: true });
  return captured;
}
