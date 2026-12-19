# Migrating TCP fixture references

A TCP fixture is an item in SpatialAnalyzer. Client 0.7.0 and earlier typed it
as a `CollectionObjectName`, but no `ObjectType` names a TCP fixture. Client
0.8.0 uses `CollectionItemName` and `ItemType.tcpFixture` on both targets.
Check these calls even in plain JavaScript. The same release changes 91
other inputs. See [Migrating item references](item-reference-migration.md).

## Before you upgrade

Client 0.8.0 targets
[Server 0.14.0](https://github.com/spatialanalyzer/briosa/releases/tag/v0.14.0)
for the same SpatialAnalyzer release. For source tests, use `0.14.0-dev.4`. The
client requires compatibility major 4, revision 1 or later. It checks this when
it selects an installation and again when it reads the running server. It
rejects Server `0.14.0-dev.2`, which has revision 0, and Server 0.13.1 and
earlier.

## What changes

The methods keep their names, argument names and other inputs.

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

// Client 0.8.0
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

The fixture may already exist after each outcome below. Inspect the job before
you act, and do not repeat the construction to get its result. The client never
repeats it for you. Other failures keep their own disposition and replay
guidance.

### A malformed reply after completion

The server reports a valid MP completion, and the client calls `onMpCompletion`
once. The client then raises a `BriosaProtocolError` if the reply carries an
object, both forms, nothing, or an item without a collection, name or known
type. The same error applies unless exactly one retrieval marks
`resulting_tcp_fixture_item` retrieved without a diagnostic code.

### A server failure after completion

The client raises a `BriosaOperationError` whose `executionDisposition` is
`'completed'` and whose `replayGuidance` is `'doNotReplay'`. It does not call
`onMpCompletion`. The following examples both produce this outcome.

- Client 0.8.0 asks for an item, and SpatialAnalyzer returns the fixture
  without its type.
- Client 0.7.0 asks for an object from a server that reports revision 1, and
  SpatialAnalyzer returns the item type TCP Fixture, which has no object type.
  This includes a return to Client 0.7.0 after a trial of Client 0.8.0 with
  the same server.

A change of client version does not make it safe to repeat that construction.

## Validation

Portable tests cover both targets with a fake server. No licensed run has checked
the corrected fixture calls on either SpatialAnalyzer release.
