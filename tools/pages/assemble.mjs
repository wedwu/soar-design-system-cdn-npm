// Assemble the GitHub Pages site: the Storybook at the root, and every sample
// under samples/<name>/ as a live demo, with an index page listing them.
//
//   npm run build && npm run cdn:stage && npm run build -w @soar-awesome/storybook
//   PAGES_BASE=/soar-design-system-cdn-npm/ npm run pages:assemble
//
// PAGES_BASE is the path the site is served from (default "/", for previewing
// _site/ locally with any static server). Output: _site/ (gitignored).

import { execSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = join(ROOT, '_site');
const BASE = (process.env.PAGES_BASE ?? '/').replace(/\/?$/, '/');

const run = (cmd) => execSync(cmd, { cwd: ROOT, stdio: 'inherit' });
const need = (path, hint) => {
  if (!existsSync(join(ROOT, path))) throw new Error(`${path} missing. Run \`${hint}\` first.`);
};

need('apps/storybook/storybook-static', 'npm run build -w @soar-awesome/storybook');
need('cdn-release', 'npm run build && npm run cdn:stage');

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });

// 1. Storybook at the site root.
cpSync(join(ROOT, 'apps/storybook/storybook-static'), OUT, { recursive: true });

// 2. Bundler samples, each built for its own subpath.
const samples = [
  { slug: 'react', title: 'React + Vite', dir: 'react-vite', build: (b) => `npm run build -w sample-react-vite -- --base ${b}`, dist: 'dist' },
  { slug: 'vue', title: 'Vue + Vite', dir: 'vue-vite', build: (b) => `npm run build -w sample-vue-vite -- --base ${b}`, dist: 'dist' },
  {
    slug: 'angular',
    title: 'Angular CLI',
    dir: 'angular-cli',
    build: (b) => `npm run build -w sample-angular-cli -- --base-href ${b}`,
    dist: 'dist/browser',
    minNode: '22.22.3',
  },
];

const older = (a, b) => {
  const [x, y] = [a, b].map((v) => v.replace(/^v/, '').split('.').map(Number));
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] < y[i];
  return false;
};

const built = [];
for (const s of samples) {
  if (s.minNode && older(process.version, s.minNode)) {
    // CI always has a new enough Node; locally, skip rather than fail the whole site.
    if (process.env.CI) throw new Error(`${s.title} needs Node ${s.minNode}+, found ${process.version}.`);
    console.warn(`! Skipping ${s.title}: needs Node ${s.minNode}+, found ${process.version}.`);
    continue;
  }
  run(s.build(`${BASE}samples/${s.slug}/`));
  cpSync(join(ROOT, 'samples', s.dir, s.dist), join(OUT, 'samples', s.slug), { recursive: true });
  built.push(s);
}

// 3. The no-build CDN sample, served against the staged CDN tree. Its URLs stay
//    absolute (WA's loader derives its base path from its own src), so they are
//    re-rooted under BASE instead of made relative.
for (const dir of ['soar-awesome', 'webawesome']) {
  cpSync(join(ROOT, 'cdn-release', dir), join(OUT, 'cdn-release', dir), { recursive: true });
}
const cdnHtml = readFileSync(join(ROOT, 'samples/cdn-html/index.html'), 'utf8').replaceAll('"/cdn-release/', `"${BASE}cdn-release/`);
mkdirSync(join(OUT, 'samples/cdn'), { recursive: true });
writeFileSync(join(OUT, 'samples/cdn/index.html'), cdnHtml);
built.push({ slug: 'cdn', title: 'Plain HTML + CDN', dir: 'cdn-html' });

// 4. Index of the samples.
const items = built
  .map((s) => `      <li><a href="${s.slug}/">${s.title}</a> <span>source: <code>samples/${s.dir}</code></span></li>`)
  .join('\n');
writeFileSync(
  join(OUT, 'samples/index.html'),
  `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Soar Awesome · Samples</title>
  <style>
    :root { color-scheme: light dark; font-family: system-ui, sans-serif; }
    body { max-width: 40rem; margin: 0 auto; padding: 2rem 1rem; line-height: 1.5; }
    li { margin: 0.5rem 0; }
    span { color: GrayText; font-size: 0.9em; margin-left: 0.5rem; }
  </style>
</head>
<body>
  <h1>Soar Awesome samples</h1>
  <p>The same components consumed four ways. <a href="../">Back to the Storybook</a>.</p>
  <ul>
${items}
  </ul>
</body>
</html>
`,
);

console.log(`\n_site/ assembled for base ${BASE}: storybook + samples (${built.map((s) => s.slug).join(', ')})`);
