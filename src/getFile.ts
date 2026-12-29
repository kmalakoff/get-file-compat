import * as fs from 'fs';
import { rm } from 'fs-remove-compat';
import mkdirp from 'mkdirp-classic';
import { bind } from 'node-version-call-local';
import * as path from 'path';
import pump from 'pump';
import { renameInto } from 'staged-cache';
import tempSuffix from 'temp-suffix';
import url from 'url';
import makeRequest from './lib/makeRequest.ts';

import type { GetFileCallback, GetFileOptions, GetFileResult } from './types.ts';

// node 0.x does not support https or has untrusted certs
const major = +process.versions.node.split('.')[0];
const noHTTPS = major === 0;
// `node -e`, `node -p` and stdin scripts define require and __filename as globals, so a typeof check alone
// sends the ESM build down the CJS branch there; only the CJS build has module-scoped bindings that differ from the globals.
const __dirname = path.dirname(typeof __filename !== 'undefined' && __filename !== global.__filename ? __filename : url.fileURLToPath(import.meta.url));
const workerPath = path.join(__dirname, '..', 'cjs', 'getFile.js');

const ABORTED_ERROR = 'Response aborted before the download completed';

function run(endpoint: string, dest: string, options: GetFileOptions, callback: GetFileCallback) {
  makeRequest(endpoint, { timeout: options.timeout }, (err, res) => {
    if (err) return callback(err);
    if (!res) return callback(new Error('No response'));

    // Track a cut-off while mkdirp is in flight so a fast drop before pump attaches does not hang.
    let aborted = Boolean((res as { aborted?: boolean }).aborted || ((res as { destroyed?: boolean }).destroyed && !res.complete));
    const onEarlyAbort = () => {
      if (!res.complete) aborted = true;
    };
    res.on('aborted', onEarlyAbort);
    res.on('close', onEarlyAbort);
    res.on('error', onEarlyAbort);

    mkdirp(path.dirname(dest), (err: Error | null) => {
      res.removeListener('aborted', onEarlyAbort);
      res.removeListener('close', onEarlyAbort);
      res.removeListener('error', onEarlyAbort);
      if (err && (err as NodeJS.ErrnoException).code !== 'EEXIST') return callback(err);
      if (aborted) return callback(new Error(ABORTED_ERROR));

      // write to a temporary name so a cut-off download never leaves a partial file at dest
      const tempPath = tempSuffix(dest);
      // pump's callback reports a cut-off response; the file stream alone can emit 'close' before that error.
      // Older Node reports a cut-off only through the response's 'aborted' event, so that counts too (first outcome wins).
      let finished = false;
      const writeStream = fs.createWriteStream(tempPath);
      const finish = (err?: Error | null) => {
        if (finished) return;
        finished = true;
        if (err) return rm(tempPath, () => callback(err));

        renameInto(tempPath, dest, (err) => (err ? callback(err) : callback(null, { path: dest, headers: res.headers as Record<string, string | string[]>, statusCode: res.statusCode ?? 200 })));
      };
      res.on('aborted', () => {
        if (finished || res.complete) return; // complete: the whole body arrived before the socket closed
        const ws = writeStream as fs.WriteStream & { destroy?: () => void };
        ws.destroy ? ws.destroy() : ws.end();
        finish(new Error(ABORTED_ERROR));
      });
      pump(res, writeStream, finish);
    });
  });
}

type getFileFunction = (endpoint: string, dest: string, options: GetFileOptions, callback: GetFileCallback) => void;

// spawnOptions: false - no node/npm spawn (network + fs only)
const worker = (noHTTPS ? bind('>0', workerPath, { callbacks: true, spawnOptions: false }) : run) as getFileFunction;

export default function getFile(endpoint: string, dest: string): Promise<GetFileResult>;
export default function getFile(endpoint: string, dest: string, options: GetFileOptions): Promise<GetFileResult>;
export default function getFile(endpoint: string, dest: string, callback: GetFileCallback): void;
export default function getFile(endpoint: string, dest: string, options: GetFileOptions, callback: GetFileCallback): void;
export default function getFile(endpoint: string, dest: string, optionsOrCallback?: GetFileOptions | GetFileCallback, callback?: GetFileCallback): void | Promise<GetFileResult> {
  const options: GetFileOptions = typeof optionsOrCallback === 'function' ? {} : optionsOrCallback || {};
  const cb = typeof optionsOrCallback === 'function' ? optionsOrCallback : callback;

  if (typeof cb === 'function') return worker(endpoint, dest, options, cb);
  return new Promise((resolve, reject) => worker(endpoint, dest, options, (err, result) => (err ? reject(err) : resolve(result as GetFileResult))));
}
