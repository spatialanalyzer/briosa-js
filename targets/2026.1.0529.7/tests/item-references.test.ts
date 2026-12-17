// The inputs that take items, through the client and its real gRPC transport.
// The TCP fixture inputs have their own tests.

import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';

import { Metadata, status } from '@grpc/grpc-js';

import { DeleteEventResult } from '../src/generated/protocol/briosa/event_operations.js';
import {
  ExecutionDisposition,
  OperationError,
  OperationFailureKind,
  RecoveryGuidance,
  ReplayGuidance,
  ReplaySafety,
} from '../src/generated/protocol/briosa/operation_outcomes.js';
import {
  BriosaOperationError,
  BriosaProtocolError,
  ItemType,
  ObjectType,
  addCustomTableToSaReport,
  appendItemsToSaReport,
  combineSaReports,
  makeNewSaReport,
  makePipeFittingRelationship,
  type BriosaClient,
  type CollectionItemName,
  type CollectionObjectName,
} from '../src/index.js';
import { succeeded } from './support/fakes.js';
import {
  itemOperations,
  type ItemInput,
  type ItemOperation,
  type References,
} from './support/itemInputs.js';
import { Loopback, topLevelFields } from './support/loopback.js';

// Every result message carries its execution details in field 1000, so this
// reply is a success without outputs for any operation.
const success = Buffer.from(
  DeleteEventResult.encode({ execution: succeeded() }).finish(),
);
const loopback = new Loopback((_call, answer) => answer(null, success));
const { calls } = loopback;
const withClient = loopback.withClient.bind(loopback);
before(() =>
  loopback.start([
    ...itemOperations.map(({ service, rpc }) => `${service}/${rpc}`),
    'ReportingOperations/AddCustomTableToSaReport',
    'RobotCalibrationApplianceNodeOperations/GetCalibrationApplianceNodeData',
    'RobotCalibrationApplianceNodeOperations/SetCalibrationApplianceNodeData',
  ]),
);
after(() => loopback.stop());
beforeEach(() => loopback.reset());

type Type = CollectionItemName['itemType'];

const named = (name: string, itemType: Type): CollectionItemName => ({
  collectionName: 'C',
  itemName: name,
  ...(itemType === undefined ? {} : { itemType }),
});
// CollectionItemName: collection_name = 1, item_name = 2, item_type = 3. The
// object message has the same layout, so only the request field and the type
// number tell the two apart.
const bytes = (name: string, number: number | undefined): number[] => [
  0x0a,
  1,
  0x43,
  0x12,
  1,
  name.charCodeAt(0),
  ...(number === undefined ? [] : [0x18, number]),
];

/** Each slot's references have their own names, so a swap shows. */
const names = { first: ['A'], second: ['B'], list: ['X', 'X', 'Y'] } as const;

function references(
  inputs: readonly ItemInput[],
  type: (input: ItemInput) => Type,
): References {
  const typeOf = (slot: keyof References): Type => {
    const input = inputs.find((candidate) => candidate.slot === slot);
    return input === undefined ? ItemType.any : type(input);
  };
  return {
    first: named('A', typeOf('first')),
    second: named('B', typeOf('second')),
    list: names.list.map((name) => named(name, typeOf('list'))),
  };
}

/** Runs a call whose success reply may lack the outputs it maps. */
async function invoke(
  operation: ItemOperation,
  client: BriosaClient,
  values: References,
): Promise<void> {
  try {
    await operation.invoke(client, values);
  } catch (error) {
    assert.ok(operation.returns, String(error));
    assert.ok(error instanceof BriosaProtocolError, String(error));
    assert.match(error.diagnosticCode, /^required-output-missing/);
  }
}

function lastRequest(): Map<number, Buffer[]> {
  const call = calls.at(-1);
  assert.ok(call !== undefined, 'a call was made');
  return topLevelFields(call.request);
}
const sent = (
  fields: Map<number, Buffer[]>,
  number: number,
): number[][] | undefined => fields.get(number)?.map((value) => [...value]);

void test('the table covers 91 inputs of 86 operations', () => {
  assert.equal(new Set(itemOperations.map(({ rpc }) => rpc)).size, 86);
  assert.equal(itemOperations.flatMap(({ inputs }) => inputs).length, 91);
});

