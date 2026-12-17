import { BriosaProtocolError, mapMpExecution } from './errors.js';
import type { ConstructTcpFixtureResult } from './generated/protocol/briosa/instrument_operations.js';
import {
  getOperationValueSchema,
  mapOperationResponse,
  nonblank,
} from './operationProtocol.js';
import type { CollectionItemName } from './operationValues.js';

/**
 * Reads the fixture a completed construction returned. The server answers an
 * item request with a complete item reference only. The step has already run,
 * so a reply that breaks this rule is an error and never a reason to repeat it.
 */
export function fromWireTcpFixtureResult(
  response: ConstructTcpFixtureResult,
): CollectionItemName {
  if (response.resultingTcpFixture !== undefined)
    throw new BriosaProtocolError('unexpected-output:resultingTcpFixture');
  const fixture = mapOperationResponse(
    response as Readonly<Record<string, unknown>>,
    [
      [
        'resultingTcpFixtureItem',
        getOperationValueSchema('collectionItemName'),
      ],
    ],
  ) as CollectionItemName;
  if (fixture.itemType === undefined)
    throw new BriosaProtocolError('required-domain-field-missing:itemType');
  if (!nonblank(fixture.collectionName) || !nonblank(fixture.itemName))
    throw new BriosaProtocolError('invalid-domain-value');
  // The common call path has checked the MP state and notified the observer.
  const { outputRetrievals } = mapMpExecution(response.execution!);
  const [row] = outputRetrievals;
  if (
    outputRetrievals.length !== 1 ||
    row?.fieldName !== 'resulting_tcp_fixture_item' ||
    row.state !== 'retrieved' ||
    row.diagnosticCode !== null
  )
    throw new BriosaProtocolError('tcp-fixture-retrieval-invalid');
  return fixture;
}
