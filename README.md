# SiteWide Claude Code plugin

A Claude Code plugin marketplace with one plugin, `sitewide`, which connects
Claude Code to the hosted [SiteWide](https://alejandrorioja.com) MCP server:
marketing and SEO data for sites you own (GA4, Search Console, Google Ads,
Bing, Ahrefs, Semrush, a technical-SEO crawler, Core Web Vitals and more).

## Install

```
/plugin marketplace add Ale-s-Org/sitewide-plugin
/plugin install sitewide@sitewide-plugin
```

On a recent Claude Code, one line does both:
`/plugin install sitewide --marketplace Ale-s-Org/sitewide-plugin`.

The plugin holds no token. After installing, open `/mcp`, pick `sitewide` and
sign in with your alejandrorioja.com account (OAuth).

Not on Claude Code? claude.ai, ChatGPT and Cursor can use the connector URL
`https://mcp.alejandrorioja.com` directly.

## Development

The plugin is configuration only. The tests (vitest) check that the manifests
carry no credential and point at the production connector.

```
npm ci
npm test
claude plugin validate --strict .
claude plugin validate --strict --profile directory plugins/sitewide
```

Every change users should get needs a `version` bump in
`plugins/sitewide/.claude-plugin/plugin.json`: Claude Code uses it to decide
when to update an installed plugin.

## License

MIT. See [LICENSE](LICENSE).
