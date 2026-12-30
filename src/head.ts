import { bind } from 'node-version-call-local';
import path from 'path';
import url from 'url';
import makeRequest from './lib/make-request.ts';

import type { HeadCallback, HeadOptions, HeadResponse } from './types.ts';

// node 0.x does not support https or has untrusted certs
const major = +process.versions.node.split('.')[0];
const noHTTPS = major === 0;
// `node -e`, `node -p` and stdin scripts define require and __filename as globals, so a typeof check alone
// sends the ESM build down the CJS branch there; only the CJS build has module-scoped bindings that differ from the globals.
const __dirname = path.dirname(typeof __filename !== 'undefined' && __filename !== global.__filename ? __filename : url.fileURLToPath(import.meta.url));
const workerPath = path.join(__dirname, '..', 'cjs', 'head.js');

function run(endpoint: string, options: HeadOptions, callback: HeadCallback) {
  makeRequest(endpoint, { method: 'HEAD', timeout: options.timeout }, (err, res) => {
    if (err) return callback(err);
    if (!res) return callback(new Error('No response'));
    res.resume(); // Discard any body
    callback(null, {
      statusCode: res.statusCode ?? 0,
      headers: res.headers,
    });
  });
}

type headFunction = (endpoint: string, options: HeadOptions, callback: HeadCallback) => void;

// spawnOptions: false - no node/npm spawn (network only)
const worker = (noHTTPS ? bind('>0', workerPath, { callbacks: true, spawnOptions: false }) : run) as headFunction;

export default function head(endpoint: string): Promise<HeadResponse>;
export default function head(endpoint: string, options: HeadOptions): Promise<HeadResponse>;
export default function head(endpoint: string, callback: HeadCallback): void;
export default function head(endpoint: string, options: HeadOptions, callback: HeadCallback): void;
export default function head(endpoint: string, optionsOrCallback?: HeadOptions | HeadCallback, callback?: HeadCallback): void | Promise<HeadResponse> {
  const options: HeadOptions = typeof optionsOrCallback === 'function' ? {} : optionsOrCallback || {};
  const cb = typeof optionsOrCallback === 'function' ? optionsOrCallback : callback;

  if (typeof cb === 'function') return worker(endpoint, options, cb);
  return new Promise((resolve, reject) => worker(endpoint, options, (err, response) => (err ? reject(err) : resolve(response as HeadResponse))));
}
