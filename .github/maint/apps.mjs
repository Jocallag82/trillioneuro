#!/usr/bin/env node
// @ts-check
/**
 * Small helpers the workflows call:
 *   node .github/maint/apps.mjs install          run each app's install command
 *   node .github/maint/apps.mjs claude-version   print the pinned Claude Code version
 */
import path from 'node:path';
import { loadConfig, run } from './config.mjs';

const cfg = loadConfig();
const cmd = process.argv[2];
if (cmd === 'install') {
  for (const app of cfg.apps) {
    console.log(`::group::install ${app.path}`);
    const r = await run(app.install, { cwd: path.resolve(app.path), timeoutMs: 20 * 60_000 });
    console.log(r.output.split('\n').slice(-30).join('\n'));
    console.log('::endgroup::');
    if (r.code !== 0) { console.error(`install failed in ${app.path} (exit ${r.code})`); process.exit(1); }
  }
} else if (cmd === 'claude-version') {
  console.log(cfg.ai.claudeCodeVersion);
} else {
  console.error('usage: apps.mjs install | claude-version');
  process.exit(2);
}
