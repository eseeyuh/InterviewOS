# Contributing

Use Node 24 and run `npm ci --ignore-scripts`. Keep desktop capabilities in the main process. Extend the command union, validate inputs and add a negative test whenever you add IPC. Scope database changes to the active owner and migrate existing databases. Increment the workflow version when prompts change.

Run `npm run format`, `npm run typecheck`, `npm run lint`, `npm test` and `npm run e2e`. Run `npm run test:security` and `npm run check:static`. Use synthetic fixtures. For UI changes inspect the generated test-results screenshots before copying them to docs. Never commit private interview records, logs, exported files or credentials. Keep live account checks outside CI.
