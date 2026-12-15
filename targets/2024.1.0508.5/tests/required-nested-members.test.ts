// Required nested request members in Server 0.14.0 (briosa
// client-library-behavioral-contract.md). A vector needs all three
// coordinates, a world transform its transform and an explicit scale, an
// instrument or machine reference its numeric ID, and filter proximity
// settings every distance and flag. A supplied zero, false or unit scale is a
// value and is sent with presence. A missing member is never filled in. The
// collection name of an object, item, point, group, vector group or vector
// reference stays free to be blank.
//
// Every public operation is swept at every place its input carries one of
// these values, and each check reads the request as the wire sees it. The
// omitted members of FilterProximitySettings are covered, member by member,
// in server-required-inputs.test.ts.

import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';

import ts from 'typescript';

import { BriosaProtocolError, type BriosaClient } from '../src/index.js';
import { startedClient } from './support/fakes.js';
import {
  argumentsFor,
  checker,
  discover,
  inputParameters,
  symbolType,
  typeName,
  valueOf,
  type PublicOperation,
} from './support/publicOperations.js';

type Plain = Record<string, unknown>;

/** One step from the argument list down to a value inside an input. */
interface Step {
  readonly key: string | number;
  readonly type: ts.Type;
  readonly owner: string;
  /** The parameter name, where the key is a position in the arguments. */
  readonly name: string;
}

/** One place where a public operation's input carries a value of a family. */
interface Site {
  readonly operation: PublicOperation;
  readonly family: string;
  readonly steps: readonly Step[];
  readonly label: string;
}

/** The references whose collection name the 0.14.0 rule leaves alone. */
const nameMembers: Readonly<Record<string, string>> = {
  PointName: 'targetName',
  CollectionObjectName: 'objectName',
  CollectionItemName: 'itemName',
  CollectionGroupName: 'groupName',
  CollectionVectorGroupName: 'vectorGroupName',
  VectorName: 'name',
};

const families = new Set([
  'Vector',
  'WorldTransform',
  'CollectionInstrumentId',
  'CollectionMachineId',
  'FilterProximitySettings',
  ...Object.keys(nameMembers),
]);

const proximityDistances = [
  'surfaceInclusionProximity',
  'edgeExclusionProximity',
  'planarInclusionProximity',
  'planarExclusionProximity',
  'radialInclusionProximity',
  'geometryExtractionTolerance',
] as const;
const proximityModes = [
  'surfaceProximityMode',
  'planarProximityMode',
  'radialProximityMode',
] as const;
const proximityFlags = ['projectToPlane', 'assertPlaneBoundaries'] as const;

const identity: readonly number[] = [
  1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1,
];

function walk(
  type: ts.Type,
  owner: string,
  key: string | number,
  steps: readonly Step[],
  found: (readonly Step[])[],
  stepName = String(key),
): void {
  assert.ok(steps.length < 12, `Input nesting too deep at ${owner}`);
  const current = checker.getNonNullableType(type);
  const name = typeName(current);
  const path = [...steps, { key, type: current, owner, name: stepName }];
  if (families.has(name)) {
    found.push(path);
    return;
  }
  // A literal union carries none of these values, and the only object union,
  // ReportOutputOptions, holds none either. A tuple is a DoubleVector6.
  if (current.isUnion() || checker.isTupleType(current)) return;
  if (checker.isArrayType(current) || name === 'Iterable') {
    const [item] = checker.getTypeArguments(current as ts.TypeReference);
    assert.ok(item !== undefined, `Untyped collection at ${owner}`);
    walk(item, name, 0, path, found);
    return;
  }
  if (!(current.flags & ts.TypeFlags.Object)) return;
  if (name === 'Buffer' || name === 'Uint8Array') return;
  for (const member of checker.getPropertiesOfType(current))
    walk(symbolType(member), name, member.name, path, found);
}

