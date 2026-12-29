import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const rootDir = path.resolve(import.meta.dirname);
const distDir = path.join(rootDir, 'dist');
const releaseDir = path.join(rootDir, 'release');

// 1. Run fresh production build (HTTPS-only, zero localhost)
execFileSync(process.execPath, [path.join(rootDir, 'build.mjs')], { stdio: 'inherit' });

// 2. Verify production manifest invariants
const manifestPath = path.join(distDir, 'manifest.json');
const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
const manifestText = JSON.stringify(manifest);
if (manifestText.includes('127.0.0.1') || manifestText.includes('localhost')) {
  throw new Error('Refusing to package: localhost/127.0.0.1 found in dist/manifest.json');
}

const zipName = `fareclaim-side-panel-v${manifest.version}.zip`;
fs.mkdirSync(releaseDir, { recursive: true });
const outZip = path.join(releaseDir, zipName);
if (fs.existsSync(outZip)) {
  fs.rmSync(outZip, { force: true });
}

// 3. Create Chrome Web Store zip with manifest.json at zip root (POSIX forward slashes)
if (process.platform === 'win32') {
  const psScript = `
Add-Type -AssemblyName System.IO.Compression.FileSystem
$dist = '${distDir.replace(/'/g, "''")}'
$zipPath = '${outZip.replace(/'/g, "''")}'
$zip = [System.IO.Compression.ZipFile]::Open($zipPath, 'Create')
try {
  Get-ChildItem -Path $dist -Recurse -File | ForEach-Object {
    $rel = $_.FullName.Substring($dist.Length + 1).Replace('\\', '/')
    [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $_.FullName, $rel, 'Optimal') | Out-Null
  }
} finally {
  $zip.Dispose()
}
`;
  execFileSync('powershell.exe', ['-NoProfile', '-Command', psScript], { stdio: 'inherit' });
} else {
  execFileSync('zip', ['-r', outZip, '.'], { cwd: distDir, stdio: 'inherit' });
}

const sizeKb = (fs.statSync(outZip).size / 1024).toFixed(1);
console.log(`Packaged Chrome Web Store zip -> ${outZip} (${sizeKb} KB)`);
