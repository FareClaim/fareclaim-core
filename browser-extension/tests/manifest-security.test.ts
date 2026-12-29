import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const manifestPath = path.resolve(import.meta.dirname, '../manifest.json');

describe('Manifest V3 Zero-Trust Security Posture', () => {
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));

  it('enforces Manifest V3 with minimal permissions (no cookies, no webRequest)', () => {
    expect(manifest.manifest_version).toBe(3);
    expect(manifest.permissions).toEqual(['sidePanel', 'storage', 'activeTab']);
    expect(manifest.permissions).not.toContain('cookies');
    expect(manifest.permissions).not.toContain('webRequest');
  });

  it('restricts host_permissions strictly to official transit portals + fareclaim.app (no <all_urls>, no localhost)', () => {
    expect(manifest.host_permissions).not.toContain('<all_urls>');
    for (const host of manifest.host_permissions as string[]) {
      expect(host.startsWith('https://')).toBe(true);
      expect(host).not.toContain('localhost');
      expect(host).not.toContain('127.0.0.1');
    }
  });

  it('blocks all outbound network calls from extension pages via connect-src none and locks CSP directives', () => {
    const csp: string = manifest.content_security_policy?.extension_pages ?? '';
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("script-src 'self'");
    expect(csp).toContain("style-src 'self'");
    expect(csp).toContain("connect-src 'none'");
    expect(csp).toContain("object-src 'none'");
  });

  it('isolates content-fareclaim.js to fareclaim.app origins and content-portal.js to official transit portals', () => {
    const scripts = manifest.content_scripts as Array<{ matches: string[]; js: string[]; run_at: string }>;
    const fareclaimScript = scripts.find((s) => s.js.includes('content-fareclaim.js'));
    const portalScript = scripts.find((s) => s.js.includes('content-portal.js'));

    expect(fareclaimScript).toBeDefined();
    expect(fareclaimScript?.run_at).toBe('document_start');
    expect(fareclaimScript?.matches).toEqual([
      'https://fareclaim.app/*',
      'https://www.fareclaim.app/*',
      'https://v2.fareclaim.app/*',
    ]);

    expect(portalScript).toBeDefined();
    expect(portalScript?.run_at).toBe('document_idle');
    for (const pattern of portalScript?.matches ?? []) {
      expect(pattern.startsWith('https://')).toBe(true);
      expect(pattern).not.toContain('fareclaim.app');
      expect(pattern).not.toContain('<all_urls>');
    }
  });
});
