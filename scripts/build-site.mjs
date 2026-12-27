// Assemble the folder Cloudflare serves (dist/): the simple watch at /, the Rolex at /rolex/.
// In the repository the two pages link to each other as ../js/ and ../rolex/; on the site those links are rewritten here.
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const root = fileURLToPath(new URL('..', import.meta.url));
const out = join(root, 'dist');
const PAGE_FILES = ['index.html', 'app.js', 'model.js', 'proofs.js'];
const SIMPLE = 'href="../js/index.html"', ROLEX = 'href="../rolex/index.html"';

function page(from, to, simpleHref, rolexHref) {
    mkdirSync(join(out, to), { recursive: true });
    for (const f of PAGE_FILES) cpSync(join(root, from, f), join(out, to, f));
    const file = join(out, to, 'index.html');
    let html = readFileSync(file, 'utf8');
    for (const [link, href] of [[SIMPLE, simpleHref], [ROLEX, rolexHref]]) {
        const found = html.split(link).length - 1;
        if (found !== 1) throw new Error(`${from}/index.html: expected ${link} once, found it ${found} times`);
        html = html.replace(link, `href="${href}"`);
    }
    writeFileSync(file, html);
}

rmSync(out, { recursive: true, force: true });
page('js', '.', './', 'rolex/');
page('rolex', 'rolex', '../', './');
cpSync(join(root, 'js', '_headers'), join(out, '_headers'));
console.log('Site assembled in dist/: / is the simple watch, /rolex/ is the Rolex.');
