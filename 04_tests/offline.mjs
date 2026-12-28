import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
const read = (name) => fs.readFileSync(new URL('../' + name, import.meta.url), 'utf8');
const dir = '03_reference_solution/dist/';
const js = read(dir + 'index.html').match(/src="\.\/(assets\/[^"]+.js)"/)[1];
const css = read(dir + 'index.html').match(/href="\.\/(assets\/[^"]+.css)"/)[1];
const notices = ['LICENSE', 'docs/licenses/PlayCanvas.txt'].map(read).join('\n');
const out = read(dir + 'index.html')
  .replace(/<link rel="stylesheet".*?>/, () => '<style>' + read(dir + css) + '</style>')
  .replace(
    /<script type="module".*?<\/script>/,
    () =>
      '<script type="module">\n/*\n' +
      notices +
      '*/\n' +
      read(dir + js).replace(/<\/script/gi, '<\\/script') +
      '\n</script>',
  );
fs.writeFileSync(
  process.argv[2] || fileURLToPath(new URL('../BastionGrid-06573.html', import.meta.url)),
  out,
);
