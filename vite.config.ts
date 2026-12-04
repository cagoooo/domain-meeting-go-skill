import {defineConfig, type Plugin} from 'vite';
import {execSync} from 'node:child_process';
import {readFileSync, writeFileSync, existsSync} from 'node:fs';
import {resolve} from 'node:path';

const pkg = JSON.parse(readFileSync('package.json', 'utf8')) as {version: string; releaseNotes?: string};
const APP_VERSION = pkg.version;
let sha = 'dev';
try {
  sha = (process.env.GITHUB_SHA?.slice(0, 7)) || execSync('git rev-parse --short HEAD').toString().trim();
} catch { /* 沒有 git 時用 dev */ }
// 同一個 commit 重跑建置版本號不變（避免更新通知反覆跳）
const BUILD_VERSION = `${APP_VERSION}-${sha}`;

/** 把版本號填進 index.html、sw.js，並輸出 version.json */
function versionStamp(): Plugin {
  let outDir = 'dist';
  return {
    name: 'version-stamp',
    configResolved(c) { outDir = c.build.outDir; },
    transformIndexHtml(html) { return html.replaceAll('__APP_VERSION__', APP_VERSION); },
    writeBundle() {
      const sw = resolve(outDir, 'sw.js');
      if (existsSync(sw)) writeFileSync(sw, readFileSync(sw, 'utf8').replace('__BUILD_VERSION__', BUILD_VERSION));
      writeFileSync(
        resolve(outDir, 'version.json'),
        JSON.stringify({version: APP_VERSION, build: BUILD_VERSION, notes: pkg.releaseNotes || '', releasedAt: new Date().toISOString()}, null, 2),
      );
    },
  };
}

export default defineConfig({
  base: './',
  define: {
    __APP_VERSION__: JSON.stringify(APP_VERSION),
    __BUILD_VERSION__: JSON.stringify(BUILD_VERSION),
  },
  plugins: [versionStamp()],
});