// What each reference is typed as, and the number that must be on the wire.
const typings: readonly (readonly [
  string,
  (input: ItemInput) => readonly [Type, number | undefined],
])[] = [
  ['its own type', (input) => [input.type, input.number]],
  // The server judges a type that does not suit the input. These numbers are
  // a Point Group, a Plane and a Cone among objects.
  ['an event', () => [ItemType.event, 18]],
  ['an ellipse', () => [ItemType.ellipse, 17]],
  ['a circle', () => [ItemType.circle, 8]],
  // Types that both enums name, with another number among objects.
  ['a plane', () => [ItemType.plane, 26]],
  ['a point group', () => [ItemType.pointGroup, 27]],
  ['a frame', () => [ItemType.frame, 20]],
  ['a TCP fixture', () => [ItemType.tcpFixture, 40]],
  ['Any', () => [ItemType.any, 1]],
  // An omitted type stays absent. The server then uses Any.
  ['no type', () => [undefined, undefined]],
];

for (const operation of itemOperations) {
  const { rpc, inputs, others } = operation;

  void test(`${rpc} sends each reference in its item field only`, async () => {
    await withClient(async (client) => {
      for (const [label, typing] of typings) {
        calls.length = 0;
        await invoke(
          operation,
          client,
          references(inputs, (input) => typing(input)[0]),
        );
        assert.deepEqual(
          calls.map((call) => call.rpc),
          [rpc],
        );
        const fields = lastRequest();
        for (const input of inputs) {
          assert.equal(
            fields.has(input.objectField),
            false,
            `${input.property}: the object field is absent`,
          );
          assert.deepEqual(
            sent(fields, input.itemField),
            names[input.slot].map((name) => bytes(name, typing(input)[1])),
            `${input.property} as ${label}`,
          );
        }
        for (const [number, expected] of Object.entries(others))
          assert.deepEqual(
            sent(fields, Number(number)),
            [[...expected]],
            `field ${number}`,
          );
      }
    });
  });

  for (const input of inputs) {
    void test(`${rpc} refuses a ${input.property} that is not an item, before any call`, async () => {
      const list = input.slot === 'list';
      const item = named('A', input.type);
      const object = { collectionName: 'C', objectName: 'A' };
      const path = `${input.property}${list ? '\\[1\\]' : ''}`;
      const shape = new RegExp(`^${path} must be a CollectionItemName\\.`);
      const refused: readonly (readonly [unknown, RegExp])[] = [
        [{ ...object, objectType: ObjectType.any }, shape],
        [{ ...object, objectType: ObjectType.plane }, shape],
        [object, shape],
        // Without the shape check, these would select any item named A.
        [{ ...named('A', undefined), objectType: ObjectType.plane }, shape],
        [{ ...object, itemName: 'A' }, shape],
        [{ ...object, ...item }, shape],
        [{ collectionName: 'C', itemType: input.type }, /itemName is req/],
        [{ itemName: 'A', itemType: input.type }, /collectionName is req/],
        [{ ...item, itemType: input.number }, /must be a string value/],
        [{ ...item, itemType: String(input.number) }, /Unknown MP choice/],
        [{ ...item, itemType: 'No Such Type' }, /Unknown MP choice/],
        [{ ...item, itemType: null }, /cannot be null/],
        [null, /is required|cannot be null/],
        ['C::A', /must be an object/],
        [[item], /must be an object/],
      ];
      await withClient(async (client) => {
        const valid = references(inputs, ({ type }) => type);
        for (const [value, message] of refused)
          await assert.rejects(
            // A list is refused for one wrong member among items.
            operation.invoke(client, {
              ...valid,
              [input.slot]: list ? [item, value, item] : value,
            }),
            (error: unknown) => {
              assert.ok(
                error instanceof TypeError || error instanceof RangeError,
              );
              assert.match(error.message, message);
              return true;
            },
            JSON.stringify(value),
          );
        if (input.property !== 'saReportTemplate')
          await assert.rejects(
            operation.invoke(client, {
              ...valid,
              [input.slot]: undefined,
            }),
            { name: 'TypeError', message: `${input.property} is required.` },
          );
      });
      assert.deepEqual(calls, []);
    });
  }

  void test(`${rpc} keeps the typed outcome and never repeats a call`, async () => {
    const detail: OperationError = {
      operationId: 'scripted',
      diagnosticCode: 'worker-watchdog-timeout',
      kind: OperationFailureKind.OPERATION_FAILURE_KIND_WORKER_WATCHDOG_TIMEOUT,
      executionDisposition:
        ExecutionDisposition.EXECUTION_DISPOSITION_STARTED_OUTCOME_UNKNOWN,
      recoveryGuidance: RecoveryGuidance.RECOVERY_GUIDANCE_WORKER_REPLACEMENT,
      replayGuidance: ReplayGuidance.REPLAY_GUIDANCE_DO_NOT_REPLAY,
      replaySafety: ReplaySafety.REPLAY_SAFETY_UNSAFE,
    };
    loopback.respond = (_call, answer) => {
      const metadata = new Metadata();
      metadata.set(
        'briosa-operation-error-bin',
        Buffer.from(OperationError.encode(detail).finish()),
      );
      answer(
        { code: status.DEADLINE_EXCEEDED, details: 'not parsed', metadata },
        null,
      );
    };
    await withClient(async (client) => {
      await assert.rejects(
        operation.invoke(
          client,
          references(inputs, ({ type }) => type),
        ),
        (error: unknown) => {
          assert.ok(error instanceof BriosaOperationError);
          assert.equal(error.diagnosticCode, detail.diagnosticCode);
          assert.equal(error.executionDisposition, 'startedOutcomeUnknown');
          assert.equal(error.replayGuidance, 'doNotReplay');
          return true;
        },
      );
    });
    assert.equal(calls.length, 1);
  });
}

