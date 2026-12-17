// The 86 operations with 91 inputs that Client 0.7.0 typed as objects and that
// take items. Each row is one public call, written by hand, with the request
// field numbers of both encodings. The four TCP fixture operations have their
// own tests.

import type {
  BriosaCallOptions,
  BriosaClient,
  CollectionItemName,
  CollectionObjectName,
} from '../../src/index.js';
import * as briosa from '../../src/index.js';

const { ItemType, ObjectType } = briosa;

/** The references of one call. Each slot feeds a different input. */
export interface References {
  readonly first: CollectionItemName;
  readonly second: CollectionItemName;
  readonly list: Iterable<CollectionItemName>;
}

export interface ItemInput {
  readonly slot: keyof References;
  /** The public input property. */
  readonly property: string;
  /** The request field that Client 0.7.0 sent, never sent now. */
  readonly objectField: number;
  readonly itemField: number;
  /** The type such a reference has, and its ItemType number. */
  readonly type: CollectionItemName['itemType'];
  readonly number: number;
}

export interface ItemOperation {
  readonly service: string;
  readonly rpc: string;
  readonly inputs: readonly ItemInput[];
  readonly invoke: (
    client: BriosaClient,
    references: References,
    options?: BriosaCallOptions,
  ) => Promise<unknown>;
  /** The operation returns outputs, which a bare success reply lacks. */
  readonly returns: boolean;
  /** Other fields the call sends, by number, as the bytes of their values. */
  readonly others: Readonly<Record<number, readonly number[]>>;
}

type Kind = readonly [CollectionItemName['itemType'], number];
const relationshipKind: Kind = [ItemType.relationship, 30];
const reportKind: Kind = [ItemType.saReport, 32];
const templateKind: Kind = [ItemType.saReportTemplate, 33];
const eventKind: Kind = [ItemType.event, 18];
const dimensionKind: Kind = [ItemType.dimension, 16];
const scaleBarKind: Kind = [ItemType.scaleBar, 34];
const chartKind: Kind = [ItemType.chart, 7];
const pictureKind: Kind = [ItemType.picture, 25];
const nodeKind: Kind = [ItemType.calibrationApplianceNode, 5];

function input(
  slot: keyof References,
  property: string,
  objectField: number,
  itemField: number,
  [type, number]: Kind,
): ItemInput {
  return { slot, property, objectField, itemField, type, number };
}

type Invoke = ItemOperation['invoke'];
type Others = ItemOperation['others'];

const operation = (
  service: string,
  rpc: string,
  inputs: readonly ItemInput[],
  invoke: Invoke,
  others: Others = {},
): ItemOperation => ({
  service,
  rpc,
  inputs,
  invoke,
  returns: rpc.startsWith('Get') || rpc.startsWith('Locate'),
  others,
});

// Inputs that stay objects, with their wire bytes. ObjectType numbers:
// cylinder 9, frame 12, plane 17, point group 18.
const object = (
  objectName: string,
  objectType: CollectionObjectName['objectType'],
): CollectionObjectName => ({ collectionName: 'O', objectName, objectType });
const objectBytes = (name: string, number: number): readonly number[] => [
  0x0a,
  1,
  0x4f,
  0x12,
  1,
  name.charCodeAt(0),
  0x18,
  number,
];
const pipe1 = object('1', ObjectType.cylinder);
const pipe2 = object('2', ObjectType.cylinder);
const frame1 = object('1', ObjectType.frame);
const frame2 = object('2', ObjectType.frame);
const plane = object('P', ObjectType.plane);
const group = object('G', ObjectType.pointGroup);
/** A collection name and a numeric ID. */
const idBytes = [0x0a, 1, 0x4f, 0x10, 3];

type RelationshipCall<T> = (
  client: BriosaClient,
  input: T,
  options?: BriosaCallOptions,
) => Promise<unknown>;

/** An operation that takes one relationship, and any other inputs given. */
function relationship<T extends { relationshipName: CollectionItemName }>(
  rpc: string,
  itemField: number,
  call: RelationshipCall<T>,
  rest: Omit<T, 'relationshipName'>,
  others: Others = {},
  service = 'RelationshipOperations',
): ItemOperation {
  return operation(
    service,
    rpc,
    [input('first', 'relationshipName', 1, itemField, relationshipKind)],
    (client, { first }, options) =>
      call(client, { ...rest, relationshipName: first } as T, options),
    others,
  );
}

