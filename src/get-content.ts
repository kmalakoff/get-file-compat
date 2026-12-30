import { bind } from 'node-version-call-local';
import oo from 'on-one';
import path from 'path';
import url from 'url';
import { bufferFrom } from './compat.ts';
import makeRequest from './lib/make-request.ts';

import type { GetContentCallback, GetContentOptions, GetContentResult } from './types.ts';

// node 0.x does not support https or has untrusted certs
const major = +process.versions.node.split('.')[0];
const noHTTPS = major === 0;
// `node -e`, `node -p` and stdin scripts define require and __filename as globals, so a typeof check alone
// sends the ESM build down the CJS branch there; only the CJS build has module-scoped bindings that differ from the globals.
const __dirname = path.dirname(typeof __filename !== 'undefined' && __filename !== global.__filename ? __filename : url.fileURLToPath(import.meta.url));
const workerPath = path.join(__dirname, '..', 'cjs', 'get-content.js');

function run(endpoint: string, encoding: BufferEncoding | null, options: GetContentOptions, callback: GetContentCallback<Buffer | string>) {
  makeRequest(endpoint, { timeout: options.timeout }, (err, res) => {
    if (err) return callback(err);
    if (!res) return callback(new Error('No response'));

    const chunks: Buffer[] = [];
    res.on('data', (chunk: Buffer) => {
      chunks.push(chunk);
    });
    // older Node reports a cut-off only through 'aborted'; the first outcome wins
    let finished = false;
    const finish = (err?: Error | null) => {
      if (finished) return;
      finished = true;
      if (err) return callback(err);
      const buffer = Buffer.concat(chunks);
      const content: Buffer | string = encoding ? buffer.toString(encoding) : buffer;
      callback(null, { content, headers: res.headers as Record<string, string | string[]>, statusCode: res.statusCode ?? 200 });
    };
    res.on('aborted', () => {
      if (!res.complete) finish(new Error('Response aborted before the download completed'));
    });
    oo(res, ['error', 'end', 'close', 'finish'], finish);
  });
}

// spawnOptions: false - no node/npm spawn (network only)
const call = bind('>0', workerPath, { callbacks: true, spawnOptions: false });

function worker(endpoint: string, encoding: BufferEncoding | null, options: GetContentOptions, callback: GetContentCallback<Buffer | string>) {
  if (!noHTTPS) {
    run(endpoint, encoding, options, callback);
    return;
  }
  const enc = encoding || 'base64';
  call(endpoint, enc, options, (err: Error | null, result: GetContentResult<string>) => {
    if (err) return callback(err);
    const content: Buffer | string = encoding ? result.content : bufferFrom(result.content, 'base64');
    callback(null, { content, headers: result.headers, statusCode: result.statusCode });
  });
}

export default function getContent(endpoint: string): Promise<GetContentResult<Buffer>>;
export default function getContent(endpoint: string, options: GetContentOptions): Promise<GetContentResult<Buffer>>;
export default function getContent(endpoint: string, encoding: BufferEncoding): Promise<GetContentResult<string>>;
export default function getContent(endpoint: string, encoding: BufferEncoding, options: GetContentOptions): Promise<GetContentResult<string>>;
export default function getContent(endpoint: string, callback: GetContentCallback<Buffer>): void;
export default function getContent(endpoint: string, options: GetContentOptions, callback: GetContentCallback<Buffer>): void;
export default function getContent(endpoint: string, encoding: BufferEncoding, callback: GetContentCallback<string>): void;
export default function getContent(endpoint: string, encoding: BufferEncoding, options: GetContentOptions, callback: GetContentCallback<string>): void;
export default function getContent(endpoint: string, ...args: unknown[]): void | Promise<GetContentResult<Buffer | string>> {
  let encoding: BufferEncoding | null = null;
  let options: GetContentOptions = {};
  let cb: GetContentCallback<Buffer | string> | undefined;

  // Parse arguments
  if (typeof args[0] === 'function') {
    cb = args[0] as GetContentCallback<Buffer | string>;
  } else if (typeof args[0] === 'string') {
    encoding = args[0] as BufferEncoding;
    if (typeof args[1] === 'function') {
      cb = args[1] as GetContentCallback<Buffer | string>;
    } else if (args[1]) {
      options = args[1] as GetContentOptions;
      cb = args[2] as GetContentCallback<Buffer | string>;
    }
  } else if (args[0]) {
    options = args[0] as GetContentOptions;
    if (typeof args[1] === 'function') {
      cb = args[1] as GetContentCallback<Buffer | string>;
    }
  }

  if (typeof cb === 'function') return worker(endpoint, encoding, options, cb);
  return new Promise((resolve, reject) => worker(endpoint, encoding, options, (err, result) => (err ? reject(err) : resolve(result as GetContentResult<Buffer | string>))));
}
