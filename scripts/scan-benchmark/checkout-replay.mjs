import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';

// Keep the historical reader, model dependencies and camera replay on their
// original lockfile, outside the shipping application and current test runner.
const revision = 'ed0171ea195d7cb3ee2ffe0bc5e0c860fb1e0881';
if (!process.argv[2]) throw Error('Supply a new directory outside the current checkout');
const target = resolve(process.argv[2]);
const root = execFileSync('git', ['rev-parse','--show-toplevel'], {encoding:'utf8'}).trim();
if (target.toLowerCase().startsWith(resolve(root).toLowerCase() + (process.platform === 'win32' ? '\\' : '/'))) {
  throw Error('Choose a directory outside the current checkout');
}
execFileSync('git', ['worktree','add','--detach',target,revision], {stdio:'inherit'});
console.log('From the new worktree, run npm ci, then npx playwright test --config=playwright.replay.config.ts');
