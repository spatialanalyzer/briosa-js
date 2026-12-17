// Every input that Client 0.7.0 typed as an object and that takes an item.
// Compiled with exactOptionalPropertyTypes on and off.
import {
  ItemType,
  type BriosaClient,
  type CollectionItemName,
  type CollectionObjectName,
  type AddCalibrationApplianceNodeInput,
  type AddItemToSaReportAtLocationInput,
  type AppendItemsToSaReportInput,
  type ClearCalibrationApplianceNodeTrapManagerRequestsInput,
  type CombineSaReportsInput,
  type ConnectDisconnectCalibrationApplianceNodeInput,
  type DeleteCalibrationApplianceNodeInput,
  type DeleteChartInput,
  type DeleteDimensionInput,
  type DeleteEventInput,
  type DeleteSaReportInput,
  type DeleteSaReportTemplateInput,
  type DeleteScaleBarInput,
  type EnableDisableCalibrationApplianceNodeInstrumentAutoPointInput,
  type EnableDisableCalibrationApplianceNodeTrapManagerInput,
  type GenerateUpdateTemplatedReportInput,
  type GeomRelationshipReuseIgnoredInputPointsInput,
  type GetCalibrationApplianceNodeIntegerValueInput,
  type GetCalibrationApplianceNodeRealValueInput,
  type GetCalibrationApplianceNodeStatusInput,
  type GetDimensionValueInput,
  type GetGeomRelationshipAutoVectorsInput,
  type GetGeomRelationshipCardinalPointsInput,
  type GetGeomRelationshipCriteriaInput,
  type GetGeomRelationshipMeasuredAvgPointInput,
  type GetGeomRelationshipMeasuredGeometryInput,
  type GetGeomRelationshipNominalAvgPointInput,
  type GetGeomRelationshipNominalGeometryInput,
  type GetGeomRelationshipPointListInput,
  type GetGeomRelationshipProjectionPlaneInput,
  type GetPipeRelationshipCutStatusInput,
  type GetPipeRelationshipPropertiesInput,
  type GetPipeRelationshipWeightsInput,
  type GetRelationshipProjectionOptionsInput,
  type GetRelationshipReportingFrameInput,
  type GetRelationshipSubSamplingOptionsInput,
  type GetRelationshipToleranceScalarTypeInput,
  type GetRelationshipToleranceVectorTypeInput,
  type GetRelationshipTypeInput,
  type GetRelationshipWeightingInput,
  type GetScaleBarStatsInput,
  type LocateInstrumentBestFitNominalGeometryInput,
  type MakeNewSaReportInput,
  type MakePipeFittingRelationshipInput,
  type MakePipeRelationshipCutInput,
  type OutputSaReportToExcelInput,
  type OutputSaReportToPdfInput,
  type PipeRelationshipForceCutToFrameInput,
  type QuickReportInput,
  type RenameEventInput,
  type SetCalibrationApplianceNodeCalibrationApplianceIpAddressInput,
  type SetCalibrationApplianceNodeDisplayRobotInput,
  type SetCalibrationApplianceNodeInstrumentInput,
  type SetCalibrationApplianceNodeInstrumentDwellTimeInput,
  type SetCalibrationApplianceNodeIntegerValueInput,
  type SetCalibrationApplianceNodeMeasurementFrameInput,
  type SetCalibrationApplianceNodeMeasurementOffsetTransformInput,
  type SetCalibrationApplianceNodeMeasurementPointGroupInput,
  type SetCalibrationApplianceNodeMeasurementProfileInput,
  type SetCalibrationApplianceNodeMeasurementTargetInput,
  type SetCalibrationApplianceNodeRealValueInput,
  type SetCalibrationApplianceNodeTrappingNodeIdInput,
  type SetGeomRelationshipAutoVectorsNominalAvnInput,
  type SetGeomRelationshipCardinalPointsInput,
  type SetGeomRelationshipCriteriaInput,
  type SetGeomRelationshipMeasuredGeometryInput,
  type SetGeomRelationshipNominalGeometryInput,
  type SetGeomRelationshipProjectionPlaneInput,
  type SetObjectToObjectDirectionRelationshipFitConstraintsInput,
  type SetPipeRelationshipSegmentPropertiesInput,
  type SetRelationshipAutoVectorsFitAvfInput,
  type SetRelationshipDesiredMeasCountInput,
  type SetRelationshipFitConstraintsScalarTypeInput,
  type SetRelationshipOrientationFitConstraintsVectorTypeInput,
  type SetRelationshipPositionFitConstraintsVectorTypeInput,
  type SetRelationshipProjectionOptionsInput,
  type SetRelationshipReportOptionsInput,
  type SetRelationshipReportingFrameInput,
  type SetRelationshipSubSamplingOptionsInput,
  type SetRelationshipToleranceScalarTypeInput,
  type SetRelationshipToleranceVectorTypeInput,
  type SetRelationshipVoxelCloudDisplayInput,
  type SetRelationshipWeightingInput,
  type ShowHideRelationshipWatchInput,
  type SkipCalibrationApplianceNodeMeasurementInput,
  type UpdateCalibrationApplianceNodeDisplayRobotJointsInput,
  appendItemsToSaReport,
  deleteEvent,
  getIthEventFromEventRefList,
  makeNewSaReport,
  setRelationshipReportingFrame,
} from '../../src/index.js';

