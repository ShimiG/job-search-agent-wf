import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { isAppProcess } from '../src/review/restart.ts';

const root = '/Users/me/job-agents';
const node = '/Users/me/.nvm/versions/node/v22.21.0/bin/node';

describe('isAppProcess', () => {
  it("matches the review page Scout starts in the background (absolute path), from any folder", () => {
    assert.equal(isAppProcess(`${node} --import tsx ${root}/src/review/server.ts`, '/', root), true);
  });

  it('matches scheduled Scout and Archiver runs', () => {
    assert.equal(isAppProcess(`${node} --import tsx ${root}/src/cli.ts archive`, '', root), true);
    assert.equal(isAppProcess(`${node} --import tsx ${root}/src/cli.ts run --open-review`, '', root), true);
  });

  it('matches relative launches (npm run review, the tsx child) only from this project', () => {
    assert.equal(isAppProcess('node --import tsx src/review/server.ts', root, root), true);
    assert.equal(isAppProcess(`${node} ${root}/node_modules/.bin/tsx src/review/server.ts`, root, root), true);
    assert.equal(isAppProcess('node --import tsx src/review/server.ts', '/Users/me/other-project', root), false);
  });

  it('leaves alone another checkout, non-node programs and editor helpers', () => {
    assert.equal(isAppProcess(`${node} --import tsx /Users/me/job-agents-copy/src/review/server.ts`, '/', root), false);
    assert.equal(isAppProcess(`${root}/node_modules/@esbuild/darwin-arm64/bin/esbuild --service=0.28.2 --ping`, root, root), false);
    assert.equal(isAppProcess(`/usr/bin/vim ${root}/src/review/server.ts`, root, root), false);
    assert.equal(isAppProcess(`${node} ${root}/node_modules/.bin/langgraphjs dev`, root, root), false);
  });
});
