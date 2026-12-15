// Compares the packed declarations with those of the published baseline
// release. Every name the baseline exports from its entry point, including the
// operation and value surfaces re-exported with `export *`, gets a generated
// check that is type-checked with and without exactOptionalPropertyTypes:
//
// - a type must accept every baseline value (no new required member, nothing
//   narrowed) and fit wherever the baseline type was used (nothing removed,
//   no union member added);
// - a value (function, constant, or class) must be usable wherever its
//   baseline counterpart was;
// - every method of an exported interface or class must accept the baseline
//   method's arguments, checked on its own because TypeScript compares method
//   parameters bivariantly inside the type checks above;
// - a name the candidate no longer exports fails to resolve.
//
// The input properties listed in `widened` became optional after the
// baseline. Each gets its own checks in place of the one it can no longer
// pass; every other check still applies to its type.
//
// Usage: npm run package:declarations [-- --release <version> --baseline <published tarball>]
// Without --baseline the tarball is downloaded from the npm registry. Either
// way its SHA-256 must match the pinned release.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import ts from 'typescript';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const metadata = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
// Keep the original 0.5.0 checks and cover public names added since then.
// Count exports as a check that TypeScript resolved the intended package.
const baselines = new Map([
  [
    '0.5.0',
    {
      exports: 1814,
      sha256:
        '7d0583ed9b6ec489d3f93af74df877a01856138913952e7e0ca098a3344105cd',
    },
  ],
  [
    '0.5.2',
    {
      exports: 1823,
      sha256:
        '263e5c541aa8b55903cbde81368d6001ee3dc08df367c71632db917ad704b8e9',
    },
  ],
  [
    '0.6.0',
    {
      exports: 1823,
      sha256:
        '1b8d1786ca3f2a4c6452126a8e2bec45ee82f6ddc5595e3a4a95b326295767f1',
    },
  ],
]);
// The 0.5.x baselines required these inputs. Against 0.6.0,
// check both directions of assignability for every type.
const widenedIn060 = new Map([
  ['ExtractGeometryFromPointCloudsInput', ['boundingPoints']],
  ['MakeNewSaReportInput', ['saReportTemplate']],
  [
    'SetRelationshipAssociatedDataInput',
    ['individualPoints', 'pointGroups', 'pointClouds', 'objects'],
  ],
]);
const { values: options } = parseArgs({
  options: {
    release: { type: 'string', default: '0.5.0' },
    baseline: { type: 'string' },
  },
});
const version = options.release;
const baseline = baselines.get(version);
const widened = version === '0.6.0' ? new Map() : widenedIn060;
assert.ok(baseline, 'Unknown declaration baseline.');
const npm = process.env.npm_execpath;
if (!npm) throw new Error('Run through npm run package:declarations.');

function run(command, arguments_, cwd) {
  const result = spawnSync(command, arguments_, { cwd, encoding: 'utf8' });
  assert.equal(
    result.status,
    0,
    result.error?.message || result.stdout || result.stderr,
  );
  return result.stdout;
}

