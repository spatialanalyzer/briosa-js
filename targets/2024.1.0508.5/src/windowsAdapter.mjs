import { execFile } from 'node:child_process';
import { Buffer } from 'node:buffer';
import { parentPort } from 'node:worker_threads';

// Wait for the caller to confirm that startup is still pending. A cancellation
// during worker initialization consumes the first message without spawning.
parentPort.once('message', (request) => {
  if (request === null) return;
  const controller = new AbortController();
  parentPort.once('message', () => controller.abort());
  const child = execFile(
    request.executable,
    [
      '-NoProfile',
      '-NonInteractive',
      '-EncodedCommand',
      Buffer.from(request.script, 'utf16le').toString('base64'),
    ],
    {
      windowsHide: true,
      signal: controller.signal,
      timeout: 30000,
      maxBuffer: 8 * 1024 * 1024,
      encoding: 'utf8',
    },
    (error, stdout) => {
      parentPort.postMessage(error ? { error } : { stdout });
      parentPort.close();
    },
  );
  child.stdin?.on('error', () => {
    /* Exit/timeout is reported by execFile. */
  });
  child.stdin?.end(request.input, 'utf8');
});
