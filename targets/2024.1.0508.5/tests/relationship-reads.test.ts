import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Metadata, status } from '@grpc/grpc-js';
import {
  BriosaOperationError,
  BriosaProtocolError,
  getRelationshipAssociatedData,
  getRelationshipAssociatedDataWithOutputs,
  type MpCompletion,
} from '../src/index.js';
import {
  ExecutionDisposition,
  OperationError,
  OperationFailureKind,
  OutputRetrievalState,
  RecoveryGuidance,
  ReplayGuidance,
  ReplaySafety,
} from '../src/generated/protocol/briosa/operation_outcomes.js';
import {
  type GetRelationshipAssociatedDataRequest,
  GetRelationshipAssociatedDataResult,
} from '../src/generated/protocol/briosa/relationship_operations.js';
import { ObjectType } from '../src/generated/protocol/briosa/spatial_analyzer_values.js';
import { partialSuccess, startedClient, succeeded } from './support/fakes.js';

const input = {
  relationshipName: {
    collectionName: 'C',
    itemName: 'R',
    itemType: 'relationship',
  },
} as const;
const optedInput = { ...input, allowPartialResults: true } as const;
const point = { collectionName: 'C', groupName: 'G', targetName: 'P' };
const points = [point, { ...point, targetName: 'A' }, point];
const fields = [
  'relationship_type',
  'individual_points',
  'point_groups',
  'point_clouds',
  'objects',
];
const retrieved = OutputRetrievalState.OUTPUT_RETRIEVAL_STATE_RETRIEVED;
const failed = OutputRetrievalState.OUTPUT_RETRIEVAL_STATE_FAILED;
const refused = 'sdk-output-getter-refused';

function reply(incomplete: boolean) {
  const outputRetrievals = fields.map((fieldName, index) =>
    incomplete && index >= 2
      ? { fieldName, state: failed, diagnosticCode: refused }
      : { fieldName, state: retrieved },
  );
  return {
    associatedData: { relationshipType: 'Plane', individualPoints: points },
    execution: { ...succeeded(), outputRetrievals },
  };
}

function wire(result: GetRelationshipAssociatedDataResult) {
  return GetRelationshipAssociatedDataResult.decode(
    GetRelationshipAssociatedDataResult.encode(result).finish(),
  );
}

void test('a strict read rejects an unsolicited incomplete OK', async () => {
  const { client, transport } = await startedClient();
  try {
    transport.respond = () => wire(reply(true));
    await assert.rejects(
      getRelationshipAssociatedData(client, input),
      BriosaProtocolError,
    );
    assert.equal(transport.operations.length, 1);
  } finally {
    await client.stop();
  }
});

void test('only the opted-in call sends true and exposes the three refusals', async () => {
  const { client, transport } = await startedClient();
  try {
    transport.respond = () => wire(reply(true));
    const completions: MpCompletion[] = [];
    const signal = new AbortController().signal;
    const options = {
      signal,
      onMpCompletion: (value: MpCompletion) => completions.push(value),
    };
    const request = () =>
      transport.lastWireRequest<GetRelationshipAssociatedDataRequest>();
    const data = await getRelationshipAssociatedDataWithOutputs(
      client,
      optedInput,
      options,
    );
    assert.equal(transport.lastOperation.signal, signal);
    assert.equal(request().allowPartialResults, true);
    assert.equal(request().relationshipName?.itemName, 'R');
    assert.deepEqual(data, {
      relationshipType: 'Plane',
      individualPoints: points,
      pointGroups: undefined,
      pointClouds: undefined,
      objects: undefined,
      outputRetrievals: fields.map((fieldName, index) => ({
        fieldName,
        state: index < 2 ? 'retrieved' : 'failed',
        diagnosticCode: index < 2 ? null : refused,
      })),
    });
    for (const allowPartialResults of [false, undefined] as const) {
      await assert.rejects(
        getRelationshipAssociatedData(
          client,
          { ...input, allowPartialResults },
          options,
        ),
        BriosaProtocolError,
      );
      assert.equal(request().allowPartialResults, allowPartialResults);
      assert.equal(transport.lastOperation.signal, signal);
    }
    // A valid completion is reported before output validation, even for a bad OK.
    assert.deepEqual(
      completions,
      Array(3).fill({ state: 'succeeded', mpResultCode: 2 }),
    );
    assert.equal(transport.operations.length, 3);
  } finally {
    await client.stop();
  }
});

