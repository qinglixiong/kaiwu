{
  "name": "{{id}}",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "engines": { "node": ">=26" },
  "scripts": {
    "typecheck": "tsc --noEmit -p tsconfig.json",
    "build": "npm run typecheck && node build.mjs",
    "check": "npm run typecheck && node check.mjs",
    "test": "node --test tests/*.test.mjs",
    "start": "node server.mjs"
  },
  "devDependencies": {
    "typescript": "7.1.2"
  }
}
