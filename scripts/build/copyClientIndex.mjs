import { copyFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const clientDir = join(process.cwd(), 'dist-client');
const clientHtml = join(clientDir, 'client.html');
const indexHtml = join(clientDir, 'index.html');

if (!existsSync(clientHtml) && !existsSync(indexHtml)) {
  throw new Error('Vite client build did not emit dist-client HTML.');
}

if (existsSync(clientHtml)) {
  copyFileSync(clientHtml, indexHtml);
}
