import assert from 'assert';
import { safeRmSync } from 'fs-remove-compat';
import get, { head } from 'get-file-compat';
import * as path from 'path';
import * as url from 'url';

import { startServer, type TestServer } from '../lib/server.ts';

const __dirname = path.dirname(typeof __filename !== 'undefined' ? __filename : url.fileURLToPath(import.meta.url));
const TEMP_DIR = path.join(__dirname, '..', '..', '.tmp', 'url-auth');

describe('credentials in the URL', () => {
  let server: TestServer;
  let endpoint: string;

  before((done) => {
    startServer({ '*': { echoAuthorization: true, body: 'hello' } }, (err, started) => {
      if (err || !started) return done(err || new Error('no server'));
      server = started;
      endpoint = `http://user:p%40ss@127.0.0.1:${started.port}/file.txt`;
      done();
    });
  });

  after((done) => {
    safeRmSync(TEMP_DIR);
    server.stop(done);
  });

  it('getFile sends them as Basic authorization', (done) => {
    get(endpoint, path.join(TEMP_DIR, 'file.txt'), (err, result) => {
      if (err || !result) return done(err ?? new Error('No result'));
      assert.equal(result.headers['x-authorization'], 'Basic dXNlcjpwQHNz');
      done();
    });
  });

  it('head sends them as Basic authorization', (done) => {
    head(endpoint, (err, response) => {
      if (err || !response) return done(err ?? new Error('No response'));
      assert.equal(response.headers['x-authorization'], 'Basic dXNlcjpwQHNz');
      done();
    });
  });
});
