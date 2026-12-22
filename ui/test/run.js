// Runs every test in this folder: npm test, or some of them by name:
//   node test/run.js pages widget-rig
// Each *.test.js is its own process, a few at a time. A new test needs no
// listing anywhere. What a failed one printed is shown at the end.
// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const LIMIT_MS = 120000;
const names = process.argv.slice(2);
const files = fs.readdirSync(__dirname).filter((f) => f.endsWith('.test.js') && (!names.length || names.some((n) => f.includes(n))));
const failed = [];

function run(file) {
  return new Promise((done) => {
    const out = [];
    const child = spawn(process.execPath, [path.join(__dirname, file)], { stdio: ['ignore', 'pipe', 'pipe'] });
    const timer = setTimeout(() => { out.push(`\nstopped after ${LIMIT_MS / 1000} s\n`); child.kill('SIGKILL'); }, LIMIT_MS);
    child.stdout.on('data', (d) => out.push(d));
    child.stderr.on('data', (d) => out.push(d));
    child.on('close', (code) => {
      clearTimeout(timer);
      if (code !== 0) failed.push([file, out.join('')]);
      console.log(`${code === 0 ? 'ok  ' : 'FAIL'} ${file}`);
      done();
    });
  });
}

(async () => {
  const queue = [...files];
  const workers = Math.max(1, Math.min(6, Math.floor(os.availableParallelism() / 2)));
  await Promise.all(Array.from({ length: workers }, async () => { while (queue.length) await run(queue.shift()); }));
  for (const [file, text] of failed) console.log(`\n---- ${file}\n${text}`);
  console.log(`\n${files.length - failed.length} of ${files.length} test files passed`);
  process.exitCode = files.length && !failed.length ? 0 : 1;
})();
