import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const metadata = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const npm = process.env.npm_execpath;
if (!npm) throw new Error('Run through npm run package:consumer.');
const consumer = mkdtempSync(join(tmpdir(), 'briosa-js-consumer-'));

function run(command, arguments_, cwd, expectSilent = false) {
  const result = spawnSync(command, arguments_, { cwd, encoding: 'utf8' });
  assert.equal(
    result.status,
    0,
    // tsc reports on stdout, so an empty stderr must not hide it.
    result.error?.message || result.stderr || result.stdout,
  );
  if (expectSilent)
    assert.equal(
      result.stderr,
      '',
      'Unexpected runtime warning: ' + result.stderr,
    );
  return result.stdout;
}

// The installed declarations are the source for the set of public enum types.
// Follow aliases and indexed-access types as well as direct literal unions.
async function verifyEnums(packageRoot, installed) {
  const entry = join(packageRoot, installed.types);
  const program = ts.createProgram([entry], {
    module: ts.ModuleKind.NodeNext,
    target: ts.ScriptTarget.ES2022,
    skipLibCheck: true,
  });
  const checker = program.getTypeChecker();
  const rootModule = checker.getSymbolAtLocation(program.getSourceFile(entry));
  const probe = join(consumer, 'enumerations.mjs');
  writeFileSync(probe, "export * from 'briosa';\n");
  const runtime = await import(pathToFileURL(probe).href);
  const missing = [];
  let checked = 0;
  for (const exported of checker.getExportsOfModule(rootModule)) {
    const symbol =
      exported.flags & ts.SymbolFlags.Alias
        ? checker.getAliasedSymbol(exported)
        : exported;
    if (!(symbol.flags & ts.SymbolFlags.TypeAlias)) continue;
    const type = checker.getDeclaredTypeOfSymbol(symbol);
    if (!type.isUnion()) continue;
    const choices = type.types;
    if (!choices.every((choice) => choice.isStringLiteral())) continue;
    const name = exported.name;
    const values = runtime[name];
    if (!values || typeof values !== 'object') {
      missing.push(name);
      continue;
    }
    assert.ok(Object.isFrozen(values), name + ' must be frozen');
    assert.deepEqual(
      Object.values(values).sort(),
      choices.map((choice) => choice.value).sort(),
      name + ' runtime values differ from the installed type',
    );
    checked++;
  }
  assert.deepEqual(
    missing,
    [],
    'Enums missing at runtime: ' + missing.join(', '),
  );
  assert.ok(checked >= 101, 'Expected all previously published enum families');
  console.log('Verified ' + checked + ' public runtime enums.');
}

