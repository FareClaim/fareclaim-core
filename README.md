# FareClaim Core (Public Auditable Engine & Side Panel)

This repository contains the client-side parsing, overcharge detection, PII redaction, and Manifest V3 Chrome Side Panel source code powering [fareclaim.app](https://fareclaim.app).

- `packages/fare-engine/`: Zero-network TypeScript parsers, multi-state anomaly detectors, claim-window evaluator, and PII redactor.
- `browser-extension/`: Manifest V3 Chrome & Edge Side Panel (`connect-src 'none'`, zero `cookies` permission, strict per-portal `host_permissions`).

## Verify Locally
```bash
cd packages/fare-engine && npm install && npm test && npm run build
cd ../browser-extension && npm install && npm test && npm run build
```

## License
Licensed under **PolyForm Noncommercial 1.0.0** (see `LICENSE`). Free for personal use, commuters, journalists, researchers, charities, and public-interest auditing.
