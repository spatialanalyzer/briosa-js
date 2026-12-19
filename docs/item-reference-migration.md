# Migrating item references

SpatialAnalyzer addresses relationships, reports, report templates, charts,
events, dimensions, scale bars and calibration appliance nodes as items. Client
0.7.0 and earlier typed 91 inputs that name them as `CollectionObjectName`. Most
of these things have no `ObjectType`, so such a call had to use `ObjectType.any`.

Client 0.8.0 types these inputs as `CollectionItemName` on both targets.
Check these inputs even in plain JavaScript. The same release changes four
TCP fixture methods, one of which also returns an item. See
[Migrating TCP fixture references](tcp-fixture-item-migration.md). Together the
two guides cover 95 inputs in 90 functions and methods.

## Before you upgrade

Client 0.8.0 needs the full 0.14.0 item changes. It requires compatibility
major 4, revision 1 or later, when it selects an installation and again when it
reads the running server. It rejects Server `0.14.0-dev.2`, Server 0.13.1 and
earlier. Client 0.8.0 targets
[Server 0.14.0](https://github.com/spatialanalyzer/briosa/releases/tag/v0.14.0)
for the same SpatialAnalyzer release. That stable server reports revision 1 and
accepts every item input below.

The intermediate `0.14.0-dev.3` checkpoint also reports revision 1. The
compatibility check accepts it, but its protocol lacks the 91 inputs below.
For source tests, use `0.14.0-dev.4` or a server built from the final revision 1
sources.

To try Client 0.8.0 before you upgrade, install it by its exact version and
pin Server `0.14.0`. For a source test, select `0.14.0-dev.4` by its full
version with `allowPrerelease: true`. After the trial, reinstall the client
version and the server you used before.

Published Client 0.7.0 keeps its object signatures and its revision 0 minimum.
If you return to it with a server that reports revision 1, read
[If construction succeeds but the call fails](tcp-fixture-item-migration.md#if-construction-succeeds-but-the-call-fails)
before you construct a TCP fixture.

## What to change

Inside each migrated reference, replace `objectName` with `itemName` and
`objectType` with `itemType`. These 86 operations keep their method and
argument names, required and optional arguments, defaults and results.

```ts
// Client 0.7.0 and earlier
await deleteEvent(client, {
  eventName: {
    collectionName: 'Inspection',
    objectName: 'Best Fit',
    objectType: ObjectType.any,
  },
});

// Client 0.8.0
await deleteEvent(client, {
  eventName: {
    collectionName: 'Inspection',
    itemName: 'Best Fit',
    itemType: ItemType.event,
  },
});
```

An item that the client returns goes straight into the next call:

```ts
const eventName = await getIthEventFromEventRefList(client, { eventList });
await deleteEvent(client, { eventName });
```

Set `itemType`. If you leave it out, the server uses `Any`, which can select
another item with the same name. Use the names in `ItemType` and never a number.
The same number can mean different types: 18 is a Point Group among objects and
an Event among items.

## Inputs that change

### Relationships

`relationshipName` is an item, normally `ItemType.relationship`, in these
functions:

- `geomRelationshipReuseIgnoredInputPoints`
- `getGeomRelationshipAutoVectors`, `getGeomRelationshipCardinalPoints`,
  `getGeomRelationshipCriteria`, `getGeomRelationshipMeasuredAvgPoint`,
  `getGeomRelationshipMeasuredGeometry`, `getGeomRelationshipNominalAvgPoint`,
  `getGeomRelationshipNominalGeometry`, `getGeomRelationshipPointList`,
  `getGeomRelationshipProjectionPlane`
- `getPipeRelationshipCutStatus`, `getPipeRelationshipProperties`,
  `getPipeRelationshipWeights`
- `getRelationshipProjectionOptions`, `getRelationshipReportingFrame`,
  `getRelationshipSubSamplingOptions`, `getRelationshipToleranceScalarType`,
  `getRelationshipToleranceVectorType`, `getRelationshipType`,
  `getRelationshipWeighting`
- `makePipeFittingRelationship`, `makePipeRelationshipCut`,
  `pipeRelationshipForceCutToFrame`, `setPipeRelationshipSegmentProperties`
- `setGeomRelationshipAutoVectorsNominalAvn`,
  `setGeomRelationshipCardinalPoints`, `setGeomRelationshipCriteria`,
  `setGeomRelationshipMeasuredGeometry`, `setGeomRelationshipNominalGeometry`,
  `setGeomRelationshipProjectionPlane`
- `setObjectToObjectDirectionRelationshipFitConstraints`
- `setRelationshipAutoVectorsFitAvf`, `setRelationshipDesiredMeasCount`,
  `setRelationshipFitConstraintsScalarType`,
  `setRelationshipOrientationFitConstraintsVectorType`,
  `setRelationshipPositionFitConstraintsVectorType`,
  `setRelationshipProjectionOptions`, `setRelationshipReportOptions`,
  `setRelationshipReportingFrame`, `setRelationshipSubSamplingOptions`,
  `setRelationshipToleranceScalarType`, `setRelationshipToleranceVectorType`,
  `setRelationshipVoxelCloudDisplay`, `setRelationshipWeighting`
- `showHideRelationshipWatch`, whose `relationshipWatchWindowProperties` is an
  item too. No `ItemType` names that window, so use `ItemType.any`.

In `client.instrumentOperations.locateInstrumentBestFitNominalGeometry`,
`geometryRelationships` is a list of items.

The pipes, frames, planes and other geometry in these calls stay
`CollectionObjectName`.

### Reports, charts, events, dimensions and scale bars

| Function                                                         | Item inputs                                                 |
| ---------------------------------------------------------------- | ----------------------------------------------------------- |
| `addItemToSaReportAtLocation`                                    | `reportName`, `itemName`                                    |
| `appendItemsToSaReport`                                          | `reportName`, the list `itemsToReport`                      |
| `combineSaReports`                                               | `outputSaReportName`                                        |
| `deleteSaReport`, `outputSaReportToExcel`, `outputSaReportToPdf` | `reportName`                                                |
| `deleteSaReportTemplate`                                         | `reportTemplateName`                                        |
| `generateUpdateTemplatedReport`                                  | `reportTemplate`                                            |
| `makeNewSaReport`                                                | `newSaReportName`, `saReportTemplate`, which stays optional |
| `quickReport`                                                    | `itemName`                                                  |
| `deleteChart`                                                    | `chartName`                                                 |
| `deleteEvent`                                                    | `eventName`                                                 |
| `renameEvent`                                                    | `originalEventName`, `newEventName`                         |
| `deleteDimension`, `getDimensionValue`                           | `dimensionName`                                             |
| `deleteScaleBar`, `getScaleBarStats`                             | `scaleBarName`                                              |

Geometry that you add to a report is an item in these calls as well. For example,
name a plane with `ItemType.plane`.

### Calibration appliance nodes

These are methods of `client.robotCalibrationApplianceNodeOperations`.
`addCalibrationApplianceNode` takes `calibrationApplianceNodeToAdd` and
`deleteCalibrationApplianceNode` takes `calibrationApplianceNodeToDelete` as an
item. In the methods below, `calibrationApplianceNode` is an item, normally
`ItemType.calibrationApplianceNode`:

- `clearCalibrationApplianceNodeTrapManagerRequests`
- `connectDisconnectCalibrationApplianceNode`
- `enableDisableCalibrationApplianceNodeInstrumentAutoPoint`
- `enableDisableCalibrationApplianceNodeTrapManager`
- `getCalibrationApplianceNodeIntegerValue`
- `getCalibrationApplianceNodeRealValue`
- `getCalibrationApplianceNodeStatus`
- `setCalibrationApplianceNodeCalibrationApplianceIpAddress`
- `setCalibrationApplianceNodeDisplayRobot`
- `setCalibrationApplianceNodeInstrument`
- `setCalibrationApplianceNodeInstrumentDwellTime`
- `setCalibrationApplianceNodeIntegerValue`
- `setCalibrationApplianceNodeMeasurementFrame`
- `setCalibrationApplianceNodeMeasurementOffsetTransform`
- `setCalibrationApplianceNodeMeasurementPointGroup`
- `setCalibrationApplianceNodeMeasurementProfile`
- `setCalibrationApplianceNodeMeasurementTarget`
- `setCalibrationApplianceNodeRealValue`
- `setCalibrationApplianceNodeTrappingNodeId`
- `skipCalibrationApplianceNodeMeasurement`
- `updateCalibrationApplianceNodeDisplayRobotJoints`

The measurement frame and the measurement point group stay
`CollectionObjectName`.

## Inputs that stay objects

`getCalibrationApplianceNodeData` and `setCalibrationApplianceNodeData` still
take the node as a `CollectionObjectName`. The custom table functions and
`defineReportTemplate` also keep their object inputs.

On both targets, `relationshipName` still takes a `CollectionObjectName` in
these calls.

- `constructVectorGroupFromRelationship`
- `geomRelationshipIgnoreInputPoints`
- `getRelationshipFitConstraintsScalarType`
- `getRelationshipOutlierRejectionScalarType`
- `setGeomRelationshipNominalAvgPoint`
- `setPipeRelationshipWeights`
- `setRelationshipOutlierRejectionScalarType`

SA 2026.1.0529.7 also has `setGeomRelationshipAutoMeasureNominalFeature`
and `setRelationshipSigmoidalGapFitConstraints`. Both use the object type.

Check each function’s signature. The getters `getGeomRelationshipNominalAvgPoint`
and `getPipeRelationshipWeights` now take a `CollectionItemName` for
`relationshipName`. Their setters still take a `CollectionObjectName`.

## Plain JavaScript

A reference that has `objectName` or `objectType` raises a local `TypeError`
before any call, even when it also has `itemName`. In a list, the message gives
the position, such as `itemsToReport[1]`. One object in a list refuses the whole
call. A numeric `itemType` raises a `TypeError` too.

## Validation

Portable tests send each of the 91 inputs to a local test server on both targets
and check the bytes that arrive. No licensed run has checked these calls on
either SpatialAnalyzer release.
