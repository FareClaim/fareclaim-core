import esbuild from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';

const isDev = process.argv.includes('--dev');
const rootDir = path.resolve(import.meta.dirname);
const distDir = path.join(rootDir, 'dist');

fs.rmSync(distDir, { recursive: true, force: true });
fs.mkdirSync(path.join(distDir, 'sidepanel'), { recursive: true });
fs.mkdirSync(path.join(distDir, 'icons'), { recursive: true });

await Promise.all([
  esbuild.build({
    entryPoints: [path.join(rootDir, 'src/background.ts')],
    outfile: path.join(distDir, 'background.js'),
    bundle: true,
    format: 'esm',
    target: 'chrome120',
  }),
  esbuild.build({
    entryPoints: [path.join(rootDir, 'src/content-fareclaim.ts')],
    outfile: path.join(distDir, 'content-fareclaim.js'),
    bundle: true,
    format: 'iife',
    target: 'chrome120',
  }),
  esbuild.build({
    entryPoints: [path.join(rootDir, 'src/content-portal.ts')],
    outfile: path.join(distDir, 'content-portal.js'),
    bundle: true,
    format: 'iife',
    target: 'chrome120',
  }),
  esbuild.build({
    entryPoints: [path.join(rootDir, 'src/sidepanel/sidepanel.ts')],
    outfile: path.join(distDir, 'sidepanel/sidepanel.js'),
    bundle: true,
    format: 'esm',
    target: 'chrome120',
  }),
]);

// Copy static Side Panel assets and icons
fs.copyFileSync(
  path.join(rootDir, 'src/sidepanel/index.html'),
  path.join(distDir, 'sidepanel/index.html'),
);
fs.copyFileSync(
  path.join(rootDir, 'src/sidepanel/sidepanel.css'),
  path.join(distDir, 'sidepanel/sidepanel.css'),
);
for (const icon of ['icon16.png', 'icon32.png', 'icon48.png', 'icon128.png']) {
  const srcIcon = path.join(rootDir, 'icons', icon);
  if (fs.existsSync(srcIcon)) {
    fs.copyFileSync(srcIcon, path.join(distDir, 'icons', icon));
  }
}

// Build production or dev manifest.json
const manifest = JSON.parse(fs.readFileSync(path.join(rootDir, 'manifest.json'), 'utf8'));
if (isDev) {
  manifest.name = 'FareClaim Side Panel (Dev)';
  manifest.host_permissions = [...manifest.host_permissions, 'http://127.0.0.1:4321/*'];
  manifest.content_scripts[0].matches = [
    ...manifest.content_scripts[0].matches,
    'http://127.0.0.1:4321/*',
  ];
}

fs.writeFileSync(path.join(distDir, 'manifest.json'), JSON.stringify(manifest, null, 2));
console.log(`Built FareClaim extension (${isDev ? 'DEV' : 'PRODUCTION'}) -> ${distDir}`);