void test('a report template is sent only when it is given', async () => {
  await withClient(async (client) => {
    const newSaReportName = named('A', ItemType.saReport);
    const saReportTemplate = named('B', ItemType.saReportTemplate);
    for (const input of [
      { newSaReportName },
      { newSaReportName, saReportTemplate: undefined },
    ]) {
      await makeNewSaReport(client, input);
      assert.deepEqual([...lastRequest().keys()], [3]);
      assert.deepEqual(sent(lastRequest(), 3), [bytes('A', 32)]);
    }
    await makeNewSaReport(client, { newSaReportName, saReportTemplate });
    assert.deepEqual([...lastRequest().keys()].sort(), [3, 4]);
    assert.deepEqual(sent(lastRequest(), 3), [bytes('A', 32)]);
    assert.deepEqual(sent(lastRequest(), 4), [bytes('B', 33)]);
    await assert.rejects(
      makeNewSaReport(client, {
        newSaReportName,
        saReportTemplate: null as never,
      }),
      { name: 'TypeError', message: 'saReportTemplate cannot be null.' },
    );
    assert.equal(calls.length, 3);
  });
});

const listCalls: readonly (readonly [
  string,
  number,
  (
    client: BriosaClient,
    list: Iterable<CollectionItemName>,
  ) => Promise<unknown>,
])[] = [
  [
    'itemsToReport',
    6,
    (client, itemsToReport) =>
      appendItemsToSaReport(client, {
        reportName: named('A', ItemType.saReport),
        itemsToReport,
      }),
  ],
  [
    'geometryRelationships',
    16,
    (client, geometryRelationships) =>
      client.instrumentOperations
        .locateInstrumentBestFitNominalGeometry({
          instrument: { collectionName: 'O', instrumentId: 3 },
          geometryRelationships,
        })
        .catch((error: unknown) => {
          // The success reply has no outputs to map.
          if (!(error instanceof BriosaProtocolError)) throw error;
        }),
  ],
];
for (const [property, itemField, call] of listCalls) {
  void test(`${property} snapshots an entry before advancing the iterator`, async () => {
    function* entries(): Generator<CollectionItemName> {
      const current: {
        collectionName: string;
        itemName: string;
        itemType: ItemType;
      } = {
        collectionName: 'C',
        itemName: 'A',
        itemType: ItemType.event,
      };
      yield current;
      current.itemName = 'B';
      current.itemType = ItemType.plane;
      yield current;
    }
    await withClient(async (client) => {
      await call(client, entries());
      const fields = lastRequest();
      assert.deepEqual(sent(fields, itemField), [
        bytes('A', 18),
        bytes('B', 26),
      ]);
      assert.equal(fields.has(2), false);
      assert.equal(calls.length, 1);
    });
  });

  void test(`${property} keeps its order, duplicates and mixed types`, async () => {
    const list = [
      named('X', ItemType.plane),
      named('Y', ItemType.relationship),
      named('X', ItemType.ellipse),
      named('Z', undefined),
      named('X', ItemType.plane),
    ];
    const expected = [
      bytes('X', 26),
      bytes('Y', 30),
      bytes('X', 17),
      bytes('Z', undefined),
      bytes('X', 26),
    ];
    let reads = 0;
    function* once(): Generator<CollectionItemName> {
      reads += 1;
      yield* list;
    }
    await withClient(async (client) => {
      for (const iterable of [list, new Set(list), once()]) {
        await call(client, iterable);
        const fields = lastRequest();
        assert.equal(fields.has(2), false, 'the object list is absent');
        assert.deepEqual(sent(fields, itemField), expected);
      }
      assert.equal(reads, 1);
      // The server refuses an empty list. The client still passes it on.
      await call(client, []);
      assert.equal(lastRequest().has(itemField), false);
      assert.equal(lastRequest().has(2), false);
      assert.equal(calls.length, 4);
    });
  });

  void test(`${property} refuses one object among items, before any call`, async () => {
    const item = named('X', ItemType.relationship);
    const object: CollectionObjectName = {
      collectionName: 'C',
      objectName: 'X',
      objectType: ObjectType.plane,
    };
    await withClient(async (client) => {
      for (const index of [0, 1, 2]) {
        const list: unknown[] = [item, item, item];
        list[index] = object;
        for (const iterable of [list, new Set(list), list.values()]) {
          const at = iterable instanceof Set ? Math.min(index, 1) : index;
          await assert.rejects(
            call(client, iterable as Iterable<CollectionItemName>),
            {
              name: 'TypeError',
              message: `${property}[${at}] must be a CollectionItemName. Use itemName and itemType instead of objectName and objectType.`,
            },
          );
        }
      }
      for (const value of ['C::X', 7, item])
        await assert.rejects(call(client, value as never), {
          name: 'TypeError',
          message: 'MP collection input must be a finite non-string iterable.',
        });
    });
    assert.deepEqual(calls, []);
  });
}

