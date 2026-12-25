{
  "name": "{{id}}",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "engines": { "node": ">=22.6" },
  "scripts": {
    "typecheck": "tsc --noEmit -p frontend/tsconfig.json && tsc --noEmit -p backend/tsconfig.json",
    "build": "node build.mjs",
    "check": "node check.mjs",
    "test": "node --test tests/*.test.mjs",
    "start": "node server.mjs"
  },
  "devDependencies": {
    "typescript": "7.1.2"
  }
}
