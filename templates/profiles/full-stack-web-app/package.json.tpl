{
  "name": "{{id}}",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "engines": {
    "node": ">=24.0.0"
  },
  "scripts": {
    "build": "node build.ts",
    "test": "node --disable-warning=ExperimentalWarning --test tests/app.test.ts",
    "check": "node check.ts",
    "start": "node server.ts"
  }
}