function sitesOf(operation: PublicOperation): readonly Site[] {
  const found: (readonly Step[])[] = [];
  inputParameters(operation).forEach((parameter, index) => {
    walk(
      symbolType(parameter),
      operation.label,
      (operation.takesClient ? 1 : 0) + index,
      [],
      found,
      parameter.name,
    );
  });
  return found.map((steps) => ({
    operation,
    family: typeName(steps.at(-1)!.type),
    steps,
    label: `${operation.label}: ${steps.map((step) => step.name).join('.')}`,
  }));
}

/** A valid value of the family at a site, as the type checker builds it. */
function validValue(site: Site): Plain {
  const last = site.steps.at(-1)!;
  return valueOf(last.type, 'input', last.owner, String(last.key)) as Plain;
}

/**
 * Valid arguments for the operation, with the given value at the site. An
 * optional container on the way is supplied with its required members.
 */
function argumentsWith(
  site: Site,
  client: BriosaClient,
  value: unknown,
): unknown[] {
  const args = argumentsFor(site.operation, client);
  let container = args as unknown as Record<string | number, unknown>;
  for (const step of site.steps.slice(0, -1)) {
    let next = container[step.key];
    if (next === undefined) {
      next = valueOf(step.type, 'input', step.owner, String(step.key));
      container[step.key] = next;
    }
    container = next as Record<string | number, unknown>;
  }
  container[site.steps.at(-1)!.key] = value;
  return args;
}

function plainObjects(value: unknown, found: Plain[] = []): Plain[] {
  if (Array.isArray(value)) {
    for (const item of value) plainObjects(item, found);
  } else if (
    typeof value === 'object' &&
    value !== null &&
    !ArrayBuffer.isView(value)
  ) {
    found.push(value as Plain);
    for (const item of Object.values(value)) plainObjects(item, found);
  }
  return found;
}

function hasKeys(value: Plain, ...keys: readonly string[]): boolean {
  return keys.every((key) => Object.hasOwn(value, key));
}

function isIdentityTransform(value: Plain): boolean {
  const transform = value.transform as Plain | undefined;
  return (
    hasKeys(value, 'transform', 'scaleFactor') &&
    Array.isArray(transform?.values) &&
    transform.values.length === identity.length &&
    transform.values.every((item, index) => item === identity[index])
  );
}

/**
 * No request carries one of these values with a member missing: the decoder
 * reports an absent member as undefined.
 */
function assertWholeValues(objects: readonly Plain[], label: string): void {
  for (const value of objects) {
    const members = hasKeys(value, 'x', 'y', 'z')
      ? ['x', 'y', 'z']
      : hasKeys(value, 'transform', 'scaleFactor')
        ? ['transform', 'scaleFactor']
        : hasKeys(value, 'collectionName', 'instrumentId')
          ? ['instrumentId']
          : hasKeys(value, 'collectionName', 'machineId')
            ? ['machineId']
            : hasKeys(value, ...proximityDistances)
              ? [...proximityDistances, ...proximityModes, ...proximityFlags]
              : [];
    for (const member of members)
      assert.notEqual(value[member], undefined, `${label}: ${member} is sent`);
  }
}

type Incomplete =
  | { readonly outcome: 'rejected'; readonly error: Error }
  | { readonly outcome: 'sent'; readonly objects: readonly Plain[] };

interface Sweep {
  readonly sites: readonly Site[];
  /** Sends one call and returns every object in the decoded wire request. */
  readonly sent: (site: Site, value: unknown) => Promise<readonly Plain[]>;
  /**
   * Sends a call whose value lacks a member. The client either refuses it
   * before any call or sends the value without that member.
   */
  readonly incomplete: (site: Site, value: unknown) => Promise<Incomplete>;
}

