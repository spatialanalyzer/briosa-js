import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';

import { GetObjectReportingFrameResult } from '../src/generated/protocol/briosa/analysis_operations.js';
import {
  MakeCollectionObjectNameRuntimeSelectRequest,
  MakeCollectionObjectNameRuntimeSelectResult,
} from '../src/generated/protocol/briosa/construction_operations.js';
import { GetIthEventFromEventRefListResult } from '../src/generated/protocol/briosa/event_operations.js';
import { GetCurrentTrappingStatusResult } from '../src/generated/protocol/briosa/instrument_operations.js';
import { OutputRetrievalState } from '../src/generated/protocol/briosa/operation_outcomes.js';
import type { ObjectType as WireObjectType } from '../src/generated/protocol/briosa/spatial_analyzer_values.js';
import { GetPipeRelationshipPropertiesResult } from '../src/generated/protocol/briosa/relationship_operations.js';
import { GetCollectionObjectNameVariableResult } from '../src/generated/protocol/briosa/variables.js';
import {
  BriosaProtocolError,
  ItemType,
  ObjectType,
  getCollectionObjectNameVariable,
  getIthEventFromEventRefList,
  getObjectReportingFrame,
  getPipeRelationshipProperties,
  type MpCompletion,
} from '../src/index.js';
import { partialSuccess, succeeded } from './support/fakes.js';
import { Loopback } from './support/loopback.js';

const loopback = new Loopback(() => assert.fail('unexpected call'));
before(() =>
  loopback.start([
    'Variables/GetCollectionObjectNameVariable',
    'AnalysisOperations/GetObjectReportingFrame',
    'RelationshipOperations/GetPipeRelationshipProperties',
    'EventOperations/GetIthEventFromEventRefList',
    'InstrumentOperations/GetCurrentTrappingStatus',
    'ConstructionOperations/MakeCollectionObjectNameRuntimeSelect',
  ]),
);
after(() => loopback.stop());
beforeEach(() => loopback.reset());

const retrieved = OutputRetrievalState.OUTPUT_RETRIEVAL_STATE_RETRIEVED;
function rows(...names: string[]) {
  return names.map((fieldName) => ({ fieldName, state: retrieved }));
}

for (const change of [
  'valid',
  'absent',
  'collection',
  'name',
  'zero',
  'unknown',
  'wrong-row',
  'failed-row',
  'dirty-row',
  'missing-row',
  'duplicate-row',
  'extra-row',
]) {
  void test(`a variable result requires its own typed name and retrieval row (${change})`, async () => {
    await loopback.withClient(async (client) => {
      for (const execution of [succeeded(), partialSuccess()]) {
        loopback.calls.length = 0;
        const result = GetCollectionObjectNameVariableResult.fromPartial({
          value: {
            collectionName: 'A',
            objectName: '\ufeffStored',
            objectType: 1,
          },
          execution: { ...execution, outputRetrievals: rows('value') },
        });
        const evidence = result.execution?.outputRetrievals;
        assert.ok(evidence && result.value);
        switch (change) {
          case 'absent':
            delete result.value;
            break;
          case 'collection':
            result.value.collectionName = ' ';
            break;
          case 'name':
            result.value.objectName = '';
            break;
          case 'zero':
            result.value.objectType = 0;
            break;
          case 'unknown':
            result.value.objectType = 9999 as WireObjectType;
            break;
          case 'wrong-row':
            evidence[0]!.fieldName = 'other';
            break;
          case 'failed-row':
            evidence[0]!.state =
              OutputRetrievalState.OUTPUT_RETRIEVAL_STATE_FAILED;
            break;
          case 'dirty-row':
            evidence[0]!.diagnosticCode = '';
            break;
          case 'missing-row':
            evidence.length = 0;
            break;
          case 'extra-row':
            evidence.push(...rows('value.object_type'));
            break;
          case 'duplicate-row':
            evidence.push({ ...evidence[0]! });
            break;
          default:
            assert.equal(change, 'valid');
        }
        loopback.respond = (_, answer) =>
          answer(
            null,
            Buffer.from(
              GetCollectionObjectNameVariableResult.encode(result).finish(),
            ),
          );
        const observed: MpCompletion[] = [];
        const pending = getCollectionObjectNameVariable(
          client,
          { name: 'V' },
          { onMpCompletion: (value) => observed.push(value) },
        );
        if (change === 'valid') {
          assert.deepEqual(await pending, {
            collectionName: 'A',
            objectName: '\ufeffStored',
            objectType: ObjectType.any,
          });
        } else {
          await assert.rejects(pending, BriosaProtocolError);
        }
        assert.deepEqual(
          observed.map((value) => value.mpResultCode),
          [execution.mpResultCode],
        );
        assert.equal(loopback.calls.length, 1);
      }
    });
  });
}

