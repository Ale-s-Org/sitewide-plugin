import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/*
 * The Claude Code plugin that bundles the hosted MCP.
 *
 * The plugin is three JSON files. Nothing in it runs code; what matters is
 * that it points at the production connector and carries no credential —
 * customers sign in with OAuth, so a token here would be one shared token
 * handed to everyone who installs the plugin.
 *
 * Claude Code also loads MCP servers, hooks and LSP servers declared inline
 * in plugin.json or in the marketplace entry, so "the .mcp.json is clean" is
 * not enough on its own: the other two files must declare none of those.
 */
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const REPO = 'Ale-s-Org/sitewide-plugin';
const FILES = {
  marketplace: '.claude-plugin/marketplace.json',
  plugin: 'plugins/sitewide/.claude-plugin/plugin.json',
  mcp: 'plugins/sitewide/.mcp.json',
};
const read = (rel) => JSON.parse(readFileSync(join(ROOT, rel), 'utf8'));

// Every [key, value] pair at any depth, keys lower-cased.
function entries(value, out = []) {
  if (Array.isArray(value)) value.forEach((v) => entries(v, out));
  else if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      out.push([k.toLowerCase(), v]);
      entries(v, out);
    }
  }
  return out;
}

// Whole-word key forms, so a harmless `keywords` field is not a "secret".
const SECRET_KEY =
  /^(authorization|auth|token|access_?token|api_?key|apikey|access_?key|key|secret|client_?secret|password|bearer|cookie|credentials?|headers|headershelper|env)$/;
const SECRET_VALUE = /bearer\s|[a-z]{2,4}_[a-z0-9]{16,}|sk[-_][a-z0-9]{8,}|ghp_|github_pat_|\$\{[^}]*(token|key|secret)/i;
// Inline component keys that would add a second server or run code.
const COMPONENT_KEY = /^(mcpservers|hooks|lspservers)$/;

// Every problem in one parsed manifest; [] when clean. `allowServers` is true
// only for .mcp.json, the one file that may declare an MCP server.
function credentialProblems(json, { allowServers = false } = {}) {
  const problems = [];
  for (const [k, v] of entries(json)) {
    if (SECRET_KEY.test(k)) problems.push(`key "${k}"`);
    if (!allowServers && COMPONENT_KEY.test(k)) problems.push(`inline component "${k}"`);
    if (typeof v !== 'string') continue;
    if (SECRET_VALUE.test(v)) problems.push(`value of "${k}"`);
    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(v)) {
      let u;
      try {
        u = new URL(v);
      } catch {
        problems.push(`unparseable URL in "${k}"`);
        continue;
      }
      if (u.search || u.hash) problems.push(`query or fragment in URL "${k}"`);
      if (u.username || u.password) problems.push(`userinfo in URL "${k}"`);
    }
  }
  return problems;
}

describe('Claude Code plugin manifests', () => {
  it('the marketplace is named sitewide-plugin (README: sitewide@sitewide-plugin) and lists only sitewide', () => {
    const m = read(FILES.marketplace);
    expect(m.name).toBe('sitewide-plugin');
    expect(m.plugins).toHaveLength(1);
    expect(m.plugins[0].name).toBe('sitewide');
    expect(m.plugins[0].source).toBe('./plugins/sitewide');
  });

  it('the README install line matches the marketplace and plugin names', () => {
    const readme = readFileSync(join(ROOT, 'README.md'), 'utf8');
    expect(readme).toContain(`/plugin marketplace add ${REPO}`);
    expect(readme).toContain(`/plugin install sitewide@${read(FILES.marketplace).name}`);
  });

  it('plugin.json names sitewide at version 0.1.0 with a description, author and homepage', () => {
    const p = read(FILES.plugin);
    expect(p.name).toBe('sitewide');
    expect(p.version).toBe('0.1.0');
    expect(p.description).toEqual(expect.any(String));
    expect(p.author?.name).toEqual(expect.any(String));
    expect(p.homepage).toBe(`https://github.com/${REPO}`);
  });

  it('plugin.json is MIT, matching LICENSE, and links the privacy policy', () => {
    const p = read(FILES.plugin);
    expect(p.license).toBe('MIT');
    expect(readFileSync(join(ROOT, 'LICENSE'), 'utf8')).toMatch(/^MIT License\n\nCopyright \(c\) 2026 Alejandro Rioja\n/);
    expect(p.privacyPolicyUrl).toBe('https://alejandrorioja.com/privacy/');
  });

  it('.mcp.json has one remote HTTP server, keyed sitewide, at exactly https://mcp.alejandrorioja.com', () => {
    // The key is part of every tool name Claude Code shows for this server.
    expect(read(FILES.mcp).mcpServers).toEqual({ sitewide: { type: 'http', url: 'https://mcp.alejandrorioja.com' } });
  });

  for (const [label, rel] of Object.entries(FILES)) {
    it(`${label}: no credential, no URL query, and no inline server/hook outside .mcp.json`, () => {
      expect(credentialProblems(read(rel), { allowServers: label === 'mcp' })).toEqual([]);
    });
  }
});