async function sweep(t: TestContext): Promise<Sweep> {
  const { client, transport } = await startedClient();
  // Stop only after every subtest has finished (see
  // server-required-inputs.test.ts).
  t.after(() => client.stop());
  const sites = discover(client).flatMap(sitesOf);
  const invoke = async (
    site: Site,
    value: unknown,
  ): Promise<Error | readonly Plain[]> => {
    const before = transport.operations.length;
    try {
      await site.operation.invoke(argumentsWith(site, client, value));
    } catch (error) {
      if (transport.operations.length === before) {
        assert.ok(error instanceof Error, site.label);
        return error;
      }
      // The scripted response has no outputs to map.
      if (!(error instanceof BriosaProtocolError)) throw error;
    }
    assert.equal(transport.operations.length, before + 1, site.label);
    return plainObjects(transport.lastWireRequest());
  };
  return {
    sites,
    sent: async (site, value) => {
      const result = await invoke(site, value);
      if (result instanceof Error)
        assert.fail(`${site.label} is sent: ${result.message}`);
      assertWholeValues(result, site.label);
      return result;
    },
    incomplete: async (site, value) => {
      const result = await invoke(site, value);
      if (!(result instanceof Error))
        return { outcome: 'sent', objects: result };
      assert.ok(
        result instanceof TypeError,
        `${site.label} fails as an argument error: ${result.message}`,
      );
      return { outcome: 'rejected', error: result };
    },
  };
}

function ofFamily(sites: readonly Site[], family: string): readonly Site[] {
  const selected = sites.filter((site) => site.family === family);
  assert.ok(selected.length > 0, `${family} is a public input`);
  return selected;
}

function count(
  objects: readonly Plain[],
  matches: (value: Plain) => boolean,
): number {
  return objects.filter(matches).length;
}

/**
 * The three ways raw JavaScript leaves a member without a value, each with
 * the argument error the client gives when it refuses the value.
 */
function withoutMember(
  family: string,
  value: Plain,
  member: string,
): readonly (readonly [Plain, string])[] {
  const deleted = { ...value };
  delete deleted[member];
  const required = `${family}.${member} is required.`;
  return [
    [deleted, required],
    [{ ...value, [member]: undefined }, required],
    [{ ...value, [member]: null }, 'An MP input cannot be null.'],
  ];
}

void test('a zero instrument or machine ID is sent with presence', async (t) => {
  const { sites, sent } = await sweep(t);
  for (const [family, member] of [
    ['CollectionInstrumentId', 'instrumentId'],
    ['CollectionMachineId', 'machineId'],
  ] as const) {
    for (const site of ofFamily(sites, family)) {
      const objects = await sent(site, {
        collectionName: 'Zero ID',
        [member]: 0,
      });
      const references = objects.filter(
        (value) => value.collectionName === 'Zero ID',
      );
      assert.equal(references.length, 1, site.label);
      // An absent ID decodes as undefined, never as 0.
      assert.equal(references[0]![member], 0, site.label);
    }
  }
});

void test('zero vector coordinates are sent with presence', async (t) => {
  const { sites, sent } = await sweep(t);
  const isZero = (value: Plain): boolean =>
    hasKeys(value, 'x', 'y', 'z') &&
    value.x === 0 &&
    value.y === 0 &&
    value.z === 0;
  const isMarker = (value: Plain): boolean =>
    value.x === 7.25 && value.y === -3.5 && value.z === 0.125;
  const vectors = ofFamily(sites, 'Vector');
  assert.ok(
    vectors.some((site) => site.label.endsWith('segmentCgInSegment')),
    "a robot segment's center of gravity is a public vector",
  );
  for (const site of vectors) {
    const marked = await sent(site, { x: 7.25, y: -3.5, z: 0.125 });
    assert.equal(count(marked, isMarker), 1, site.label);
    const zeroed = await sent(site, { x: 0, y: 0, z: 0 });
    assert.equal(count(zeroed, isMarker), 0, site.label);
    assert.equal(count(zeroed, isZero), count(marked, isZero) + 1, site.label);
  }
});

