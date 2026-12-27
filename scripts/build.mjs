import { readFile, writeFile } from 'node:fs/promises';
import { validate } from './refresh.mjs';
const read = (path) => readFile('docs/' + path, 'utf8');
const [template, style, mark, data, ...scripts] = await Promise.all(
  [
    'index.html',
    'assets/style.css',
    'assets/mark.svg',
    'data/spy.json',
    'assets/engine.js',
    'assets/chart.js',
    'assets/locale.js',
    'assets/app.js',
  ].map(read),
);
validate(JSON.parse(data));
const code = scripts
  .join('\n')
  .replace(/^import .*;$/gm, '')
  .replace(/^export /gm, '');
const output = template
  .replaceAll('assets/mark.svg', 'data:image/svg+xml;base64,' + Buffer.from(mark).toString('base64'))
  .replace('<link rel="stylesheet" href="assets/style.css">', () => '<style>\n' + style + '</style>')
  .replace(
    '<script type="module" src="assets/app.js"></script>',
    () => '<script>\nwindow.SPY_DATA=' + data.trim() + ';\n(()=>{\n' + code + '\n})();\n</script>',
  );
if (output.includes('src="assets/')) throw Error('Unbundled script');
await writeFile('标普500定投策略对比_展示页.html', output);
console.log('Built standalone page', Buffer.byteLength(output), 'bytes');
