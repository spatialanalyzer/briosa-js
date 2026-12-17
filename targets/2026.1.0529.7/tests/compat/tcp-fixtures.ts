// A TCP fixture is an item in every signature that names one. Compiled with
// exactOptionalPropertyTypes on and off.
import {
  ItemType,
  ObjectType,
  type AddNominalPointToTcpFixtureInput,
  type BriosaClient,
  type CalculateTcpFixtureUncertaintiesInput,
  type CollectionItemName,
  type CollectionObjectName,
  type ConstructTcpFixtureInput,
  type GetLastSolvedTcpFixtureUncertaintyCovarianceMatrixInput,
} from '../../src/index.js';

declare const client: BriosaClient;
const operations = client.instrumentOperations;
const item: CollectionItemName = {
  collectionName: 'Fixtures',
  itemName: 'Tool',
  itemType: ItemType.tcpFixture,
};
const object: CollectionObjectName = {
  collectionName: 'Fixtures',
  objectName: 'Tool',
  objectType: ObjectType.any,
};

type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
const inputs: [
  Same<ConstructTcpFixtureInput['requestedTcpFixture'], CollectionItemName>,
  Same<AddNominalPointToTcpFixtureInput['tcpFixture'], CollectionItemName>,
  Same<CalculateTcpFixtureUncertaintiesInput['tcpFixture'], CollectionItemName>,
  Same<
    GetLastSolvedTcpFixtureUncertaintyCovarianceMatrixInput['tcpFixture'],
    CollectionItemName
  >,
] = [true, true, true, true];
void inputs;

const constructed: Promise<CollectionItemName> = operations.constructTcpFixture(
  { requestedTcpFixture: item },
);
void constructed.then((tcpFixture) =>
  operations.getLastSolvedTcpFixtureUncertaintyCovarianceMatrix({ tcpFixture }),
);
// @ts-expect-error The result is not an object reference.
const legacyResult: Promise<CollectionObjectName> =
  operations.constructTcpFixture({ requestedTcpFixture: item });
void legacyResult;

// @ts-expect-error A fixture is not an object.
void operations.constructTcpFixture({ requestedTcpFixture: object });
declare const point: Omit<AddNominalPointToTcpFixtureInput, 'tcpFixture'>;
void operations.addNominalPointToTcpFixture({ ...point, tcpFixture: item });
// @ts-expect-error A fixture is not an object.
void operations.addNominalPointToTcpFixture({ ...point, tcpFixture: object });
declare const fit: Omit<CalculateTcpFixtureUncertaintiesInput, 'tcpFixture'>;
void operations.calculateTcpFixtureUncertainties({ ...fit, tcpFixture: item });
void operations.calculateTcpFixtureUncertainties({
  ...fit,
  // @ts-expect-error A fixture is not an object.
  tcpFixture: object,
});
void operations.getLastSolvedTcpFixtureUncertaintyCovarianceMatrix({
  // @ts-expect-error A fixture is not an object.
  tcpFixture: object,
});
const numbered = { ...item, itemType: 40 } as const;
void operations.constructTcpFixture({
  // @ts-expect-error Name the item type. Its number is not a choice.
  requestedTcpFixture: numbered,
});