void test('complete results retain empty and populated lists, including MP code 4', async () => {
  const { client, transport } = await startedClient();
  try {
    const plane = { collectionName: 'C', objectName: 'O' };
    const completions: MpCompletion[] = [];
    const onMpCompletion = (value: MpCompletion) => completions.push(value);
    for (const execution of [succeeded(), partialSuccess()]) {
      const {
        associatedData,
        execution: { outputRetrievals },
      } = reply(false);
      transport.respond = () =>
        wire({
          associatedData: {
            ...associatedData,
            individualPoints: [],
            objects: [{ ...plane, objectType: ObjectType.OBJECT_TYPE_PLANE }],
          },
          execution: { ...execution, outputRetrievals },
        });
      const strict = await getRelationshipAssociatedData(client, input, {
        onMpCompletion,
      });
      assert.equal(
        transport.lastWireRequest<GetRelationshipAssociatedDataRequest>()
          .allowPartialResults,
        undefined,
      );
      assert.deepEqual(strict, {
        relationshipType: 'Plane',
        individualPoints: [],
        pointGroups: [],
        pointClouds: [],
        objects: [{ ...plane, objectType: 'plane' }],
      });
      const opted = await getRelationshipAssociatedDataWithOutputs(
        client,
        optedInput,
        { onMpCompletion },
      );
      assert.deepEqual(opted, {
        ...strict,
        outputRetrievals: fields.map((fieldName) => ({
          fieldName,
          state: 'retrieved',
          diagnosticCode: null,
        })),
      });
    }
    assert.deepEqual(completions, [
      { state: 'succeeded', mpResultCode: 2 },
      { state: 'succeeded', mpResultCode: 2 },
      { state: 'partialSuccess', mpResultCode: 4 },
      { state: 'partialSuccess', mpResultCode: 4 },
    ]);
    assert.equal(transport.operations.length, 4);
  } finally {
    await client.stop();
  }
});

void test('complete reads preserve blank values delivered by the getters', async () => {
  const { client, transport } = await startedClient();
  try {
    const { outputRetrievals } = reply(false).execution;
    for (const execution of [succeeded(), partialSuccess()]) {
      for (const value of ['', ' ']) {
        transport.respond = () =>
          wire({
            associatedData: {
              relationshipType: value,
              individualPoints: [{ ...point, targetName: value }],
            },
            execution: { ...execution, outputRetrievals },
          });
        const strict = await getRelationshipAssociatedData(client, input);
        const opted = await getRelationshipAssociatedDataWithOutputs(
          client,
          optedInput,
        );
        for (const result of [strict, opted]) {
          assert.equal(result.relationshipType, value);
          assert.equal(result.individualPoints[0]?.targetName, value);
        }
      }
    }
  } finally {
    await client.stop();
  }
});

void test('both APIs reject malformed complete evidence and contradictory values', async () => {
  const { client, transport } = await startedClient();
  try {
    const { associatedData, execution } = reply(false);
    const rows = execution.outputRetrievals;
    const malformed: GetRelationshipAssociatedDataResult[] = [
      { associatedData },
      { execution },
      { associatedData, execution: succeeded() },
      { associatedData, execution: succeeded(4) },
      ...[
        rows.slice(1),
        [...rows, rows[0]!],
        [...rows].reverse(),
        [rows[1]!, ...rows.slice(1)],
        [{ ...rows[0], diagnosticCode: '' }, ...rows.slice(1)],
        [{ ...rows[0], diagnosticCode: refused }, ...rows.slice(1)],
        [{ ...rows[0], state: failed }, ...rows.slice(1)],
        [
          { ...rows[0], state: OutputRetrievalState.UNRECOGNIZED },
          ...rows.slice(1),
        ],
      ].map((outputRetrievals) => ({
        associatedData,
        execution: { ...execution, outputRetrievals },
      })),
    ];
    for (const result of malformed) {
      transport.respond = () => wire(result);
      await assert.rejects(
        getRelationshipAssociatedData(client, input),
        BriosaProtocolError,
      );
      await assert.rejects(
        getRelationshipAssociatedDataWithOutputs(client, optedInput),
        BriosaProtocolError,
      );
    }
    assert.equal(transport.operations.length, 2 * malformed.length);
  } finally {
    await client.stop();
  }
});