type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
type Required<T, K extends keyof T> = object extends Pick<T, K> ? false : true;
/** A required input that is one item and nothing else. */
type Item<T, K extends keyof T> = [
  Same<T[K], CollectionItemName>,
  Required<T, K>,
];
type Items<T, K extends keyof T> = [
  Same<T[K], Iterable<CollectionItemName>>,
  Required<T, K>,
];

// Each input has its own check, so every wrong one is reported.
type Check<T extends readonly [true, true]> = T;
type Checks = [
  Check<
    Item<AddCalibrationApplianceNodeInput, 'calibrationApplianceNodeToAdd'>
  >,
  Check<Item<AddItemToSaReportAtLocationInput, 'reportName'>>,
  Check<Item<AddItemToSaReportAtLocationInput, 'itemName'>>,
  Check<Item<AppendItemsToSaReportInput, 'reportName'>>,
  Check<Items<AppendItemsToSaReportInput, 'itemsToReport'>>,
  Check<
    Item<
      ClearCalibrationApplianceNodeTrapManagerRequestsInput,
      'calibrationApplianceNode'
    >
  >,
  Check<Item<CombineSaReportsInput, 'outputSaReportName'>>,
  Check<
    Item<
      ConnectDisconnectCalibrationApplianceNodeInput,
      'calibrationApplianceNode'
    >
  >,
  Check<
    Item<
      DeleteCalibrationApplianceNodeInput,
      'calibrationApplianceNodeToDelete'
    >
  >,
  Check<Item<DeleteChartInput, 'chartName'>>,
  Check<Item<DeleteDimensionInput, 'dimensionName'>>,
  Check<Item<DeleteEventInput, 'eventName'>>,
  Check<Item<DeleteSaReportInput, 'reportName'>>,
  Check<Item<DeleteSaReportTemplateInput, 'reportTemplateName'>>,
  Check<Item<DeleteScaleBarInput, 'scaleBarName'>>,
  Check<
    Item<
      EnableDisableCalibrationApplianceNodeInstrumentAutoPointInput,
      'calibrationApplianceNode'
    >
  >,
  Check<
    Item<
      EnableDisableCalibrationApplianceNodeTrapManagerInput,
      'calibrationApplianceNode'
    >
  >,
  Check<Item<GenerateUpdateTemplatedReportInput, 'reportTemplate'>>,
  Check<Item<GeomRelationshipReuseIgnoredInputPointsInput, 'relationshipName'>>,
  Check<
    Item<
      GetCalibrationApplianceNodeIntegerValueInput,
      'calibrationApplianceNode'
    >
  >,
  Check<
    Item<GetCalibrationApplianceNodeRealValueInput, 'calibrationApplianceNode'>
  >,
  Check<
    Item<GetCalibrationApplianceNodeStatusInput, 'calibrationApplianceNode'>
  >,
  Check<Item<GetDimensionValueInput, 'dimensionName'>>,
  Check<Item<GetGeomRelationshipAutoVectorsInput, 'relationshipName'>>,
  Check<Item<GetGeomRelationshipCardinalPointsInput, 'relationshipName'>>,
  Check<Item<GetGeomRelationshipCriteriaInput, 'relationshipName'>>,
  Check<Item<GetGeomRelationshipMeasuredAvgPointInput, 'relationshipName'>>,
  Check<Item<GetGeomRelationshipMeasuredGeometryInput, 'relationshipName'>>,
  Check<Item<GetGeomRelationshipNominalAvgPointInput, 'relationshipName'>>,
  Check<Item<GetGeomRelationshipNominalGeometryInput, 'relationshipName'>>,
  Check<Item<GetGeomRelationshipPointListInput, 'relationshipName'>>,
  Check<Item<GetGeomRelationshipProjectionPlaneInput, 'relationshipName'>>,
  Check<Item<GetPipeRelationshipCutStatusInput, 'relationshipName'>>,
  Check<Item<GetPipeRelationshipPropertiesInput, 'relationshipName'>>,
  Check<Item<GetPipeRelationshipWeightsInput, 'relationshipName'>>,
  Check<Item<GetRelationshipProjectionOptionsInput, 'relationshipName'>>,
  Check<Item<GetRelationshipReportingFrameInput, 'relationshipName'>>,
  Check<Item<GetRelationshipSubSamplingOptionsInput, 'relationshipName'>>,
  Check<Item<GetRelationshipToleranceScalarTypeInput, 'relationshipName'>>,
  Check<Item<GetRelationshipToleranceVectorTypeInput, 'relationshipName'>>,
  Check<Item<GetRelationshipTypeInput, 'relationshipName'>>,
  Check<Item<GetRelationshipWeightingInput, 'relationshipName'>>,
  Check<Item<GetScaleBarStatsInput, 'scaleBarName'>>,
  Check<
    Items<LocateInstrumentBestFitNominalGeometryInput, 'geometryRelationships'>
  >,
  Check<Item<MakeNewSaReportInput, 'newSaReportName'>>,
  Check<Item<MakePipeFittingRelationshipInput, 'relationshipName'>>,
  Check<Item<MakePipeRelationshipCutInput, 'relationshipName'>>,
  Check<Item<OutputSaReportToExcelInput, 'reportName'>>,
  Check<Item<OutputSaReportToPdfInput, 'reportName'>>,
  Check<Item<PipeRelationshipForceCutToFrameInput, 'relationshipName'>>,
  Check<Item<QuickReportInput, 'itemName'>>,
  Check<Item<RenameEventInput, 'originalEventName'>>,
  Check<Item<RenameEventInput, 'newEventName'>>,
  Check<
    Item<
      SetCalibrationApplianceNodeCalibrationApplianceIpAddressInput,
      'calibrationApplianceNode'
    >
  >,
  Check<
    Item<
      SetCalibrationApplianceNodeDisplayRobotInput,
      'calibrationApplianceNode'
    >
  >,
  Check<
    Item<SetCalibrationApplianceNodeInstrumentInput, 'calibrationApplianceNode'>
  >,
  Check<
    Item<
      SetCalibrationApplianceNodeInstrumentDwellTimeInput,
      'calibrationApplianceNode'
    >
  >,
  Check<
    Item<
      SetCalibrationApplianceNodeIntegerValueInput,
      'calibrationApplianceNode'
    >
  >,
  Check<
    Item<
      SetCalibrationApplianceNodeMeasurementFrameInput,
      'calibrationApplianceNode'
    >
  >,
  Check<
    Item<
      SetCalibrationApplianceNodeMeasurementOffsetTransformInput,
      'calibrationApplianceNode'
    >
  >,
  Check<
    Item<
      SetCalibrationApplianceNodeMeasurementPointGroupInput,
      'calibrationApplianceNode'
    >
  >,
  Check<
    Item<
      SetCalibrationApplianceNodeMeasurementProfileInput,
      'calibrationApplianceNode'
    >
  >,
  Check<
    Item<
      SetCalibrationApplianceNodeMeasurementTargetInput,
      'calibrationApplianceNode'
    >
  >,
  Check<
    Item<SetCalibrationApplianceNodeRealValueInput, 'calibrationApplianceNode'>
  >,
  Check<
    Item<
      SetCalibrationApplianceNodeTrappingNodeIdInput,
      'calibrationApplianceNode'
    >
  >,
  Check<
    Item<SetGeomRelationshipAutoVectorsNominalAvnInput, 'relationshipName'>
  >,
  Check<Item<SetGeomRelationshipCardinalPointsInput, 'relationshipName'>>,
  Check<Item<SetGeomRelationshipCriteriaInput, 'relationshipName'>>,
  Check<Item<SetGeomRelationshipMeasuredGeometryInput, 'relationshipName'>>,
  Check<Item<SetGeomRelationshipNominalGeometryInput, 'relationshipName'>>,
  Check<Item<SetGeomRelationshipProjectionPlaneInput, 'relationshipName'>>,
  Check<
    Item<
      SetObjectToObjectDirectionRelationshipFitConstraintsInput,
      'relationshipName'
    >
  >,
  Check<Item<SetPipeRelationshipSegmentPropertiesInput, 'relationshipName'>>,
  Check<Item<SetRelationshipAutoVectorsFitAvfInput, 'relationshipName'>>,
  Check<Item<SetRelationshipDesiredMeasCountInput, 'relationshipName'>>,
  Check<Item<SetRelationshipFitConstraintsScalarTypeInput, 'relationshipName'>>,
  Check<
    Item<
      SetRelationshipOrientationFitConstraintsVectorTypeInput,
      'relationshipName'
    >
  >,
  Check<
    Item<
      SetRelationshipPositionFitConstraintsVectorTypeInput,
      'relationshipName'
    >
  >,
  Check<Item<SetRelationshipProjectionOptionsInput, 'relationshipName'>>,
  Check<Item<SetRelationshipReportOptionsInput, 'relationshipName'>>,
  Check<Item<SetRelationshipReportingFrameInput, 'relationshipName'>>,
  Check<Item<SetRelationshipSubSamplingOptionsInput, 'relationshipName'>>,
  Check<Item<SetRelationshipToleranceScalarTypeInput, 'relationshipName'>>,
  Check<Item<SetRelationshipToleranceVectorTypeInput, 'relationshipName'>>,
  Check<Item<SetRelationshipVoxelCloudDisplayInput, 'relationshipName'>>,
  Check<Item<SetRelationshipWeightingInput, 'relationshipName'>>,
  Check<Item<ShowHideRelationshipWatchInput, 'relationshipName'>>,
  Check<
    Item<ShowHideRelationshipWatchInput, 'relationshipWatchWindowProperties'>
  >,
  Check<
    Item<
      SkipCalibrationApplianceNodeMeasurementInput,
      'calibrationApplianceNode'
    >
  >,
  Check<
    Item<
      UpdateCalibrationApplianceNodeDisplayRobotJointsInput,
      'calibrationApplianceNode'
    >
  >,
];
// The report template is the one optional input.
const required: Checks['length'] = 90;
void required;
const template: [
  Same<
    NonNullable<MakeNewSaReportInput['saReportTemplate']>,
    CollectionItemName
  >,
  Required<MakeNewSaReportInput, 'saReportTemplate'>,
] = [true, false];
void template;

