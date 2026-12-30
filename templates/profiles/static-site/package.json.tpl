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
    "test": "node --disable-warning=ExperimentalWarning --test tests/site.test.ts",
    "check": "node check.ts",
    "start": "node serve.ts"
  },
  "devDependencies": {
    "@types/react": "19.3.4",
    "@types/react-dom": "19.3.0",
    "esbuild": "^0.28.2",
    "react": "19.3.1",
    "react-dom": "19.3.1"
  },
  "imports": {
    "#kaiwu/app-host": "./deps/app-runtime/entry/product-host.ts",
    "#kaiwu/page-definition": "./deps/app-runtime/entry/page-definition.ts",
    "#kaiwu/view-runtime": "./deps/app-runtime/entry/view-runtime.ts",
    "#kaiwu/button": "./deps/assets/button/index.ts",
    "#kaiwu/dialog": "./deps/assets/dialog/index.ts"
  }
}
