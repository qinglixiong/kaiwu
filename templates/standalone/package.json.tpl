{
  "name": "{{id}}",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "engines": { "node": ">=24.0.0" },
  "scripts": {
    "typecheck": "tsc --noEmit -p frontend/tsconfig.json && tsc --noEmit -p backend/tsconfig.json",
    "build": "node build.ts",
    "check": "node check.ts",
    "test": "node --test tests/*.test.ts",
    "acceptance": "node acceptance.ts",
    "start": "node server.ts"
  },
  "devDependencies": {
    "typescript": "7.1.2"
  }
}
