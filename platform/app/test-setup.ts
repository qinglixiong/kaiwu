/** 测试进程前置：安装控制台应用清单（`npm run test:one` 通过 `--import` 预载，测试文件不必逐个安装）。 */
import { installConsoleModules } from './platform-modules.ts';

installConsoleModules();
