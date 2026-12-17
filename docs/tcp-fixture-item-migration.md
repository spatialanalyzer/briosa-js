# Migrating TCP fixture references

A TCP fixture is an item in SpatialAnalyzer. Client 0.7.0 and earlier typed it
as a `CollectionObjectName`, but no `ObjectType` names a TCP fixture. The client
release after 0.7.0 uses `CollectionItemName` and `ItemType.tcpFixture` on both
targets. TypeScript reports each call that needs a change. The same release
changes 91 other inputs. See [Migrating item references](item-reference-migration.md).

## Before you upgrade

The new client needs Server 0.14.0 or `0.14.0-dev.4`. It requires compatibility
major 4, revision 1 or later. It checks this when it selects an installation and
again when it reads the running server. It rejects Server `0.14.0-dev.2`, which
has revision 0, and Server 0.13.1 and earlier.

## What changes

Method and property names stay the same, as do all other inputs.

| `client.instrumentOperations` method                 | Property                       | Result               |
| ---------------------------------------------------- | ------------------------------ | -------------------- |
| `constructTcpFixture`                                | `requestedTcpFixture`, an item | `CollectionItemName` |
| `addNominalPointToTcpFixture`                        | `tcpFixture`, an item          | Unchanged            |
| `calculateTcpFixtureUncertainties`                   | `tcpFixture`, an item          | Unchanged            |
| `getLastSolvedTcpFixtureUncertaintyCovarianceMatrix` | `tcpFixture`, an item          | Unchanged            |

Replace `objectName` with `itemName` and `objectType` with `itemType`.

```ts
// Client 0.7.0 and earlier
requestedTcpFixture: {
  collectionName: 'Fixtures',
  objectName: 'Tool',
  objectType: ObjectType.any,
}

// After the upgrade
requestedTcpFixture: {
  collectionName: 'Fixtures',
  itemName: 'Tool',
  itemType: ItemType.tcpFixture,
}
```

Pass the returned reference to the later calls. Its name can differ from the
name you requested.

```ts
const tcpFixture = await client.instrumentOperations.constructTcpFixture({
  requestedTcpFixture,
});
await client.instrumentOperations.addNominalPointToTcpFixture({
  tcpFixture,
  nominalPointName: 'P1',
  nominalPointLocation: { x: 0, y: 0, z: 100 },
});
```

Set `itemType`. If you leave it out, the server uses `Any`. Use the names in
`ItemType` and never a number. The same number can mean different types: 17 is a
Plane among objects and an Ellipse among items.

## Plain JavaScript

A reference that has `objectName` or `objectType` raises a local `TypeError`
before any call, even when it also has `itemName`. A numeric `itemType` raises
one too.

## If construction succeeds but the call fails

The server returns the new fixture as a complete item. The client raises a
`BriosaProtocolError` if a completed construction instead returns an object, both
forms, nothing, or an item without a collection, name or known type. The same
error applies unless exactly one retrieval marks `resulting_tcp_fixture_item`
retrieved without a diagnostic code.

The fixture may already exist. `onMpCompletion` reports completion. Inspect
the job before you act, and do not repeat the call to get its result. The client
never repeats it for you.

The same applies to Client 0.7.0 with Server 0.14.0. That client can only ask for
an object, so a construction that returns a TCP fixture ends in a
`BriosaOperationError` with the `completed` disposition. Upgrading the client does
not make it safe to repeat that construction.

## Validation

Portable tests cover both targets with a fake server. No licensed run has checked
the corrected fixture calls on either SpatialAnalyzer release.