void test('the opt-in reader rejects invalid UTF-8 in a point name', async () => {
  const { client, transport } = await startedClient();
  try {
    const { execution } = reply(true);
    const bytes = GetRelationshipAssociatedDataResult.encode({
      associatedData: {
        relationshipType: 'Plane',
        individualPoints: [{ ...point, targetName: '!' }],
      },
      execution,
    }).finish();
    const offset = bytes.indexOf(0x21);
    assert.ok(offset > 0);
    assert.equal(bytes.lastIndexOf(0x21), offset);
    bytes[offset] = 0xff;
    transport.respond = ({ responseCodec }) => responseCodec.decode(bytes);
    await assert.rejects(
      getRelationshipAssociatedDataWithOutputs(client, optedInput),
      BriosaProtocolError,
    );
    assert.equal(transport.operations.length, 1);
  } finally {
    await client.stop();
  }
});

void test('split relationship results keep list order, repeats and the last scalar', async () => {
  const { client, transport } = await startedClient();
  try {
    const { execution } = reply(true);
    const first = GetRelationshipAssociatedDataResult.encode({
      associatedData: {
        relationshipType: 'Original',
        individualPoints: points.slice(0, 2),
      },
    }).finish();
    const last = GetRelationshipAssociatedDataResult.encode({
      associatedData: { relationshipType: 'Plane', individualPoints: [point] },
      execution,
    }).finish();
    transport.respond = ({ responseCodec }) =>
      responseCodec.decode(Buffer.concat([first, last]));
    const result = await getRelationshipAssociatedDataWithOutputs(
      client,
      optedInput,
    );
    assert.equal(result.relationshipType, 'Plane');
    assert.deepEqual(result.individualPoints, points);
    assert.equal(result.objects, undefined);
    assert.equal(transport.operations.length, 1);
  } finally {
    await client.stop();
  }
});

void test('a truncated string cannot continue in another occurrence of the message', async () => {
  const { client, transport } = await startedClient();
  try {
    // Concatenating the fragments without first checking their boundaries
    // would turn the truncated string into "ABC".
    const fragments = Uint8Array.of(0x0a, 3, 0x0a, 3, 65, 0x0a, 2, 66, 67);
    const { execution } = reply(true);
    const rest = GetRelationshipAssociatedDataResult.encode({
      associatedData: { individualPoints: points },
      execution,
    }).finish();
    transport.respond = ({ responseCodec }) =>
      responseCodec.decode(Buffer.concat([fragments, rest]));
    await assert.rejects(
      getRelationshipAssociatedDataWithOutputs(client, optedInput),
      BriosaProtocolError,
    );
    assert.equal(transport.operations.length, 1);
  } finally {
    await client.stop();
  }
});

void test('the opt-in reader preserves a leading byte order mark in a name', async () => {
  const { client, transport } = await startedClient();
  try {
    const { execution } = reply(true);
    const data = GetRelationshipAssociatedDataResult.encode({
      associatedData: {
        relationshipType: '\uFEFF',
        individualPoints: [
          { ...point, targetName: '\uFEFF' },
          { ...point, targetName: '\uFFFD' },
        ],
      },
      execution,
    }).finish();
    transport.respond = ({ responseCodec }) => responseCodec.decode(data);
    const result = await getRelationshipAssociatedDataWithOutputs(
      client,
      optedInput,
    );
    assert.equal(result.relationshipType, '\uFEFF');
    assert.equal(result.individualPoints[0]?.targetName, '\uFEFF');
    assert.equal(result.individualPoints[1]?.targetName, '\uFFFD');
    assert.equal(result.objects, undefined);
  } finally {
    await client.stop();
  }
});

