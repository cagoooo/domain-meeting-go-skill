// 把 skill/ 打包成 public/domain-meeting-report.zip：SKILL.md 必須在壓縮檔最上層（Gemini 規定）
import {readdirSync, readFileSync, statSync, writeFileSync, mkdirSync} from 'node:fs';
import {join, relative, sep} from 'node:path';
import {zipSync} from 'fflate';

const root = 'skill';
const files = {};
(function walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else files[relative(root, p).split(sep).join('/')] = readFileSync(p);
  }
})(root);
if (!files['SKILL.md']) throw new Error('skill/SKILL.md 不存在');
mkdirSync('public', {recursive: true});
writeFileSync('public/domain-meeting-report.zip', zipSync(files, {level: 9}));
writeFileSync('public/SKILL.md', files['SKILL.md']);
console.log('已打包：', Object.keys(files).join(', '));