function verifyReadme(packageRoot) {
  const readme = readFileSync(join(packageRoot, 'README.md'), 'utf8');
  const missing = [];
  for (const [, target] of readme.matchAll(/\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
    if (/^(?:[a-z][a-z\d+.-]*:|#)/i.test(target)) continue;
    const file = resolve(
      packageRoot,
      decodeURIComponent(target.split(/[?#]/)[0]),
    );
    if (!file.startsWith(packageRoot + sep) || !existsSync(file))
      missing.push(target);
  }
  assert.deepEqual(
    missing,
    [],
    'Broken installed README links: ' + missing.join(', '),
  );
}

function writeExamples(packageRoot) {
  const readme = readFileSync(join(packageRoot, 'README.md'), 'utf8');
  const snippets = [
    ...readme.matchAll(
      /^[ \t]*```(?:ts|typescript)[ \t]*\r?\n([\s\S]*?)^[ \t]*```[ \t]*\r?$/gim,
    ),
  ];
  // Later examples reuse the client and imports introduced in Usage.
  assert.ok(
    snippets.length >= 5,
    'Expected the Usage and continuation examples',
  );
  writeFileSync(
    join(consumer, 'examples.ts'),
    snippets.map((match) => match[1]).join('\n'),
  );
}

// Plain require must load the build that import loads, without a warning.
function verifyCommonJs() {
  writeFileSync(
    join(consumer, 'plain.cjs'),
    `const assert = require('node:assert/strict');
const required = require('briosa');
const client = required.createBriosaClient();
void client.stop();
import('briosa').then((imported) => {
  const names = Object.keys(imported);
  assert.ok(names.length > 0);
  assert.deepEqual(Object.keys(required), names);
  for (const name of names)
    assert.equal(required[name], imported[name], name);
});
`,
  );
  run(process.execPath, ['plain.cjs'], consumer, true);
  writeFileSync(
    join(consumer, 'compiled.cts'),
    `import { createBriosaClient, FrameAxis } from 'briosa';
if (!Object.isFrozen(FrameAxis)) throw new Error('Missing enum values');
const client = createBriosaClient();
void client.stop();
`,
  );
  for (const mode of ['NodeNext', 'CommonJS']) {
    run(
      process.execPath,
      [
        join(root, 'node_modules/typescript/bin/tsc'),
        '--target',
        'ES2022',
        '--module',
        mode,
        '--strict',
        '--skipLibCheck',
        '--outDir',
        mode,
        'compiled.cts',
      ],
      consumer,
    );
    const output = join(mode, 'compiled.cjs');
    assert.match(
      readFileSync(join(consumer, output), 'utf8'),
      /require\(["']briosa["']\)/,
    );
    run(process.execPath, [output], consumer, true);
  }
  console.log(
    'Verified plain and compiled CommonJS on ' + process.version + '.',
  );
}

function verifyDynamicImport() {
  writeFileSync(
    join(consumer, 'dynamic.cjs'),
    `async function main() {
  const { createBriosaClient } = await import('briosa');
  const client = createBriosaClient();
  await client.stop();
}
main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
`,
  );
  run(process.execPath, ['dynamic.cjs'], consumer, true);
}

try {
  const [packed] = JSON.parse(
    run(
      process.execPath,
      [npm, 'pack', '--json', '--pack-destination', consumer],
      root,
    ),
  );
  assert.equal(packed.name, metadata.name);
  // Before registry publication, use the actual tarball under the same local
  // dependency name that npm's briosa@npm:<published-name>@<version> alias uses.
  writeFileSync(
    join(consumer, 'package.json'),
    JSON.stringify({
      name: 'briosa-consumer-smoke',
      private: true,
      type: 'module',
      dependencies: { briosa: `file:./${packed.filename}` },
    }),
  );
  run(
    process.execPath,
    [
      npm,
      'install',
      '--engine-strict',
      '--prefer-offline',
      '--ignore-scripts',
      '--no-audit',
      '--no-fund',
    ],
    consumer,
  );
  const installed = JSON.parse(
    readFileSync(join(consumer, 'node_modules/briosa/package.json'), 'utf8'),
  );
  assert.equal(installed.name, metadata.name);
  const packageRoot = join(consumer, 'node_modules/briosa');
  // Client 0.6 serves one ES module build to import and to require. Its
  // range admits only Node.js versions that load it without a warning.
  assert.equal(installed.engines.node, '^20.19.0 || ^22.13.0 || >=23.5.0 <27');
  assert.equal(installed.type, 'module');
  assert.equal(installed.main, './dist/index.js');
  assert.equal(installed.types, './dist/index.d.ts');
  assert.deepEqual(installed.exports, {
    '.': {
      types: './dist/index.d.ts',
      import: './dist/index.js',
      default: './dist/index.js',
    },
  });
  verifyCommonJs();
  verifyDynamicImport();
  await verifyEnums(packageRoot, installed);
  verifyReadme(packageRoot);
  writeExamples(packageRoot);
  const program = `import { createBriosaClient, getWorkingDirectory, angleBetweenLineAndPlane, ObjectType } from 'briosa';
const client = createBriosaClient();
if (typeof getWorkingDirectory !== 'function') throw new Error('Missing MP export');
// Compile this named call against the packed declarations without executing SA.
const namedCall = () => angleBetweenLineAndPlane(client, {
  selectedLine: { collectionName: 'C', objectName: 'L', objectType: ObjectType.line },
  selectedPlane: { collectionName: 'C', objectName: 'P', objectType: ObjectType.plane },
  angleTolerance: 0,
});
if (typeof namedCall !== 'function') throw new Error('Missing named call');
await client.stop();
console.log('Verified short briosa import');
`;
  writeFileSync(join(consumer, 'consumer.mjs'), program);
  run(process.execPath, ['consumer.mjs'], consumer, true);
  writeFileSync(join(consumer, 'consumer.ts'), program);
  // A program written against the Client 0.5.0 declarations must still
  // type-check against these: no new required member, nothing removed or
  // narrowed, and the same constructors. So must calls that supply or omit
  // the inputs Client 0.6 made optional. The last two programs check the
  // item references that replaced the published object references.
  for (const name of [
    'structural-0.5.0.ts',
    'relationship-lists.ts',
    'tcp-fixtures.ts',
    'item-references.ts',
  ]) {
    const source = readFileSync(join(root, 'tests/compat', name), 'utf8');
    assert.ok(source.includes("from '../../src/index.js'"));
    writeFileSync(
      join(consumer, name),
      source.replaceAll("from '../../src/index.js'", "from 'briosa'"),
    );
  }
  for (const exactOptional of [[], ['--exactOptionalPropertyTypes']]) {
    run(
      process.execPath,
      [
        join(root, 'node_modules/typescript/bin/tsc'),
        '--noEmit',
        '--module',
        'NodeNext',
        '--moduleResolution',
        'NodeNext',
        '--target',
        'ES2022',
        '--strict',
        ...exactOptional,
        '--skipLibCheck',
        'consumer.ts',
        'examples.ts',
        'structural-0.5.0.ts',
        'relationship-lists.ts',
        'tcp-fixtures.ts',
        'item-references.ts',
      ],
      consumer,
    );
  }
  console.log(
    `Verified packed ${metadata.name}@${metadata.version} with JavaScript and TypeScript imports from 'briosa'.`,
  );
} finally {
  if (dirname(consumer) === resolve(tmpdir())) {
    rmSync(consumer, { recursive: true, force: true });
  }
}
