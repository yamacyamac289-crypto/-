import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import esbuild from 'esbuild';

const root = process.cwd();

// 1. Validate server.js syntax with Node
execFileSync(process.execPath, ['--check', path.join(root, 'server.js')], { stdio: 'inherit' });

// 2. Recursively collect all .js and .jsx files in src/
function collectFiles(dir) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectFiles(full));
    } else if (entry.name.endsWith('.js') || entry.name.endsWith('.jsx')) {
      results.push(full);
    }
  }
  return results;
}

const srcFiles = collectFiles(path.join(root, 'src'));
for (const file of srcFiles) {
  const code = fs.readFileSync(file, 'utf8');
  esbuild.transformSync(code, {
    loader: file.endsWith('.jsx') ? 'jsx' : 'js',
    sourcefile: path.relative(root, file),
  });
}

console.log(`JavaScript syntax OK (${srcFiles.length + 1} files checked)`);
