{
  "name": "{{id}}",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "engines": { "node": ">=26" },
  "scripts": {
    "typecheck": "tsc --noEmit -p tsconfig.json",
    "build": "node build.mjs",
    "check": "node check.mjs",
    "test": "node --test tests/*.test.mjs",
    "start": "node server.mjs"
  },
  "devDependencies": {
    "typescript": "7.1.2"
  }
}