void test('zero proximity distances and false flags are sent with presence', async (t) => {
  const { sites, sent } = await sweep(t);
  for (const site of ofFamily(sites, 'FilterProximitySettings')) {
    const objects = await sent(site, {
      ...validValue(site),
      ...Object.fromEntries(proximityDistances.map((name) => [name, 0])),
      ...Object.fromEntries(proximityFlags.map((name) => [name, false])),
    });
    const settings = objects.filter((value) =>
      hasKeys(value, ...proximityDistances),
    );
    assert.equal(settings.length, 1, site.label);
    for (const name of proximityDistances)
      assert.equal(settings[0]![name], 0, `${site.label}.${name}`);
    for (const name of proximityFlags)
      assert.equal(settings[0]![name], false, `${site.label}.${name}`);
    for (const name of proximityModes)
      assert.ok((settings[0]![name] as number) > 0, `${site.label}.${name}`);
  }
});

void test('a unit world transform scale is sent as given', async (t) => {
  const { sites, sent } = await sweep(t);
  for (const site of ofFamily(sites, 'WorldTransform')) {
    const objects = await sent(site, {
      transform: { values: [...identity] },
      scaleFactor: 1,
    });
    const transforms = objects.filter(isIdentityTransform);
    assert.equal(transforms.length, 1, site.label);
    assert.equal(transforms[0]!.scaleFactor, 1, site.label);
  }
});

void test('a missing coordinate, ID or scale fails before any call', async (t) => {
  const { sites, incomplete } = await sweep(t);
  const cases: readonly (readonly [string, Plain, readonly string[]])[] = [
    ['Vector', { x: 7.25, y: -3.5, z: 0.125 }, ['x', 'y', 'z']],
    [
      'WorldTransform',
      { transform: { values: [...identity] }, scaleFactor: 1 },
      ['transform', 'scaleFactor'],
    ],
    [
      'CollectionInstrumentId',
      { collectionName: 'Incomplete', instrumentId: 7919 },
      ['collectionName', 'instrumentId'],
    ],
  ];
  for (const [family, value, members] of cases) {
    for (const site of ofFamily(sites, family)) {
      for (const member of members) {
        for (const [partial, message] of withoutMember(family, value, member)) {
          const result = await incomplete(site, partial);
          assert.equal(
            result.outcome === 'rejected' ? result.error.message : 'sent',
            message,
            `${site.label}.${member}`,
          );
        }
      }
    }
  }
});

void test('a machine reference with a missing member is never filled in', async (t) => {
  // At this commit the client sends such a reference and leaves the refusal
  // to the server. Whether it refuses first or not, it must not turn a
  // missing machine ID into machine 0, or a missing collection name into ''.
  const { sites, incomplete } = await sweep(t);
  const value = { collectionName: 'Incomplete', machineId: 7919 };
  for (const site of ofFamily(sites, 'CollectionMachineId')) {
    for (const member of ['collectionName', 'machineId'] as const) {
      const other = member === 'machineId' ? 'collectionName' : 'machineId';
      for (const [partial] of withoutMember(
        'CollectionMachineId',
        value,
        member,
      )) {
        const result = await incomplete(site, partial);
        if (result.outcome === 'rejected') continue;
        const references = result.objects.filter(
          (reference) => reference[other] === value[other],
        );
        assert.equal(references.length, 1, site.label);
        assert.equal(
          references[0]![member],
          undefined,
          `${site.label}.${member} stays absent`,
        );
      }
    }
  }
});

void test('other references keep a blank collection name', async (t) => {
  const { sites, sent } = await sweep(t);
  for (const [family, nameMember] of Object.entries(nameMembers)) {
    for (const site of ofFamily(sites, family)) {
      const objects = await sent(site, {
        ...validValue(site),
        collectionName: '',
        [nameMember]: 'Blank collection',
      });
      const references = objects.filter(
        (value) => value[nameMember] === 'Blank collection',
      );
      assert.equal(references.length, 1, site.label);
      // Sent as given: a present empty string, not an absent member.
      assert.equal(references[0]!.collectionName, '', site.label);
    }
  }
});