declare const client: BriosaClient;
declare const item: CollectionItemName;
declare const object: CollectionObjectName;

// An event that the client returns goes straight into the next call.
void getIthEventFromEventRefList(client, { eventList: [item] }).then(
  (eventName) => deleteEvent(client, { eventName }),
);
void makeNewSaReport(client, { newSaReportName: item });
void makeNewSaReport(client, {
  newSaReportName: item,
  saReportTemplate: undefined,
});
// @ts-expect-error A report is not an object.
void makeNewSaReport(client, { newSaReportName: object });
void makeNewSaReport(client, {
  newSaReportName: item,
  // @ts-expect-error A report template is not an object.
  saReportTemplate: object,
});
void appendItemsToSaReport(client, {
  reportName: item,
  // @ts-expect-error One object among items.
  itemsToReport: [item, object],
});
// The frame stays an object.
void setRelationshipReportingFrame(client, {
  relationshipName: item,
  reportingFrame: object,
});
void setRelationshipReportingFrame(client, {
  relationshipName: item,
  // @ts-expect-error A frame is not an item here.
  reportingFrame: item,
});
void client.robotCalibrationApplianceNodeOperations.deleteCalibrationApplianceNode(
  // @ts-expect-error A calibration node is not an object.
  { calibrationApplianceNodeToDelete: object },
);
const event = { collectionName: 'C', itemName: 'E' } as const;
void deleteEvent(client, { eventName: { ...event, itemType: ItemType.event } });
void deleteEvent(client, {
  // @ts-expect-error Name the item type. Its number is not a choice.
  eventName: { ...event, itemType: 18 as const },
});