const consumer = mkdtempSync(join(tmpdir(), 'briosa-js-declarations-'));
try {
  const unscoped = metadata.name.slice(1).replace('/', '-');
  // The candidate can still have the baseline version before a release bump.
  // Keep separate files so packing it cannot replace the verified baseline.
  const baselineFile = join(consumer, 'baseline.tgz');
  const supplied = options.baseline;
  if (supplied !== undefined) {
    copyFileSync(resolve(supplied), baselineFile);
  } else {
    // npm downloads the published tarball under this same file name.
    const [downloaded] = JSON.parse(
      run(
        process.execPath,
        [
          npm,
          'pack',
          `${metadata.name}@${version}`,
          '--json',
          '--pack-destination',
          consumer,
        ],
        consumer,
      ),
    );
    assert.equal(
      downloaded.filename,
      `${unscoped}-${version}.tgz`,
      'npm downloaded an unexpected baseline file.',
    );
    renameSync(join(consumer, downloaded.filename), baselineFile);
  }
  assert.equal(
    createHash('sha256').update(readFileSync(baselineFile)).digest('hex'),
    baseline.sha256,
    'The baseline tarball differs from the published release.',
  );

  const [packed] = JSON.parse(
    run(
      process.execPath,
      [npm, 'pack', '--json', '--pack-destination', consumer],
      root,
    ),
  );
  writeFileSync(
    join(consumer, 'package.json'),
    JSON.stringify({
      name: 'briosa-declaration-comparison',
      private: true,
      type: 'module',
      dependencies: {
        'briosa-baseline': 'file:./baseline.tgz',
        'briosa-candidate': `file:./${packed.filename}`,
      },
    }),
  );
  run(
    process.execPath,
    [
      npm,
      'install',
      '--prefer-offline',
      '--ignore-scripts',
      '--no-audit',
      '--no-fund',
    ],
    consumer,
  );

  // TypeScript treats copies with the same package name and version as
  // identical, even if their declarations differ. Give the installed test
  // copy a distinct version before compiling a candidate awaiting its bump.
  if (metadata.version === version) {
    const file = join(consumer, 'node_modules/briosa-candidate/package.json');
    const installed = JSON.parse(readFileSync(file, 'utf8'));
    assert.equal(installed.name, metadata.name);
    assert.equal(installed.version, version);
    installed.version += '-candidate';
    writeFileSync(file, JSON.stringify(installed));
  }

  const compilerOptions = {
    module: ts.ModuleKind.NodeNext,
    moduleResolution: ts.ModuleResolutionKind.NodeNext,
    target: ts.ScriptTarget.ES2022,
    strict: true,
    skipLibCheck: true,
    noEmit: true,
  };

  // Every name the baseline exports, with the meanings it has there.
  const probe = join(consumer, 'probe.ts');
  writeFileSync(
    probe,
    "import * as Baseline from 'briosa-baseline';\nexport { Baseline };\n",
  );
  const probeProgram = ts.createProgram([probe], compilerOptions);
  const checker = probeProgram.getTypeChecker();
  const importDeclaration = probeProgram
    .getSourceFile(probe)
    .statements.find(ts.isImportDeclaration);
  const moduleSymbol = checker.getSymbolAtLocation(
    importDeclaration.moduleSpecifier,
  );
  assert.ok(moduleSymbol, 'Could not resolve the baseline package.');
  const typeFlags =
    ts.SymbolFlags.Interface |
    ts.SymbolFlags.TypeAlias |
    ts.SymbolFlags.Class |
    ts.SymbolFlags.Enum;
  const valueFlags =
    ts.SymbolFlags.Variable |
    ts.SymbolFlags.Function |
    ts.SymbolFlags.Class |
    ts.SymbolFlags.Enum;
  // The members of an interface's or a class's instance type that are
  // declared with method syntax, whose parameters are compared bivariantly.
  function methodsOf(target) {
    if (
      (target.flags & (ts.SymbolFlags.Interface | ts.SymbolFlags.Class)) ===
      0
    )
      return [];
    const methods = [];
    const instance = checker.getDeclaredTypeOfSymbol(target);
    for (const property of checker.getPropertiesOfType(instance)) {
      const declarations = (property.declarations ?? []).filter(
        (declaration) =>
          ts.isMethodSignature(declaration) ||
          ts.isMethodDeclaration(declaration),
      );
      if (declarations.length === 0) continue;
      const name = declarations[0].name;
      // A computed key such as [Symbol.asyncDispose] is indexed by its type.
      const key = ts.isComputedPropertyName(name)
        ? `[typeof ${name.expression.getText()}]`
        : `[${JSON.stringify(property.name)}]`;
      methods.push({
        label: key.replace(/\W+/gu, '_').replace(/^_|_$/gu, ''),
        key,
        overloaded: declarations.length > 1,
        generic: declarations.some(
          (declaration) => (declaration.typeParameters?.length ?? 0) > 0,
        ),
      });
    }
    return methods;
  }

  const exportsList = checker
    .getExportsOfModule(moduleSymbol)
    .map((symbol) => {
      const target =
        symbol.flags & ts.SymbolFlags.Alias
          ? checker.getAliasedSymbol(symbol)
          : symbol;
      return {
        name: symbol.name,
        type: (target.flags & typeFlags) !== 0,
        value: (target.flags & valueFlags) !== 0,
        generic: (target.declarations ?? []).some(
          (declaration) => (declaration.typeParameters?.length ?? 0) > 0,
        ),
        methods: methodsOf(target),
      };
    })
    .sort((left, right) => left.name.localeCompare(right.name, 'en'));
  assert.equal(
    exportsList.length,
    baseline.exports,
    'The baseline declarations did not export the expected names.',
  );
  // Parameters<> sees only the last overload and erases type parameters, so
  // such a method needs a hand-written check instead of a partial one.
  const unsupported = exportsList.flatMap((entry) =>
    entry.methods
      .filter((method) => method.overloaded || method.generic)
      .map((method) => `${entry.name}${method.key}`),
  );
  assert.deepEqual(
    unsupported,
    [],
    'An overloaded or generic method needs a hand-written check.',
  );
  const generic = exportsList.filter((entry) => entry.generic && entry.type);
  assert.deepEqual(
    generic.map((entry) => entry.name),
    [],
    'A generic exported type needs a hand-written check.',
  );
  const unclassified = exportsList.filter(
    (entry) => !entry.type && !entry.value,
  );
  assert.deepEqual(
    unclassified.map((entry) => entry.name),
    [],
    'An export is neither a type nor a value.',
  );

  for (const name of widened.keys()) {
    assert.ok(
      exportsList.some((entry) => entry.name === name && entry.type),
      `The baseline has no ${name} type to widen.`,
    );
  }

  // One named check per comparison, so a failure names the export.
  const lines = [
    "import type * as Old from 'briosa-baseline';",
    "import type * as New from 'briosa-candidate';",
    'type Extends<A, B> = [A] extends [B] ? true : false;',
    'type Not<T extends boolean> = T extends true ? false : true;',
    'type Check<T extends true> = T;',
    // T as it is for a caller that supplies every property in K.
    'type Supplied<T, K extends keyof T> = Omit<T, K> & { readonly [P in K]-?: Exclude<T[P], undefined> };',
  ];
  let types = 0;
  let values = 0;
  let methods = 0;
  let widenings = 0;
  for (const entry of exportsList) {
    if (entry.type) {
      // Structural assignability alone permits a published optional member
      // to disappear, breaking consumers that read it.
      lines.push(
        `export type T_${entry.name}_retains_keys = Check<Extends<keyof Old.${entry.name}, keyof New.${entry.name}>>;`,
        `export type T_${entry.name}_accepts_baseline = Check<Extends<Old.${entry.name}, New.${entry.name}>>;`,
      );
      const optional = widened.get(entry.name);
      if (optional === undefined) {
        lines.push(
          `export type T_${entry.name}_fits_baseline = Check<Extends<New.${entry.name}, Old.${entry.name}>>;`,
        );
      } else {
        // With the widened properties supplied, the type must match the
        // baseline in both directions.
        const keys = optional.map((key) => JSON.stringify(key)).join(' | ');
        const supplied = `Supplied<New.${entry.name}, ${keys}>`;
        lines.push(
          `export type T_${entry.name}_fits_baseline_when_supplied = Check<Extends<${supplied}, Old.${entry.name}>>;`,
          `export type T_${entry.name}_supplied_accepts_baseline = Check<Extends<Old.${entry.name}, ${supplied}>>;`,
        );
        // Each listed property was required and can now be left out or set
        // to undefined. A stale entry fails here.
        for (const key of optional) {
          const before = `Pick<Old.${entry.name}, ${JSON.stringify(key)}>`;
          const after = `Pick<New.${entry.name}, ${JSON.stringify(key)}>`;
          lines.push(
            `export type T_${entry.name}_${key}_was_required = Check<Not<Extends<{}, ${before}>>>;`,
            `export type T_${entry.name}_${key}_is_optional = Check<Extends<{}, ${after}>>;`,
            `export type T_${entry.name}_${key}_accepts_undefined = Check<Extends<{ readonly ${key}: undefined }, ${after}>>;`,
          );
          widenings += 1;
        }
      }
      types += 1;
    }
    if (entry.value) {
      lines.push(
        `export type V_${entry.name}_replaces_baseline = Check<Extends<typeof New.${entry.name}, typeof Old.${entry.name}>>;`,
      );
      values += 1;
    }
  }
  // Method arguments that the baseline accepted must still be accepted.
  // NonNullable covers an optional method.
  for (const entry of exportsList) {
    for (const method of entry.methods) {
      lines.push(
        `export type M_${entry.name}_${method.label}_accepts_baseline_arguments = Check<Extends<Parameters<NonNullable<Old.${entry.name}${method.key}>>, Parameters<NonNullable<New.${entry.name}${method.key}>>>>;`,
      );
      methods += 1;
    }
  }
  assert.ok(methods > 0, 'No method parameter checks were generated.');
  const comparison = join(consumer, 'comparison.ts');
  writeFileSync(comparison, `${lines.join('\n')}\n`);

  for (const exactOptionalPropertyTypes of [false, true]) {
    const program = ts.createProgram([comparison], {
      ...compilerOptions,
      exactOptionalPropertyTypes,
    });
    const diagnostics = ts.getPreEmitDiagnostics(program);
    if (diagnostics.length > 0) {
      // Each failing check is named after its export and direction.
      const failures = diagnostics.slice(0, 50).map((diagnostic) => {
        const message = ts.flattenDiagnosticMessageText(
          diagnostic.messageText,
          ' ',
        );
        if (diagnostic.file === undefined || diagnostic.start === undefined) {
          return message;
        }
        const { line } = diagnostic.file.getLineAndCharacterOfPosition(
          diagnostic.start,
        );
        const source = diagnostic.file.text.split('\n')[line] ?? '';
        const check = /export type (\w+)/u.exec(source)?.[1] ?? source.trim();
        return `${check}: ${message}`;
      });
      throw new Error(
        `${diagnostics.length} declaration incompatibilities with ${metadata.name}@${version} (exactOptionalPropertyTypes: ${exactOptionalPropertyTypes}):\n${failures.join('\n')}`,
      );
    }
  }
  console.log(
    `Verified ${metadata.name}@${metadata.version} against the published ${version} declarations: ${exportsList.length} exports (${types} types, ${values} values), ${methods} method parameter lists and ${widenings} input properties made optional, with and without exactOptionalPropertyTypes.`,
  );
} finally {
  if (dirname(consumer) === resolve(tmpdir())) {
    rmSync(consumer, { recursive: true, force: true });
  }
}