void test('only the reviewed code 2 pattern permits unavailable lists', async () => {
  const { client, transport } = await startedClient();
  try {
    const { associatedData, execution } = reply(true);
    const rows = execution.outputRetrievals;
    const object = {
      collectionName: 'C',
      objectName: 'O',
      objectType: ObjectType.OBJECT_TYPE_PLANE,
    };
    const malformed: GetRelationshipAssociatedDataResult[] = [
      {
        associatedData,
        execution: { ...partialSuccess(), outputRetrievals: rows },
      },
      { associatedData, execution: { ...execution, mpResultCode: 4 } },
      {
        associatedData: { ...associatedData, relationshipType: '\u0085' },
        execution,
      },
      {
        associatedData: { ...associatedData, individualPoints: [] },
        execution,
      },
      {
        associatedData: {
          ...associatedData,
          individualPoints: [point, { ...point, targetName: ' ' }],
        },
        execution,
      },
      {
        associatedData: { ...associatedData, individualPoints: [{}] },
        execution,
      },
      ...['pointGroups', 'pointClouds', 'objects'].map((name) => ({
        associatedData: { ...associatedData, [name]: [object] },
        execution,
      })),
      ...rows.map(({ fieldName }, index) => ({
        associatedData,
        execution: {
          ...execution,
          outputRetrievals: rows.map((row, i) =>
            i !== index
              ? row
              : index < 2
                ? { fieldName, state: failed, diagnosticCode: refused }
                : { fieldName, state: retrieved },
          ),
        },
      })),
      ...[
        undefined,
        'sdk-output-retrieval-failed',
        'sdk-output-getter-faulted',
      ].map((diagnosticCode) => ({
        associatedData,
        execution: {
          ...execution,
          outputRetrievals: rows.map((row, i) =>
            i === 3 ? { ...row, diagnosticCode } : row,
          ),
        },
      })),
    ];
    for (const result of malformed) {
      transport.respond = () => wire(result);
      await assert.rejects(
        getRelationshipAssociatedDataWithOutputs(client, optedInput),
        BriosaProtocolError,
      );
    }
    assert.equal(transport.operations.length, malformed.length);
  } finally {
    await client.stop();
  }
});

void test('strict and older servers retain typed getter failure without an observer or fallback', async () => {
  const { client, transport } = await startedClient();
  try {
    const diagnosticCode = 'sdk-output-retrieval-failed';
    const { execution } = reply(true);
    const metadata = new Metadata();
    metadata.set(
      'briosa-operation-error-bin',
      Buffer.from(
        OperationError.encode({
          operationId:
            'relationship_operations.get_relationship_associated_data',
          kind: OperationFailureKind.OPERATION_FAILURE_KIND_OUTPUT_RETRIEVAL_FAILURE,
          diagnosticCode,
          executionDisposition:
            ExecutionDisposition.EXECUTION_DISPOSITION_COMPLETED,
          replayGuidance: ReplayGuidance.REPLAY_GUIDANCE_DO_NOT_REPLAY,
          replaySafety: ReplaySafety.REPLAY_SAFETY_SAFE,
          recoveryGuidance: RecoveryGuidance.RECOVERY_GUIDANCE_NONE,
          mpExecution: {
            ...execution,
            outputRetrievals: execution.outputRetrievals.map((row) =>
              row.state === failed ? { ...row, diagnosticCode } : row,
            ),
          },
        }).finish(),
      ),
    );
    transport.respond = () => {
      throw Object.assign(new Error(), { code: status.DATA_LOSS, metadata });
    };
    const onMpCompletion = () => assert.fail('no success');
    for (const allowPartialResults of [undefined, false, true] as const) {
      const call = allowPartialResults
        ? getRelationshipAssociatedDataWithOutputs(
            client,
            { ...input, allowPartialResults },
            { onMpCompletion },
          )
        : getRelationshipAssociatedData(
            client,
            { ...input, allowPartialResults },
            { onMpCompletion },
          );
      await assert.rejects(call, (error: unknown) => {
        assert.ok(error instanceof BriosaOperationError);
        assert.equal(error.kind, 'outputRetrievalFailure');
        assert.equal(error.executionDisposition, 'completed');
        assert.equal(error.replayGuidance, 'doNotReplay');
        assert.equal(error.diagnosticCode, diagnosticCode);
        assert.equal(
          error.mpExecution?.outputRetrievals[4]?.diagnosticCode,
          diagnosticCode,
        );
        return true;
      });
      assert.equal(
        transport.lastWireRequest<GetRelationshipAssociatedDataRequest>()
          .allowPartialResults,
        allowPartialResults,
      );
    }
    assert.equal(transport.operations.length, 3);
  } finally {
    await client.stop();
  }
});

void test('untyped callers cannot opt in implicitly or widen a strict result', async () => {
  const { client, transport } = await startedClient();
  try {
    for (const value of [false, undefined, 1, 'true', null]) {
      await assert.rejects(
        getRelationshipAssociatedDataWithOutputs(client, {
          ...input,
          allowPartialResults: value as never,
        }),
        TypeError,
      );
    }
    await assert.rejects(
      getRelationshipAssociatedData(client, {
        ...input,
        allowPartialResults: true as never,
      }),
      TypeError,
    );
    assert.equal(transport.operations.length, 0);
  } finally {
    await client.stop();
  }
});