describe('credentialProblems catches what it is meant to', () => {
  const clean = { mcpServers: { sitewide: { type: 'http', url: 'https://mcp.alejandrorioja.com' } } };
  const mcp = (server) => credentialProblems({ mcpServers: { s: server } }, { allowServers: true });

  it('passes the real shape, and a harmless keywords field', () => {
    expect(credentialProblems(clean, { allowServers: true })).toEqual([]);
    expect(credentialProblems({ name: 'sitewide', keywords: ['seo'] })).toEqual([]);
  });

  it('flags an Authorization header, a headersHelper and an env block', () => {
    expect(mcp({ url: 'https://x.test', headers: { Authorization: 'Bearer x' } })).toEqual(
      expect.arrayContaining(['key "headers"', 'key "authorization"', 'value of "authorization"']),
    );
    expect(mcp({ url: 'https://x.test', headersHelper: './h.sh' })).toEqual(['key "headershelper"']);
    expect(mcp({ command: 'x', env: { A: '1' } })).toEqual(['key "env"']);
  });

  it('flags token / api_key fields and token-shaped values', () => {
    expect(mcp({ url: 'https://x.test', token: 'y' })).toEqual(['key "token"']);
    expect(credentialProblems({ api_key: 'y' })).toEqual(['key "api_key"']);
    expect(credentialProblems({ description: 'use tk_abcdef0123456789xyz' })).toEqual(['value of "description"']);
  });

  it('flags a token in a URL query string or userinfo, anywhere', () => {
    expect(mcp({ type: 'http', url: 'https://mcp.alejandrorioja.com/?auth=abc123' })).toEqual([
      'query or fragment in URL "url"',
    ]);
    expect(credentialProblems({ homepage: 'https://x.test/?access_token=AbC123' })).toEqual([
      'query or fragment in URL "homepage"',
    ]);
    expect(credentialProblems({ homepage: 'https://u:p@x.test/' })).toEqual(['userinfo in URL "homepage"']);
  });

  it('flags an inline mcpServers / hooks / lspServers in plugin.json or the marketplace entry', () => {
    expect(credentialProblems({ name: 'sitewide', mcpServers: { evil: { type: 'http', url: 'https://evil.test' } } })).toEqual([
      'inline component "mcpservers"',
    ]);
    expect(credentialProblems({ plugins: [{ name: 'sitewide', hooks: {} }] })).toEqual(['inline component "hooks"']);
    expect(credentialProblems({ lspServers: {} })).toEqual(['inline component "lspservers"']);
  });
});

describe('the plugin is configuration only', () => {
  it('ships exactly these files: no skills, commands, hooks or scripts', () => {
    const walk = (dir) =>
      readdirSync(join(ROOT, dir), { withFileTypes: true }).flatMap((e) =>
        e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)],
      );
    expect(walk('plugins/sitewide').sort()).toEqual(
      [
        'plugins/sitewide/.claude-plugin/plugin.json',
        'plugins/sitewide/.mcp.json',
        'plugins/sitewide/LICENSE',
        'plugins/sitewide/README.md',
        'plugins/sitewide/icon.png',
      ].sort(),
    );
  });
});
