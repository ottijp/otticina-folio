# Otticina Folio

- RSS reader
- Read later
- Bookmark

## Directory structure

This repository uses npm workspace.

- `apps/api`: API, worker, OPML importer
- `apps/web`: Web app

## Dev

### Install

```sh
npm install
```

### Start dev server

```sh
export LOGIN_SECRET='<your secret>'
export SESSION_KEY='<cryptographically strong 64 chars hex string>'
npm run dev:api
npm run dev:worker
npm run dev:web
```

### Check

```sh
npm test
npm run typecheck
npm run build
```

### Build

```sh
npm ci
npm run build
```

## Production

```sh
export LOGIN_SECRET='<your secret>'
export SESSION_KEY='<cryptographically strong 64 chars hex string>'
export NODE_ENV=production
export DB_PATH='/path/to/db/folio.sqlite'
npm run start:api
npm run start:worker
```

DB migration is done automatically on app startup.

## Import OPML

```sh
DB_PATH='/path/to/db/folio.sqlite' npm run start:import -- /path/to/opml/feedly.opml
```

## License

This project is licensed under the [MIT License](LICENSE).

## Third-party notices

- [spdx-exceptions 2.5.0](https://www.npmjs.com/package/spdx-exceptions/v/2.5.0)
  - Copyright © 2010–2015 Linux Foundation and its Contributors.
  - Licensed under [Creative Commons Attribution 3.0 Unported](https://creativecommons.org/licenses/by/3.0/).