type NodeOperations = BriosaClient['robotCalibrationApplianceNodeOperations'];
type NodeCall<T> = (
  operations: NodeOperations,
  input: T,
  options?: BriosaCallOptions,
) => Promise<unknown>;

/** An operation that takes one calibration node, and any other inputs given. */
function node<T extends { calibrationApplianceNode: CollectionItemName }>(
  rpc: string,
  itemField: number,
  call: NodeCall<T>,
  rest: Omit<T, 'calibrationApplianceNode'>,
  others: Others = {},
): ItemOperation {
  return operation(
    'RobotCalibrationApplianceNodeOperations',
    rpc,
    [input('first', 'calibrationApplianceNode', 1, itemField, nodeKind)],
    (client, { first }, options) =>
      call(
        client.robotCalibrationApplianceNodeOperations,
        { ...rest, calibrationApplianceNode: first } as T,
        options,
      ),
    others,
  );
}

const report = (itemField: number): ItemInput =>
  input('first', 'reportName', 1, itemField, reportKind);

export const itemOperations: readonly ItemOperation[] = [
  operation(
    'DimensionOperations',
    'DeleteDimension',
    [input('first', 'dimensionName', 1, 2, dimensionKind)],
    (client, { first }, options) =>
      briosa.deleteDimension(client, { dimensionName: first }, options),
  ),
  operation(
    'DimensionOperations',
    'GetDimensionValue',
    [input('first', 'dimensionName', 1, 2, dimensionKind)],
    (client, { first }, options) =>
      briosa.getDimensionValue(client, { dimensionName: first }, options),
  ),
  operation(
    'EventOperations',
    'DeleteEvent',
    [input('first', 'eventName', 1, 2, eventKind)],
    (client, { first }, options) =>
      briosa.deleteEvent(client, { eventName: first }, options),
  ),
  operation(
    'EventOperations',
    'RenameEvent',
    [
      input('first', 'originalEventName', 1, 4, eventKind),
      input('second', 'newEventName', 2, 5, eventKind),
    ],
    (client, { first, second }, options) =>
      briosa.renameEvent(
        client,
        {
          originalEventName: first,
          newEventName: second,
          overwriteIfExists: true,
        },
        options,
      ),
    { 3: [1] },
  ),
  operation(
    'ScaleBarOperations',
    'DeleteScaleBar',
    [input('first', 'scaleBarName', 1, 2, scaleBarKind)],
    (client, { first }, options) =>
      briosa.deleteScaleBar(client, { scaleBarName: first }, options),
  ),
  operation(
    'ScaleBarOperations',
    'GetScaleBarStats',
    [input('first', 'scaleBarName', 1, 2, scaleBarKind)],
    (client, { first }, options) =>
      briosa.getScaleBarStats(client, { scaleBarName: first }, options),
  ),

  operation(
    'ReportingOperations',
    'AddItemToSaReportAtLocation',
    [report(7), input('second', 'itemName', 2, 8, pictureKind)],
    (client, { first, second }, options) =>
      briosa.addItemToSaReportAtLocation(
        client,
        { reportName: first, itemName: second, pageNumber: 6 },
        options,
      ),
    { 3: [6] },
  ),
  operation(
    'ReportingOperations',
    'AppendItemsToSaReport',
    [report(5), input('list', 'itemsToReport', 2, 6, chartKind)],
    (client, { first, list }, options) =>
      briosa.appendItemsToSaReport(
        client,
        { reportName: first, itemsToReport: list, beginOnNewPage: true },
        options,
      ),
    { 4: [1] },
  ),
  operation(
    'ReportingOperations',
    'CombineSaReports',
    [input('first', 'outputSaReportName', 2, 4, reportKind)],
    (client, { first }, options) =>
      briosa.combineSaReports(
        client,
        {
          // This list already took items in Client 0.7.0.
          saReportsToCombine: [
            {
              collectionName: 'O',
              itemName: 'R',
              itemType: ItemType.saReport,
            },
          ],
          outputSaReportName: first,
        },
        options,
      ),
    { 1: objectBytes('R', 32) },
  ),
  operation(
    'ReportingOperations',
    'DeleteChart',
    [input('first', 'chartName', 1, 2, chartKind)],
    (client, { first }, options) =>
      briosa.deleteChart(client, { chartName: first }, options),
  ),
  operation(
    'ReportingOperations',
    'DeleteSaReport',
    [report(2)],
    (client, { first }, options) =>
      briosa.deleteSaReport(client, { reportName: first }, options),
  ),
  operation(
    'ReportingOperations',
    'DeleteSaReportTemplate',
    [input('first', 'reportTemplateName', 1, 2, templateKind)],
    (client, { first }, options) =>
      briosa.deleteSaReportTemplate(
        client,
        { reportTemplateName: first },
        options,
      ),
  ),
  operation(
    'ReportingOperations',
    'GenerateUpdateTemplatedReport',
    [input('first', 'reportTemplate', 1, 2, templateKind)],
    (client, { first }, options) =>
      briosa.generateUpdateTemplatedReport(
        client,
        { reportTemplate: first },
        options,
      ),
  ),
  operation(
    'ReportingOperations',
    'MakeNewSaReport',
    [
      input('first', 'newSaReportName', 1, 3, reportKind),
      input('second', 'saReportTemplate', 2, 4, templateKind),
    ],
    (client, { first, second }, options) =>
      briosa.makeNewSaReport(
        client,
        { newSaReportName: first, saReportTemplate: second },
        options,
      ),
  ),
  operation(
    'ReportingOperations',
    'OutputSaReportToExcel',
    [report(4)],
    (client, { first }, options) =>
      briosa.outputSaReportToExcel(
        client,
        { reportName: first, fileName: { path: 'R', embeddedFile: false } },
        options,
      ),
    { 2: [0x0a, 1, 0x52, 0x10, 0] },
  ),
  operation(
    'ReportingOperations',
    'OutputSaReportToPdf',
    [report(4)],
    (client, { first }, options) =>
      briosa.outputSaReportToPdf(
        client,
        { reportName: first, fileName: { path: 'R', embeddedFile: false } },
        options,
      ),
    { 2: [0x0a, 1, 0x52, 0x10, 0] },
  ),
  operation(
    'ReportingOperations',
    'QuickReport',
    [input('first', 'itemName', 1, 4, pictureKind)],
    (client, { first }, options) =>
      briosa.quickReport(client, { itemName: first, reportName: 'R' }, options),
    { 2: [0x52] },
  ),
  relationship(
    'SetRelationshipReportOptions',
    3,
    briosa.setRelationshipReportOptions,
    {},
    {},
    'ReportingOperations',
  ),
  operation(
    'ViewControl',
    'ShowHideRelationshipWatch',
    [
      input('first', 'relationshipName', 1, 8, relationshipKind),
      // No ItemType names a watch window. Any type shows the mapping.
      input('second', 'relationshipWatchWindowProperties', 3, 9, [
        ItemType.annotation,
        3,
      ]),
    ],
    (client, { first, second }, options) =>
      briosa.showHideRelationshipWatch(
        client,
        {
          relationshipName: first,
          showRelationshipWatch: true,
          relationshipWatchWindowProperties: second,
          windowWidth: 7,
        },
        options,
      ),
    { 2: [1], 6: [7] },
  ),

  operation(
    'InstrumentOperations',
    'LocateInstrumentBestFitNominalGeometry',
    [input('list', 'geometryRelationships', 2, 16, relationshipKind)],
    (client, { list }, options) =>
      client.instrumentOperations.locateInstrumentBestFitNominalGeometry(
        {
          instrument: { collectionName: 'O', instrumentId: 3 },
          geometryRelationships: list,
          showInterface: true,
        },
        options,
      ),
    { 1: idBytes, 3: [1] },
  ),

  relationship(
    'GeomRelationshipReuseIgnoredInputPoints',
    2,
    briosa.geomRelationshipReuseIgnoredInputPoints,
    {},
  ),
  relationship(
    'GetGeomRelationshipAutoVectors',
    2,
    briosa.getGeomRelationshipAutoVectors,
    {},
  ),
  relationship(
    'GetGeomRelationshipCardinalPoints',
    2,
    briosa.getGeomRelationshipCardinalPoints,
    {},
  ),
  relationship(
    'GetGeomRelationshipCriteria',
    3,
    briosa.getGeomRelationshipCriteria,
    { criteria: 'Z' },
    { 2: [0x5a] },
  ),
  relationship(
    'GetGeomRelationshipMeasuredAvgPoint',
    2,
    briosa.getGeomRelationshipMeasuredAvgPoint,
    {},
  ),
  relationship(
    'GetGeomRelationshipMeasuredGeometry',
    2,
    briosa.getGeomRelationshipMeasuredGeometry,
    {},
  ),
  relationship(
    'GetGeomRelationshipNominalAvgPoint',
    2,
    briosa.getGeomRelationshipNominalAvgPoint,
    {},
  ),
  relationship(
    'GetGeomRelationshipNominalGeometry',
    2,
    briosa.getGeomRelationshipNominalGeometry,
    {},
  ),
  relationship(
    'GetGeomRelationshipPointList',
    2,
    briosa.getGeomRelationshipPointList,
    {},
  ),
  relationship(
    'GetGeomRelationshipProjectionPlane',
    2,
    briosa.getGeomRelationshipProjectionPlane,
    {},
  ),
  relationship(
    'GetPipeRelationshipCutStatus',
    2,
    briosa.getPipeRelationshipCutStatus,
    {},
  ),
  relationship(
    'GetPipeRelationshipProperties',
    2,
    briosa.getPipeRelationshipProperties,
    {},
  ),
  relationship(
    'GetPipeRelationshipWeights',
    2,
    briosa.getPipeRelationshipWeights,
    {},
  ),
  relationship(
    'GetRelationshipProjectionOptions',
    2,
    briosa.getRelationshipProjectionOptions,
    {},
  ),
  relationship(
    'GetRelationshipReportingFrame',
    2,
    briosa.getRelationshipReportingFrame,
    {},
  ),
  relationship(
    'GetRelationshipSubSamplingOptions',
    2,
    briosa.getRelationshipSubSamplingOptions,
    {},
  ),
  relationship(
    'GetRelationshipToleranceScalarType',
    2,
    briosa.getRelationshipToleranceScalarType,
    {},
  ),
  relationship(
    'GetRelationshipToleranceVectorType',
    2,
    briosa.getRelationshipToleranceVectorType,
    {},
  ),
  relationship('GetRelationshipType', 2, briosa.getRelationshipType, {}),
  relationship(
    'GetRelationshipWeighting',
    2,
    briosa.getRelationshipWeighting,
    {},
  ),
  relationship(
    'MakePipeFittingRelationship',
    4,
    briosa.makePipeFittingRelationship,
    { pipe1ObjectName: pipe1, pipe2ObjectName: pipe2 },
    { 2: objectBytes('1', 9), 3: objectBytes('2', 9) },
  ),
  relationship(
    'MakePipeRelationshipCut',
    8,
    briosa.makePipeRelationshipCut,
    { pipe1MakeCut: true, pipe1FrameName: frame1, pipe2FrameName: frame2 },
    { 2: [1], 4: objectBytes('1', 12), 7: objectBytes('2', 12) },
  ),
  relationship(
    'PipeRelationshipForceCutToFrame',
    6,
    briosa.pipeRelationshipForceCutToFrame,
    {
      pipe1FrameName: frame1,
      pipe2ForceCutToFrame: true,
      pipe2FrameName: frame2,
    },
    { 3: objectBytes('1', 12), 4: [1], 5: objectBytes('2', 12) },
  ),
  relationship(
    'SetGeomRelationshipAutoVectorsNominalAvn',
    6,
    briosa.setGeomRelationshipAutoVectorsNominalAvn,
    { createAutoVectorsAvn: true },
    { 2: [1] },
  ),
  relationship(
    'SetGeomRelationshipCardinalPoints',
    5,
    briosa.setGeomRelationshipCardinalPoints,
    { cardinalPtsGroupName: 'G' },
    { 4: [0x47] },
  ),
  relationship(
    'SetGeomRelationshipCriteria',
    7,
    briosa.setGeomRelationshipCriteria,
    { criteria: 'Z', showInReport: true },
    { 2: [0x5a], 3: [1] },
  ),
  relationship(
    'SetGeomRelationshipMeasuredGeometry',
    3,
    briosa.setGeomRelationshipMeasuredGeometry,
    { measuredGeometry: plane },
    { 2: objectBytes('P', 17) },
  ),
  relationship(
    'SetGeomRelationshipNominalGeometry',
    4,
    briosa.setGeomRelationshipNominalGeometry,
    { compareToNominal: true, nominalGeometry: plane },
    { 2: [1], 3: objectBytes('P', 17) },
  ),
  relationship(
    'SetGeomRelationshipProjectionPlane',
    4,
    briosa.setGeomRelationshipProjectionPlane,
    { projectToPlane: true, projectionPlaneName: plane },
    { 2: [1], 3: objectBytes('P', 17) },
  ),
  relationship(
    'SetObjectToObjectDirectionRelationshipFitConstraints',
    4,
    briosa.setObjectToObjectDirectionRelationshipFitConstraints,
    {},
  ),
  relationship(
    'SetPipeRelationshipSegmentProperties',
    10,
    briosa.setPipeRelationshipSegmentProperties,
    { pipe1InnerDiameter: 2 },
    { 2: [0, 0, 0, 0, 0, 0, 0, 0x40] },
  ),
  relationship(
    'SetRelationshipAutoVectorsFitAvf',
    5,
    briosa.setRelationshipAutoVectorsFitAvf,
    { createAutoVectorsAvf: true },
    { 2: [1] },
  ),
  relationship(
    'SetRelationshipDesiredMeasCount',
    3,
    briosa.setRelationshipDesiredMeasCount,
    { desiredMeasurementCount: 6 },
    { 2: [6] },
  ),
  relationship(
    'SetRelationshipFitConstraintsScalarType',
    3,
    briosa.setRelationshipFitConstraintsScalarType,
    {},
  ),
  relationship(
    'SetRelationshipOrientationFitConstraintsVectorType',
    3,
    briosa.setRelationshipOrientationFitConstraintsVectorType,
    { orientationVectorConstraint: briosa.ToleranceVectorOptions.noLimits },
  ),
  relationship(
    'SetRelationshipPositionFitConstraintsVectorType',
    3,
    briosa.setRelationshipPositionFitConstraintsVectorType,
    { positionVectorConstraint: briosa.ToleranceVectorOptions.noLimits },
  ),
  relationship(
    'SetRelationshipProjectionOptions',
    3,
    briosa.setRelationshipProjectionOptions,
    {},
  ),
  relationship(
    'SetRelationshipReportingFrame',
    3,
    briosa.setRelationshipReportingFrame,
    { reportingFrame: frame1 },
    { 2: objectBytes('1', 12) },
  ),
  relationship(
    'SetRelationshipSubSamplingOptions',
    6,
    briosa.setRelationshipSubSamplingOptions,
    { useEveryIthPoint: true, iValue: 4 },
    { 2: [1], 3: [4] },
  ),
  relationship(
    'SetRelationshipToleranceScalarType',
    3,
    briosa.setRelationshipToleranceScalarType,
    {},
  ),
  relationship(
    'SetRelationshipToleranceVectorType',
    3,
    briosa.setRelationshipToleranceVectorType,
    { vectorTolerance: briosa.ToleranceVectorOptions.noLimits },
  ),
  relationship(
    'SetRelationshipVoxelCloudDisplay',
    9,
    briosa.setRelationshipVoxelCloudDisplay,
    { enableVoxelCloudDisplay: true },
    { 2: [1] },
  ),
  relationship(
    'SetRelationshipWeighting',
    3,
    briosa.setRelationshipWeighting,
    { weight: 2 },
    { 2: [0, 0, 0, 0, 0, 0, 0, 0x40] },
  ),

  operation(
    'RobotCalibrationApplianceNodeOperations',
    'AddCalibrationApplianceNode',
    [input('first', 'calibrationApplianceNodeToAdd', 1, 2, nodeKind)],
    (client, { first }, options) =>
      client.robotCalibrationApplianceNodeOperations.addCalibrationApplianceNode(
        { calibrationApplianceNodeToAdd: first },
        options,
      ),
  ),
  operation(
    'RobotCalibrationApplianceNodeOperations',
    'DeleteCalibrationApplianceNode',
    [input('first', 'calibrationApplianceNodeToDelete', 1, 2, nodeKind)],
    (client, { first }, options) =>
      client.robotCalibrationApplianceNodeOperations.deleteCalibrationApplianceNode(
        { calibrationApplianceNodeToDelete: first },
        options,
      ),
  ),
  node(
    'ClearCalibrationApplianceNodeTrapManagerRequests',
    2,
    (operations, value, options) =>
      operations.clearCalibrationApplianceNodeTrapManagerRequests(
        value,
        options,
      ),
    {},
  ),
  node(
    'ConnectDisconnectCalibrationApplianceNode',
    3,
    (
      operations,
      value: briosa.ConnectDisconnectCalibrationApplianceNodeInput,
      options,
    ) => operations.connectDisconnectCalibrationApplianceNode(value, options),
    { connect: true },
    { 2: [1] },
  ),
  node(
    'EnableDisableCalibrationApplianceNodeInstrumentAutoPoint',
    3,
    (
      operations,
      value: briosa.EnableDisableCalibrationApplianceNodeInstrumentAutoPointInput,
      options,
    ) =>
      operations.enableDisableCalibrationApplianceNodeInstrumentAutoPoint(
        value,
        options,
      ),
    { enableInstrumentAutoPoint: true },
    { 2: [1] },
  ),
  node(
    'EnableDisableCalibrationApplianceNodeTrapManager',
    3,
    (
      operations,
      value: briosa.EnableDisableCalibrationApplianceNodeTrapManagerInput,
      options,
    ) =>
      operations.enableDisableCalibrationApplianceNodeTrapManager(
        value,
        options,
      ),
    { enable: true },
    { 2: [1] },
  ),
  node(
    'GetCalibrationApplianceNodeIntegerValue',
    3,
    (
      operations,
      value: briosa.GetCalibrationApplianceNodeIntegerValueInput,
      options,
    ) => operations.getCalibrationApplianceNodeIntegerValue(value, options),
    { indexOffset: 4 },
    { 2: [4] },
  ),
  node(
    'GetCalibrationApplianceNodeRealValue',
    3,
    (
      operations,
      value: briosa.GetCalibrationApplianceNodeRealValueInput,
      options,
    ) => operations.getCalibrationApplianceNodeRealValue(value, options),
    { indexOffset: 4 },
    { 2: [4] },
  ),
  node(
    'GetCalibrationApplianceNodeStatus',
    2,
    (operations, value, options) =>
      operations.getCalibrationApplianceNodeStatus(value, options),
    {},
  ),
  node(
    'SetCalibrationApplianceNodeCalibrationApplianceIpAddress',
    3,
    (
      operations,
      value: briosa.SetCalibrationApplianceNodeCalibrationApplianceIpAddressInput,
      options,
    ) =>
      operations.setCalibrationApplianceNodeCalibrationApplianceIpAddress(
        value,
        options,
      ),
    { calibrationApplianceIpAddress: 'A' },
    { 2: [0x41] },
  ),
  node(
    'SetCalibrationApplianceNodeDisplayRobot',
    3,
    (
      operations,
      value: briosa.SetCalibrationApplianceNodeDisplayRobotInput,
      options,
    ) => operations.setCalibrationApplianceNodeDisplayRobot(value, options),
    { machineId: { collectionName: 'O', machineId: 3 } },
    { 2: idBytes },
  ),
  node(
    'SetCalibrationApplianceNodeInstrument',
    3,
    (
      operations,
      value: briosa.SetCalibrationApplianceNodeInstrumentInput,
      options,
    ) => operations.setCalibrationApplianceNodeInstrument(value, options),
    { instrument: { collectionName: 'O', instrumentId: 3 } },
    { 2: idBytes },
  ),
  node(
    'SetCalibrationApplianceNodeInstrumentDwellTime',
    3,
    (
      operations,
      value: briosa.SetCalibrationApplianceNodeInstrumentDwellTimeInput,
      options,
    ) =>
      operations.setCalibrationApplianceNodeInstrumentDwellTime(value, options),
    { measurementDwellTime: 2 },
    { 2: [0, 0, 0, 0, 0, 0, 0, 0x40] },
  ),
  node(
    'SetCalibrationApplianceNodeIntegerValue',
    4,
    (
      operations,
      value: briosa.SetCalibrationApplianceNodeIntegerValueInput,
      options,
    ) => operations.setCalibrationApplianceNodeIntegerValue(value, options),
    { indexOffset: 4, integerValue: 5 },
    { 2: [4], 3: [5] },
  ),
  node(
    'SetCalibrationApplianceNodeMeasurementFrame',
    3,
    (
      operations,
      value: briosa.SetCalibrationApplianceNodeMeasurementFrameInput,
      options,
    ) => operations.setCalibrationApplianceNodeMeasurementFrame(value, options),
    { measurementReferenceFrame: frame1 },
    { 2: objectBytes('1', 12) },
  ),
  node(
    'SetCalibrationApplianceNodeMeasurementOffsetTransform',
    3,
    (
      operations,
      value: briosa.SetCalibrationApplianceNodeMeasurementOffsetTransformInput,
      options,
    ) =>
      operations.setCalibrationApplianceNodeMeasurementOffsetTransform(
        value,
        options,
      ),
    {
      measurementOffsetTransform: {
        values: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2],
      },
    },
    { 2: [0x0a, 0x80, 1, ...Array<number>(127).fill(0), 0x40] },
  ),
  node(
    'SetCalibrationApplianceNodeMeasurementPointGroup',
    3,
    (
      operations,
      value: briosa.SetCalibrationApplianceNodeMeasurementPointGroupInput,
      options,
    ) =>
      operations.setCalibrationApplianceNodeMeasurementPointGroup(
        value,
        options,
      ),
    { pointGroupName: group },
    { 2: objectBytes('G', 18) },
  ),
  node(
    'SetCalibrationApplianceNodeMeasurementProfile',
    3,
    (
      operations,
      value: briosa.SetCalibrationApplianceNodeMeasurementProfileInput,
      options,
    ) =>
      operations.setCalibrationApplianceNodeMeasurementProfile(value, options),
    { measurementProfile: 'M' },
    { 2: [0x4d] },
  ),
  node(
    'SetCalibrationApplianceNodeMeasurementTarget',
    3,
    (
      operations,
      value: briosa.SetCalibrationApplianceNodeMeasurementTargetInput,
      options,
    ) =>
      operations.setCalibrationApplianceNodeMeasurementTarget(value, options),
    { measurementTarget: 'T' },
    { 2: [0x54] },
  ),
  node(
    'SetCalibrationApplianceNodeRealValue',
    4,
    (
      operations,
      value: briosa.SetCalibrationApplianceNodeRealValueInput,
      options,
    ) => operations.setCalibrationApplianceNodeRealValue(value, options),
    { indexOffset: 4, realValue: 2 },
    { 2: [4], 3: [0, 0, 0, 0, 0, 0, 0, 0x40] },
  ),
  node(
    'SetCalibrationApplianceNodeTrappingNodeId',
    3,
    (
      operations,
      value: briosa.SetCalibrationApplianceNodeTrappingNodeIdInput,
      options,
    ) => operations.setCalibrationApplianceNodeTrappingNodeId(value, options),
    { trappingNodeId: 6 },
    { 2: [6] },
  ),
  node(
    'SkipCalibrationApplianceNodeMeasurement',
    2,
    (operations, value, options) =>
      operations.skipCalibrationApplianceNodeMeasurement(value, options),
    {},
  ),
  node(
    'UpdateCalibrationApplianceNodeDisplayRobotJoints',
    3,
    (
      operations,
      value: briosa.UpdateCalibrationApplianceNodeDisplayRobotJointsInput,
      options,
    ) =>
      operations.updateCalibrationApplianceNodeDisplayRobotJoints(
        value,
        options,
      ),
    { enableDisplayRobotJointUpdates: true },
    { 2: [1] },
  ),
];