void test('trapping merges split status, item and instrument messages', async () => {
  const first = GetCurrentTrappingStatusResult.encode({
    status: {
      active: true,
      focusedItem: { collectionName: 'B' },
      instrument: { collectionName: 'D' },
    },
  }).finish();
  const second = GetCurrentTrappingStatusResult.encode({
    status: {
      focusedItem: { itemName: '\ufeffChosen', itemType: 18 },
      instrument: { instrumentId: 0 },
    },
    execution: {
      ...succeeded(),
      outputRetrievals: rows(
        'status.active',
        'status.focused_item',
        'status.instrument',
      ),
    },
  }).finish();
  loopback.respond = (_, answer) =>
    answer(null, Buffer.concat([first, second]));
  await loopback.withClient(async (client) => {
    const observed: MpCompletion[] = [];
    const status = await client.instrumentOperations.getCurrentTrappingStatus({
      onMpCompletion: (value) => observed.push(value),
    });
    assert.equal(status.active, true);
    assert.deepEqual(status.focusedItem, {
      collectionName: 'B',
      itemName: '\ufeffChosen',
      itemType: ItemType.event,
    });
    assert.deepEqual(status.instrument, {
      collectionName: 'D',
      instrumentId: 0,
    });
    assert.deepEqual(observed, [{ state: 'succeeded', mpResultCode: 2 }]);
    assert.equal(loopback.calls.length, 1);
  });
});

for (const trapping of [false, true]) {
  for (const change of [
    'valid',
    'any',
    'absent',
    'missing-type',
    'blank-name',
    'wrong-row',
    ...(trapping ? ['missing-instrument'] : []),
  ]) {
    void test(`${trapping ? 'trapping' : 'event'} read checks the returned item (${change})`, async () => {
      const item =
        change === 'absent'
          ? undefined
          : {
              collectionName: 'B',
              itemName: change === 'blank-name' ? '\t' : '\ufeffSelected',
              ...(change === 'missing-type'
                ? {}
                : {
                    itemType: change === 'any' ? (1 as const) : (18 as const),
                  }),
            };
      const bytes = trapping
        ? GetCurrentTrappingStatusResult.encode({
            status: {
              active: true,
              ...(item && { focusedItem: item }),
              ...(change !== 'missing-instrument' && {
                instrument: { collectionName: 'B', instrumentId: 0 },
              }),
            },
            execution: {
              ...partialSuccess(),
              outputRetrievals: rows(
                'status.active',
                change === 'wrong-row' ? 'focused_item' : 'status.focused_item',
                'status.instrument',
              ),
            },
          }).finish()
        : GetIthEventFromEventRefListResult.encode({
            ...(item && { resultantItem: item }),
            execution: {
              ...succeeded(),
              outputRetrievals: rows(
                change === 'wrong-row' ? 'other' : 'resultant_item',
              ),
            },
          }).finish();
      loopback.respond = (_, answer) => answer(null, Buffer.from(bytes));
      await loopback.withClient(async (client) => {
        const observed: MpCompletion[] = [];
        const options = {
          onMpCompletion: (value: MpCompletion) => observed.push(value),
        };
        const pending = trapping
          ? client.instrumentOperations
              .getCurrentTrappingStatus(options)
              .then((status) => {
                assert.equal(status.instrument?.instrumentId, 0);
                return status.focusedItem;
              })
          : getIthEventFromEventRefList(
              client,
              { eventList: [{ collectionName: 'A', itemName: 'Choice' }] },
              options,
            );
        if (change === 'valid' || change === 'any') {
          assert.deepEqual(await pending, {
            collectionName: 'B',
            itemName: '\ufeffSelected',
            itemType: change === 'any' ? ItemType.any : ItemType.event,
          });
        } else {
          await assert.rejects(pending, BriosaProtocolError);
        }
        assert.deepEqual(
          observed.map((value) => value.mpResultCode),
          [trapping ? 4 : 2],
        );
        assert.equal(loopback.calls.length, 1);
      });
    });
  }
}

