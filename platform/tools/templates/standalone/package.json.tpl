{
  "name": "{{id}}",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "engines": { "node": ">=24" },
  "scripts": {
    "build": "node build.mjs",
    "check": "node check.mjs",
    "test": "node --test tests/*.test.mjs",
    "start": "node server.mjs"
  }
}