// These inputs stay objects. An item must not reach them.
void test('inputs that stay objects still send and require objects', async () => {
  const item = named('A', ItemType.relationship);
  const object = {
    collectionName: 'C',
    objectName: 'A',
    objectType: ObjectType.plane,
  };
  await withClient(async (client) => {
    const nodes = client.robotCalibrationApplianceNodeOperations;
    const ignoringOutputs = (error: unknown): void => {
      if (!(error instanceof BriosaProtocolError)) throw error;
    };
    await nodes
      .getCalibrationApplianceNodeData({
        calibrationApplianceNode: object,
        realValueCount: 1,
      })
      .catch(ignoringOutputs);
    assert.deepEqual(sent(lastRequest(), 1), [bytes('A', 17)]);
    await addCustomTableToSaReport(client, {
      tableName: object,
      reportName: object,
    });
    assert.deepEqual(sent(lastRequest(), 1), [bytes('A', 17)]);
    assert.deepEqual(sent(lastRequest(), 2), [bytes('A', 17)]);
    assert.equal(calls.length, 2);

    const required = /CollectionObjectName\.objectName is required\./;
    await assert.rejects(
      nodes.getCalibrationApplianceNodeData({
        calibrationApplianceNode: item as never,
        realValueCount: 1,
      }),
      required,
    );
    await assert.rejects(
      makePipeFittingRelationship(client, {
        relationshipName: item,
        pipe1ObjectName: item as never,
        pipe2ObjectName: object,
      }),
      required,
    );
    await assert.rejects(
      nodes.setCalibrationApplianceNodeMeasurementFrame({
        calibrationApplianceNode: item,
        measurementReferenceFrame: item as never,
      }),
      required,
    );
    await assert.rejects(
      nodes.setCalibrationApplianceNodeMeasurementPointGroup({
        calibrationApplianceNode: item,
        pointGroupName: item as never,
      }),
      required,
    );
    assert.equal(calls.length, 2);
    // A list that took items before this change is unaffected.
    await combineSaReports(client, {
      saReportsToCombine: [item],
      outputSaReportName: item,
    });
    assert.deepEqual(sent(lastRequest(), 1), [bytes('A', 30)]);
    assert.deepEqual(sent(lastRequest(), 4), [bytes('A', 30)]);
  });
});