for (const concrete of [true, false]) {
  void test(`an Any filter requires a concrete selection (concrete=${concrete})`, async () => {
    const bytes = MakeCollectionObjectNameRuntimeSelectResult.encode({
      resultantCollectionObjectName: {
        collectionName: 'A',
        objectName: 'Selected',
        objectType: concrete ? 17 : 1,
      },
      execution: {
        ...succeeded(),
        outputRetrievals: rows('resultant_collection_object_name'),
      },
    }).finish();
    loopback.respond = (_, answer) => answer(null, Buffer.from(bytes));
    await loopback.withClient(async (client) => {
      const observed: MpCompletion[] = [];
      const pending =
        client.constructionOperations.makeCollectionObjectNameRuntimeSelect(
          { objectType: ObjectType.any },
          { onMpCompletion: (value) => observed.push(value) },
        );
      if (concrete) {
        assert.deepEqual(await pending, {
          collectionName: 'A',
          objectName: 'Selected',
          objectType: ObjectType.plane,
        });
      } else {
        await assert.rejects(pending, BriosaProtocolError);
      }
      assert.deepEqual(
        observed.map((value) => value.mpResultCode),
        [2],
      );
      assert.equal(loopback.calls.length, 1);
      const request = MakeCollectionObjectNameRuntimeSelectRequest.decode(
        loopback.calls[0]!.request,
      );
      assert.equal(request.objectType, 1);
    });
  });
}

void test('a concrete object cannot be Any', async () => {
  const bytes = GetObjectReportingFrameResult.encode({
    reportingFrame: { collectionName: 'A', objectName: 'B', objectType: 1 },
    execution: { ...succeeded(), outputRetrievals: rows('reporting_frame') },
  }).finish();
  loopback.respond = (_, answer) => answer(null, Buffer.from(bytes));
  await loopback.withClient(async (client) => {
    const observed: MpCompletion[] = [];
    await assert.rejects(
      getObjectReportingFrame(
        client,
        {
          objectName: {
            collectionName: 'A',
            objectName: 'P',
            objectType: ObjectType.plane,
          },
        },
        { onMpCompletion: (value) => observed.push(value) },
      ),
      BriosaProtocolError,
    );
    assert.deepEqual(
      observed.map((value) => value.mpResultCode),
      [2],
    );
    assert.equal(loopback.calls.length, 1);
  });
});

for (const change of ['valid', 'second-name', 'duplicate', 'dirty-scalar']) {
  void test(
    'both pipe identities and every sibling row are checked: ' + change,
    async () => {
      const result = GetPipeRelationshipPropertiesResult.fromPartial({
        pipe1ObjectName: {
          collectionName: 'A',
          objectName: 'Inlet',
          objectType: 9,
        },
        pipe1InnerDiameter: 1,
        pipe1OuterDiameter: 2,
        pipe1CutBegin: 3,
        pipe1CutEnd: 4,
        pipe2ObjectName: {
          collectionName: 'B',
          objectName: '\ufeffOutlet',
          objectType: 9,
        },
        pipe2InnerDiameter: 5,
        pipe2OuterDiameter: 6,
        pipe2CutBegin: 7,
        pipe2CutEnd: 8,
        execution: {
          ...partialSuccess(),
          outputRetrievals: rows(
            'pipe_2_object_name',
            'pipe_2_inner_diameter',
            'pipe_2_outer_diameter',
            'pipe_2_cut_begin',
            'pipe_2_cut_end',
            'pipe_1_object_name',
            'pipe_1_inner_diameter',
            'pipe_1_outer_diameter',
            'pipe_1_cut_begin',
            'pipe_1_cut_end',
          ),
        },
      });
      const evidence = result.execution?.outputRetrievals;
      assert.ok(evidence && result.pipe2ObjectName);
      if (change === 'second-name') result.pipe2ObjectName.objectType = 1;
      if (change === 'duplicate') evidence[0]!.fieldName = 'pipe_1_object_name';
      if (change === 'dirty-scalar')
        evidence[9]!.diagnosticCode = 'sdk-output-getter-rejected';
      const bytes = GetPipeRelationshipPropertiesResult.encode(result).finish();
      loopback.respond = (_, answer) => answer(null, Buffer.from(bytes));
      await loopback.withClient(async (client) => {
        const observed: MpCompletion[] = [];
        const pending = getPipeRelationshipProperties(
          client,
          {
            relationshipName: {
              collectionName: 'Source',
              itemName: 'Pipe relationship',
              itemType: ItemType.relationship,
            },
          },
          { onMpCompletion: (value) => observed.push(value) },
        );
        if (change === 'valid') {
          const pair = await pending;
          assert.deepEqual(pair.pipe1ObjectName, {
            collectionName: 'A',
            objectName: 'Inlet',
            objectType: ObjectType.cylinder,
          });
          assert.deepEqual(pair.pipe2ObjectName, {
            collectionName: 'B',
            objectName: '\ufeffOutlet',
            objectType: ObjectType.cylinder,
          });
          assert.equal(pair.pipe2CutEnd, 8);
        } else {
          await assert.rejects(pending, BriosaProtocolError);
        }
        assert.deepEqual(
          observed.map((value) => value.mpResultCode),
          [4],
        );
        assert.equal(loopback.calls.length, 1);
      });
    },
  );
}
