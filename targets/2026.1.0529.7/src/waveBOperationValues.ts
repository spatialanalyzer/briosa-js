// Handwritten Wave B domain values.
import type {
  CollectionInstrumentId,
  CollectionItemName,
  CollectionObjectName,
  Color,
  Font,
  PointName,
  Transform,
  Vector,
  WorldTransform,
} from './operationValues.js';

export const AxisIdentifier = Object.freeze({
  positiveX: 'positive-x',
  negativeX: 'negative-x',
  positiveY: 'positive-y',
  negativeY: 'negative-y',
  positiveZ: 'positive-z',
  negativeZ: 'negative-z',
} as const);
export type AxisIdentifier =
  (typeof AxisIdentifier)[keyof typeof AxisIdentifier];

export const BSplinePointSortMode = Object.freeze({
  useSelectionOrder: 'use_selection_order',
  closestNeighborsFromFirstSelection: 'closest_neighbors_from_first_selection',
  closestNeighborsInCurveDirection: 'closest_neighbors_in_curve_direction',
} as const);
export type BSplinePointSortMode =
  (typeof BSplinePointSortMode)[keyof typeof BSplinePointSortMode];

export const CloudBoxType = Object.freeze({
  worldAxisAlignedBox: 'worldAxisAlignedBox',
  workAxisAlignedBox: 'workAxisAlignedBox',
  minimumOrientedBoxUnconditional: 'minimumOrientedBoxUnconditional',
  minimumOrientedBoxVerifyVolume: 'minimumOrientedBoxVerifyVolume',
} as const);
export type CloudBoxType = (typeof CloudBoxType)[keyof typeof CloudBoxType];

export const CloudThinningMode = Object.freeze({
  none: 'None',
  random: 'Random',
  nthPoint: 'Nth Point',
} as const);
export type CloudThinningMode =
  (typeof CloudThinningMode)[keyof typeof CloudThinningMode];

export const CollimationBaselineMethod = Object.freeze({
  determinedByValue: 'Determined By Value',
  determinedFromScale: 'Determined From Scale',
  determinedFromKnownPoint: 'Determined From Known Point',
} as const);
export type CollimationBaselineMethod =
  (typeof CollimationBaselineMethod)[keyof typeof CollimationBaselineMethod];

export const CollimationTiltMode = Object.freeze({
  fullCollimation: 'Full Collimation',
  noTiltCollimation: 'No-Tilt Collimation',
} as const);
export type CollimationTiltMode =
  (typeof CollimationTiltMode)[keyof typeof CollimationTiltMode];

export const ConstructObjectType = Object.freeze({
  any: 'any',
  circles: 'circles',
  cones: 'cones',
  cylinders: 'cylinders',
  lines: 'lines',
  planes: 'planes',
  slots: 'slots',
  spheres: 'spheres',
  centerPoints: 'center_points',
  surfacePoints: 'surface_points',
  vertexPoints: 'vertex_points',
} as const);
export type ConstructObjectType =
  (typeof ConstructObjectType)[keyof typeof ConstructObjectType];

export const DynamicCircleMode = Object.freeze({
  cylinderAndPlaneIntersectionHoldPlaneNormal:
    'Cylinder and Plane Intersection - Hold Plane Normal',
  cylinderAndPlaneIntersectionHoldCylinderAxis:
    'Cylinder and Plane Intersection - Hold Cylinder Axis',
  coneAndPlaneIntersectionHoldPlaneNormal:
    'Cone and Plane Intersection - Hold Plane Normal',
  coneAndPlaneIntersectionHoldConeAxis:
    'Cone and Plane Intersection - Hold Cone Axis',
  sphereAndPlaneIntersection: 'Sphere and Plane Intersection',
  twoConesIntersection: 'Two Cones Intersection',
  coneAndCylinderIntersection: 'Cone and Cylinder Intersection',
} as const);
export type DynamicCircleMode =
  (typeof DynamicCircleMode)[keyof typeof DynamicCircleMode];

export const DynamicEllipseMode = Object.freeze({
  cylinderAndPlaneIntersection: 'Cylinder and Plane Intersection',
  coneAndPlaneIntersection: 'Cone and Plane Intersection',
} as const);
export type DynamicEllipseMode =
  (typeof DynamicEllipseMode)[keyof typeof DynamicEllipseMode];

export const DynamicLineMode = Object.freeze({
  coneAxis: 'Cone Axis',
  cylinderAxis: 'Cylinder Axis',
  intersectionOfTwoPlanes: 'Intersection of Two Planes',
  bisectTwoLines: 'Bisect Two Lines',
  slotCenterlineAlongLength: 'Slot Centerline Along Length',
} as const);
export type DynamicLineMode =
  (typeof DynamicLineMode)[keyof typeof DynamicLineMode];

export const DynamicPlaneMode = Object.freeze({
  bisectTwoPlanes: 'Bisect Two Planes',
  twoConesIntersectionHoldNormalToBestFitPlane:
    'Two Cones Intersection - Hold Normal to Best-Fit Plane',
  twoConesIntersectionHoldNormalToFirstConeAxis:
    'Two Cones Intersection - Hold Normal to First Cone Axis',
  twoConesIntersectionHoldNormalToSecondConeAxis:
    'Two Cones Intersection - Hold Normal to Second Cone Axis',
  coneAndCylinderIntersectionHoldNormalToBestFitPlane:
    'Cone and Cylinder Intersection - Hold Normal to Best-Fit Plane',
  coneAndCylinderIntersectionHoldNormalToConeAxis:
    'Cone and Cylinder Intersection - Hold Normal to Cone Axis',
  coneAndCylinderIntersectionHoldNormalToCylinderAxis:
    'Cone and Cylinder Intersection - Hold Normal to Cylinder Axis',
  offsetPlaneFromPlane: 'Offset Plane From Plane',
} as const);
export type DynamicPlaneMode =
  (typeof DynamicPlaneMode)[keyof typeof DynamicPlaneMode];

export const DynamicPointMode = Object.freeze({
  intersectionOfLineAndPlane: 'Intersection of Line and Plane',
  intersectionOfCylinderAndPlane: 'Intersection of Cylinder and Plane',
  intersectionOfConeAndPlane: 'Intersection of Cone and Plane',
  intersectionOfThreePlanes: 'Intersection of Three Planes',
  midPointOfPerpendicularToTwoLines: 'Mid-Point of Perpendicular to Two Lines',
} as const);
export type DynamicPointMode =
  (typeof DynamicPointMode)[keyof typeof DynamicPointMode];

export const EdgePointMode = Object.freeze({
  includeEdges: 'Include Edges',
  excludeEdges: 'Exclude Edges',
  edgesOnly: 'Edges Only',
} as const);
export type EdgePointMode = (typeof EdgePointMode)[keyof typeof EdgePointMode];

export const FrameAxis = Object.freeze({
  x: 'x',
  y: 'y',
  z: 'z',
} as const);
export type FrameAxis = (typeof FrameAxis)[keyof typeof FrameAxis];

export const FrameConstructionMethod = Object.freeze({
  originXXy: 'origin-x-xy',
  originXXz: 'origin-x-xz',
  originYYx: 'origin-y-yx',
  originYYz: 'origin-y-yz',
  originZZx: 'origin-z-zx',
  originXZy: 'origin-x-zy',
} as const);
export type FrameConstructionMethod =
  (typeof FrameConstructionMethod)[keyof typeof FrameConstructionMethod];

export const GdtDistanceBetweenMode = Object.freeze({
  centroid: 'centroid',
  minMax: 'minMax',
} as const);
export type GdtDistanceBetweenMode =
  (typeof GdtDistanceBetweenMode)[keyof typeof GdtDistanceBetweenMode];

export const GdtEvaluationMethod = Object.freeze({
  none: 'none',
  asme1994: 'asme1994',
  asme2009: 'asme2009',
  asme2018: 'asme2018',
  iso1983: 'iso1983',
  iso2004: 'iso2004',
  iso2017: 'iso2017',
} as const);
export type GdtEvaluationMethod =
  (typeof GdtEvaluationMethod)[keyof typeof GdtEvaluationMethod];

export const GdtExtendedEvaluationMethod = Object.freeze({
  leastSquares: 'leastSquares',
  highPoint: 'highPoint',
  minimumSeparation: 'minimumSeparation',
  leastSquaresHighPoint: 'leastSquaresHighPoint',
  leastSquares3d: 'leastSquares3d',
  leastSquaresHighPoint1StdDev: 'leastSquaresHighPoint1StdDev',
  leastSquaresHighPoint2StdDev: 'leastSquaresHighPoint2StdDev',
  leastSquaresHighPointHalfway: 'leastSquaresHighPointHalfway',
  minimumSeparationHighPoint: 'minimumSeparationHighPoint',
  equalizedHighPoint: 'equalizedHighPoint',
  equalizedLsqHighPoint: 'equalizedLsqHighPoint',
} as const);
export type GdtExtendedEvaluationMethod =
  (typeof GdtExtendedEvaluationMethod)[keyof typeof GdtExtendedEvaluationMethod];

export const GdtFeatureType = Object.freeze({
  diameter: 'diameter',
  radius: 'radius',
  distanceBetween: 'distanceBetween',
  width: 'width',
  length: 'length',
  angleBetween: 'angleBetween',
  angularity: 'angularity',
  perpendicularity: 'perpendicularity',
  parallelism: 'parallelism',
  circularity: 'circularity',
  concentricity: 'concentricity',
  cylindricity: 'cylindricity',
  straightness: 'straightness',
  surfaceProfile: 'surfaceProfile',
  lineProfile: 'lineProfile',
  compositeSurfaceProfile: 'compositeSurfaceProfile',
  flatness: 'flatness',
  truePosition: 'truePosition',
  compositeTruePosition: 'compositeTruePosition',
  circularRunout: 'circularRunout',
  totalRunout: 'totalRunout',
} as const);
export type GdtFeatureType =
  (typeof GdtFeatureType)[keyof typeof GdtFeatureType];

export const GdtToleranceZoneType = Object.freeze({
  none: 'none',
  cylindrical: 'cylindrical',
  planar: 'planar',
  spherical: 'spherical',
  radialArc: 'radialArc',
  radialPlanar: 'radialPlanar',
  boundary: 'boundary',
  planarMedian: 'planarMedian',
  surface: 'surface',
} as const);
export type GdtToleranceZoneType =
  (typeof GdtToleranceZoneType)[keyof typeof GdtToleranceZoneType];

export const GeometryRelationshipPointEditMode = Object.freeze({
  pointList: 'Point List',
  pointGraph: 'Point Graph',
  subSamplerSettings: 'Sub-Sampler Settings',
} as const);
export type GeometryRelationshipPointEditMode =
  (typeof GeometryRelationshipPointEditMode)[keyof typeof GeometryRelationshipPointEditMode];

export const InspectionFilter = Object.freeze({
  all: 'ALL',
  checks: 'CHECKS',
  datums: 'DATUMS',
} as const);
export type InspectionFilter =
  (typeof InspectionFilter)[keyof typeof InspectionFilter];

export const InstrumentPositionReportingFrame = Object.freeze({
  instrumentBase: 'Instrument Base',
  world: 'World',
  working: 'Working',
} as const);
export type InstrumentPositionReportingFrame =
  (typeof InstrumentPositionReportingFrame)[keyof typeof InstrumentPositionReportingFrame];

export const OffsetDirectionType = Object.freeze({
  both: 'both',
  positiveOnly: 'positiveOnly',
  negativeOnly: 'negativeOnly',
} as const);
export type OffsetDirectionType =
  (typeof OffsetDirectionType)[keyof typeof OffsetDirectionType];

export const PointOutputType = Object.freeze({
  points: 'points',
  cloudPoints: 'cloudPoints',
} as const);
export type PointOutputType =
  (typeof PointOutputType)[keyof typeof PointOutputType];

export const RGBColorChannel = Object.freeze({
  red: 'red',
  green: 'green',
  blue: 'blue',
  intensity: 'intensity',
} as const);
export type RGBColorChannel =
  (typeof RGBColorChannel)[keyof typeof RGBColorChannel];

export const RGBFilterOperation = Object.freeze({
  incrementallyApplyFilter: 'incrementallyApplyFilter',
  resetAndApplyFilter: 'resetAndApplyFilter',
  resetAllCloudPointsVisible: 'resetAllCloudPointsVisible',
} as const);
export type RGBFilterOperation =
  (typeof RGBFilterOperation)[keyof typeof RGBFilterOperation];

export const RobotActiveJointComponent = Object.freeze({
  none: 'NONE',
  x: 'X',
  y: 'Y',
  z: 'Z',
  rx: 'Rx',
  ry: 'Ry',
  rz: 'Rz',
  alpha: 'Alpha',
  a: 'A',
  d: 'D',
  theta: 'THETA',
} as const);
export type RobotActiveJointComponent =
  (typeof RobotActiveJointComponent)[keyof typeof RobotActiveJointComponent];

export const RobotModelLinkType = Object.freeze({
  dh: 'DH',
  sixDof: '6DOF',
} as const);
export type RobotModelLinkType =
  (typeof RobotModelLinkType)[keyof typeof RobotModelLinkType];

export const ShowUsmnDialog = Object.freeze({
  no: 'No',
  yes: 'Yes',
  onToleranceViolation: 'On Tolerance Violation',
} as const);
export type ShowUsmnDialog =
  (typeof ShowUsmnDialog)[keyof typeof ShowUsmnDialog];

export const SolverMode = Object.freeze({
  gaussNewton: 'Gauss-Newton',
  levenbergMarquardt: 'Levenberg-Marquardt',
  gaussNewtonWithGradientSearch: 'Gauss-Newton /w Gradient Search',
  directSearch: 'Direct Search',
} as const);
export type SolverMode = (typeof SolverMode)[keyof typeof SolverMode];

export const SurfaceDissectionMode = Object.freeze({
  entireSolid: 'entireSolid',
  selectFaces: 'selectFaces',
} as const);
export type SurfaceDissectionMode =
  (typeof SurfaceDissectionMode)[keyof typeof SurfaceDissectionMode];

export const SurveyTargetType = Object.freeze({
  triangle: 'Triangle',
  circle: 'Circle',
} as const);
export type SurveyTargetType =
  (typeof SurveyTargetType)[keyof typeof SurveyTargetType];

export const SystemString = Object.freeze({
  saVersion: 'SA Version',
  xitFilename: 'XIT Filename',
  mpFilename: 'MP Filename',
  mpFilenameFullPath: 'MP Filename (Full Path)',
  dateAndTime: 'Date & Time',
  date: 'Date',
  dateShort: 'Date (Short)',
  time: 'Time',
  keySerialNumber: 'Key Serial Number',
  companyName: 'Company Name',
  userName: 'User Name',
  licenseUserName: 'License User Name',
  windowsUserName: 'Windows User Name',
  computerName: 'Computer Name',
} as const);
export type SystemString = (typeof SystemString)[keyof typeof SystemString];

export const TargetComputationMethod = Object.freeze({
  useMostRecentShotFromEachFace: 'Use most recent shot from each face',
  useOnlyMostRecentShot: 'Use only most recent shot',
  doNotChangePriorMeasurementsAtAll: 'Do not change prior measurements at all',
  forceANewPointForEachMeasurement: 'Force a new point for each measurement',
  removeAllPriorShots: 'Remove all prior shots',
  deactivateAllPriorShots: 'Deactivate all prior shots',
} as const);
export type TargetComputationMethod =
  (typeof TargetComputationMethod)[keyof typeof TargetComputationMethod];

export const WcfAxis = Object.freeze({
  xAxis: 'X Axis',
  yAxis: 'Y Axis',
  zAxis: 'Z Axis',
} as const);
export type WcfAxis = (typeof WcfAxis)[keyof typeof WcfAxis];

export interface BSplineFitOptions {
  readonly openCurve?: boolean;
  readonly useInterpolationForFit?: boolean;
  readonly numberOfControlPoints?: number;
  readonly degreeOfCurve?: number;
  readonly sortMethod?: BSplinePointSortMode;
  readonly spanAnyGap?: boolean;
  readonly terminationGapLength?: number;
  readonly ignoreProximatePoints?: boolean;
  readonly proximatePointThreshold?: number;
  readonly useGlobalTessellationOptions?: boolean;
  readonly maximumChordalDeviation?: number;
  readonly maximumTrimEdgeAngle?: number;
  readonly terminationAverageMultiplier?: number;
  readonly extension?: number;
}

export interface CalloutViewProperties {
  readonly lockViewPoint?: boolean;
  readonly recallWorkingFrame?: boolean;
  readonly recallVisibleLayer?: boolean;
  readonly calloutLeaderThickness?: number; // 2
  readonly calloutLeaderColor?: Color; // RGB 128, 128, 128
  readonly calloutBorderThickness?: number; // 2
  readonly calloutBorderColor?: Color; // RGB 0, 0, 255
  readonly divideTextWithLines?: boolean;
  readonly font?: Font;
}

export interface CloudThinningOptions {
  readonly mode?: CloudThinningMode;
  readonly pointIncrement?: number;
  readonly minimumNumberOfPoints?: number;
  readonly maximumNumberOfPoints?: number;
}

export interface CloudToCadAlignmentResult {
  readonly rmsDeviation: number;
  readonly averageDeviation: number;
  readonly maximumAbsoluteDeviation: number;
  readonly resultantTransformInWorking: Transform;
}

export interface CollectionMachineId {
  readonly collectionName: string;
  readonly machineId: number;
}

export interface CurrentTrappingStatus {
  readonly active: boolean;
  readonly focusedItem?: CollectionItemName;
  readonly instrument?: CollectionInstrumentId;
}

export type DoubleVector6 = readonly [
  number,
  number,
  number,
  number,
  number,
  number,
];

export interface FeatureCheckCylinderEvalOptions {
  readonly enableActualDiameterOverride: boolean;
  readonly actualDiameterOverride: number;
}

export interface FeatureCheckDatumReference {
  readonly referenceString: string;
  readonly cadFaces: string;
  readonly saObjects: readonly CollectionObjectName[];
  readonly auxiliarySaObjects: readonly CollectionObjectName[];
  readonly geometryRelationships: readonly CollectionItemName[];
  readonly auxiliaryGeometryRelationships: readonly CollectionItemName[];
}

export interface FeatureCheckReportingOptions {
  readonly showFeatureControlFrameSummary: boolean;
  readonly includeTitle: boolean;
  readonly showDatumAndToleranceSummary: boolean;
  readonly showFeatureSummary: boolean;
  readonly onlyCreateFailedVectors: boolean;
  readonly showPointDetails: boolean;
  readonly showLowerTierTables: boolean;
}

/**
 * The Auto Filter proximity settings. Every member is required, with no
 * default: the server rejects an unspecified proximity mode and sends every
 * distance and Boolean to SpatialAnalyzer as given. The distances are in the
 * SA job's length units.
 */
export interface FilterProximitySettings {
  readonly surfaceInclusionProximity: number;
  readonly edgeExclusionProximity: number;
  readonly planarInclusionProximity: number;
  readonly planarExclusionProximity: number;
  readonly radialInclusionProximity: number;
  readonly geometryExtractionTolerance: number;
  readonly surfaceProximityMode: OffsetDirectionType;
  readonly planarProximityMode: OffsetDirectionType;
  readonly radialProximityMode: OffsetDirectionType;
  readonly projectToPlane: boolean;
  readonly assertPlaneBoundaries: boolean;
}

export interface FitDofOptions {
  readonly allowX?: boolean;
  readonly allowY?: boolean;
  readonly allowZ?: boolean;
  readonly allowRx?: boolean;
  readonly allowRy?: boolean;
  readonly allowRz?: boolean;
  readonly rotateAboutCentroid?: boolean;
}

export interface GdtMeasurements {
  readonly pointNames: readonly PointName[];
  readonly cloudNames: readonly CollectionObjectName[];
}

export interface GdtOptions {
  readonly useHighPoints: boolean;
  readonly extrapolateAxialExtent: boolean;
  readonly excludeFromAutoEvaluation: boolean;
  readonly distanceBetweenMode?: GdtDistanceBetweenMode;
  readonly evaluationMethod?: GdtEvaluationMethod;
  readonly createActualFeatures: boolean;
  readonly createSolvedPoints: boolean;
  readonly crossSectionCriteria: number;
  readonly enableAutoFeatureDetection: boolean;
}

export interface GeometryRelationshipOutlierFilterMetrics {
  readonly firstPassRmsError: number;
  readonly firstPassMaximumError: number;
  readonly firstPassMinimumError: number;
  readonly firstPassAverageError: number;
  readonly finalPassRmsError: number;
  readonly finalPassMaximumError: number;
  readonly finalPassMinimumError: number;
  readonly finalPassAverageError: number;
  readonly totalInputPointCount: number;
  readonly excludePointCount: number;
}

export interface GroupAverageResult {
  readonly rmsDeviation: number;
  readonly maxAbsoluteDeviation: number;
  readonly averageDeviation: number;
}

export interface InstrumentTargetStatus {
  readonly isLocked: boolean;
  readonly name: string;
  readonly numberOfFaces: number;
  readonly lockedFace: number;
}

export interface InstrumentTypeName {
  readonly value: string;
}

export interface LrFlipTestResult {
  /** Length in inches. */
  readonly frontRange: number;
  /** Angle in degrees. */
  readonly frontAzimuth: number;
  /** Angle in degrees. */
  readonly frontElevation: number;
  readonly frontQuality: number;
  /** Length in inches. */
  readonly backRange: number;
  /** Angle in degrees. */
  readonly backAzimuth: number;
  /** Angle in degrees. */
  readonly backElevation: number;
  readonly backQuality: number;
  /** Length in inches. */
  readonly frontBackDifferenceRange: number;
  /** Angle in degrees. */
  readonly frontBackDifferenceAzimuth: number;
  /** Angle in degrees. */
  readonly frontBackDifferenceElevation: number;
}

export interface LrLoSeparationTestResult {
  /** Indexing starts at 1. */
  readonly primaryLo: number;
  /** Indexing starts at 1. */
  readonly secondaryLo: number;
  readonly primaryLoMeasurementCount: number;
  /** Length in inches. */
  readonly primaryLoRangeMean: number;
  /** Length in inches. */
  readonly primaryLoRangeStandardDeviation: number;
  readonly primaryLoQualityMean: number;
  readonly primaryLoQualityStandardDeviation: number;
  readonly secondaryLoMeasurementCount: number;
  /** Length in inches. */
  readonly secondaryLoRangeMean: number;
  /** Length in inches. */
  readonly secondaryLoRangeStandardDeviation: number;
  readonly secondaryLoQualityMean: number;
  readonly secondaryLoQualityStandardDeviation: number;
}

export interface LrSnrInfo {
  readonly snr: number;
  readonly sizeOfDataArray: number;
  readonly peakValueIndex: number;
  /** Value in decibels. */
  readonly peakValue: number;
  /** Range in meters. */
  readonly measuredRange: number;
}

export interface ObjectOriginResult {
  readonly vectorRepresentation: Vector;
  readonly xValue: number;
  readonly yValue: number;
  readonly zValue: number;
}

export interface ObservationInfo {
  readonly instrument: CollectionInstrumentId;
  readonly sphericalValues: ObservationSphericalValues;
  readonly active: boolean;
  readonly timestamp: string;
  readonly rmsError: number;
  /** Temperature in degrees Fahrenheit. */
  readonly temperature: number;
  /** Pressure in inches of mercury. */
  readonly pressure: number;
  /** Relative humidity in percent. */
  readonly relativeHumidity: number;
  readonly infoData: string;
}

export interface ObservationSphericalValues {
  readonly distance: number;
  readonly azimuth: number;
  readonly elevation: number;
}

export interface PerimeterLists {
  readonly scanPerimeters: readonly CollectionObjectName[];
  readonly exclusionPerimeters: readonly CollectionObjectName[];
}

export interface PointsToPointsRelationshipAssociatedData {
  readonly nominalPoints: readonly PointName[];
  readonly actualPoints: readonly PointName[];
}

export interface ProjectedPointGradient {
  readonly projectedPoint: Vector;
  readonly normalVector: Vector;
  readonly uDirection: Vector;
  readonly vDirection: Vector;
}

export interface RelationshipAssociatedData {
  readonly relationshipType: string;
  readonly individualPoints: readonly PointName[];
  readonly pointGroups: readonly CollectionObjectName[];
  readonly pointClouds: readonly CollectionObjectName[];
  readonly objects: readonly CollectionObjectName[];
}

export interface RelationshipStatusFlags {
  readonly dormant: boolean;
  readonly success: boolean;
  readonly measured: boolean;
  readonly failed: boolean;
  readonly unmeasured: boolean;
}

export interface RelationshipWatchWindowUdpSettings {
  readonly enabled?: boolean;
  readonly broadcast?: boolean;
  readonly ipAddress?: string;
  readonly port?: number;
}

export interface RobotCalibrationMetrics {
  readonly xyzMax: number;
  readonly xyzAverage: number;
  readonly xyzRms: number;
  readonly orientMax: number;
  readonly orientAverage: number;
  readonly orientRms: number;
  readonly robustness: number;
}

export interface SigmoidalGapFitConstraints {
  readonly useSigmoidalGapConstraints: boolean;
  readonly minimumGapBoundary: number;
  readonly minimumGapWeight: number;
  readonly maximumGapBoundary: number;
  readonly maximumGapWeight: number;
  readonly nominalGap: number;
  readonly nominalGapWeight: number;
  readonly gradientSteepnessFactor: number;
}

export interface SurfaceFaceList {
  readonly value: string;
}

export interface TcpFixtureUncertainties {
  readonly solutionValid: boolean;
  readonly refinedTcpInWorking: Transform;
  readonly uncertaintiesInTcpFixtureFrame: DoubleVector6;
  readonly uncertaintiesInWorkingFrame: DoubleVector6;
  readonly rmsError: number;
  readonly maximumAbsoluteError: number;
  readonly goodnessOfFit: number;
  readonly robustness: number;
  readonly resultNotes: readonly string[];
}

export interface UncertaintyCovarianceMatrix {
  readonly row1: DoubleVector6;
  readonly row2: DoubleVector6;
  readonly row3: DoubleVector6;
  readonly row4: DoubleVector6;
  readonly row5: DoubleVector6;
  readonly row6: DoubleVector6;
}

export interface WrtlChannelStatus {
  readonly connectionStatus: boolean;
  readonly activeChannel: number;
}

export interface CalibrationApplianceNodeStatus {
  readonly instrumentConnected: boolean;
  readonly calibrationApplianceConnected: boolean;
}

export interface CalloutPosition {
  readonly xPosition: number;
  readonly yPosition: number;
  readonly xAnchorPosition: number;
  readonly yAnchorPosition: number;
  readonly calloutWidth: number;
  readonly calloutHeight: number;
}

export interface CloudViewerInstrumentInput {
  readonly instrument: CollectionInstrumentId;
}

export interface DatumInput {
  readonly datum: CollectionItemName;
}

export type EulerXyzTransformComponents = FixedXyzTransformComponents;

export interface EulerZxzTransformComponents {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly firstRz: number;
  readonly rx: number;
  readonly secondRz: number;
}

export interface EulerZyxTransformComponents {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly rz: number;
  readonly ry: number;
  readonly rx: number;
}

export interface EulerZyzTransformComponents {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly firstRz: number;
  readonly ry: number;
  readonly secondRz: number;
}

export interface FeatureCheckDatumReferencesResult {
  readonly datum1: FeatureCheckDatumReference;
  readonly datum2: FeatureCheckDatumReference;
  readonly datum3: FeatureCheckDatumReference;
}

export interface FeatureCheckInput {
  readonly featureCheck: CollectionItemName;
}

export interface FitErrorResult {
  readonly rmsError: number;
  readonly maximumError: number;
}

export interface FixedXyzTransformComponents {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly rx: number;
  readonly ry: number;
  readonly rz: number;
}

export interface FixedXyzTransformVectors {
  readonly positionInWorking: Vector;
  readonly orientationInWorking: Vector;
}

export interface GeneralRelationshipStatistics {
  readonly absoluteMaxDeviation: number;
  readonly rms: number;
  readonly hasSignedDeviation: boolean;
  readonly signedMaxDeviation: number;
  readonly signedMinDeviation: number;
}

export interface InstrumentBestFitResult {
  readonly transformInWorking: Transform;
  readonly optimumTransform: WorldTransform;
  readonly rmsDeviation: number;
  readonly maximumAbsoluteDeviation: number;
  readonly numberOfUnknowns: number;
  readonly numberOfEquations: number;
  readonly robustness: number;
}

export interface InstrumentModelResult {
  readonly name: string;
  readonly model: string;
}

export interface InstrumentPositionUpdate {
  readonly xOrR: number;
  /** Angle in degrees. */
  readonly yOrTheta: number;
  /** Angle in degrees. */
  readonly zOrPhi: number;
  /** Time in seconds. */
  readonly timeSinceUpdate: number;
  /** MP qualifier: Approximate. */
  readonly timestamp: string;
}

export interface InstrumentTargetsAndModeProfiles {
  readonly modeProfiles: readonly string[];
  readonly targetNames: readonly string[];
}

export interface InstrumentWeatherSetting {
  readonly temperature: number;
  /** Pressure in millimeters of mercury. */
  readonly pressure: number;
  readonly relativeHumidity: number;
  readonly setAutomatically: boolean;
}

export interface InstrumentXyzUncertainties {
  readonly xUncertainty: number;
  readonly yUncertainty: number;
  readonly zUncertainty: number;
}

export interface LastInstrumentIndexResult {
  readonly instrumentIndex: number;
  readonly instrument: CollectionInstrumentId;
}

export interface LrInstrumentInput {
  readonly instrument: CollectionInstrumentId;
}

export interface MakeGdtDatumAnnotationOptions {
  datumName: string;
  objects: readonly CollectionObjectName[];
  geometryRelationships: readonly CollectionItemName[];
  surfaceFaces?: SurfaceFaceList;
  auxiliaryObject: CollectionObjectName;
  auxiliaryGeometryRelationship: CollectionItemName;
  isSlot?: boolean;
  forceSurfaceFeature?: boolean;
}

export interface MakeGdtFeatureCheckAnnotationOptions {
  featureAnnotationName: string;
  featureType?: GdtFeatureType;
  objects: readonly CollectionObjectName[];
  geometryRelationships: readonly CollectionItemName[];
  surfaceFaces?: SurfaceFaceList;
  decomposeMultipleFeatures?: boolean;
  autoCreateDiameterChecks?: boolean;
  autoCreateSlotWidthChecks?: boolean;
  autoCreateSlotLengthChecks?: boolean;
  datumReferences?: string;
  tolerance?: string;
  isSlot?: boolean;
  perUnitLengthOrArea?: boolean;
  circularArea?: boolean;
  perUnitLengthDistance?: number;
  perUnitLengthStepOverPercent?: number;
  perUnitAreaWidthDistance?: number;
  perUnitAreaWidthStepOverPercent?: number;
  perUnitAreaCircleDiameter?: number;
  perUnitAreaDiameterStepOver?: number;
  auxiliaryObject: CollectionObjectName;
  auxiliaryGeometryRelationship: CollectionItemName;
  useNominalForDimensionTolerance?: boolean;
  useReferenceObjectForNominal?: boolean;
  nominalDimensionTolerance?: number;
  lowDimensionTolerance?: number;
  highDimensionTolerance?: number;
  toleranceZoneType?: GdtToleranceZoneType;
  useProjectedToleranceZone?: boolean;
  projectedToleranceZone?: number;
}

export interface PointComparisonResult {
  readonly vectorRepresentation: Vector;
  readonly xValue: number;
  readonly yValue: number;
  readonly zValue: number;
  readonly magnitude: number;
  readonly resultingPointName: PointName;
}

export interface PointToPointRelationshipStatistics {
  readonly deltaX: number;
  readonly deltaY: number;
  readonly deltaZ: number;
  readonly deltaMagnitude: number;
  readonly referenceFrame: CollectionObjectName;
}

export interface PointsToObjectsRelationshipStatistics {
  readonly absoluteMaxDeviation: number;
  readonly maxDeviation: number;
  readonly minDeviation: number;
  readonly avgDeviation: number;
  readonly rms: number;
  readonly candidatePointCount: number;
  readonly sampledPointCount: number;
  readonly rejectedPointCount: number;
  readonly usedPointCount: number;
  readonly outOfTolerancePointCount: number;
}

export interface RelationshipFitResult {
  readonly transformInReference: Transform;
  readonly transformInWorking: WorldTransform;
  readonly transformInWorld: WorldTransform;
  readonly fitObjectiveValue: number;
}

export interface RelationshipWatchWindowTemplateOptions {
  readonly linearPrecision?: number;
  readonly angularPrecision?: number;
  readonly font?: Font;
  readonly textColor?: Color;
  readonly backgroundColor?: Color;
  readonly highlightColor?: Color;
  readonly showDeviationX?: boolean;
  readonly showDeviationY?: boolean;
  readonly showDeviationZ?: boolean;
  readonly showDeviationMagnitude?: boolean;
  readonly udpNetworkTransmitSettings: RelationshipWatchWindowUdpSettings;
  readonly transparentBackground?: boolean;
  readonly hideUnits?: boolean;
}

export interface RobotModelLinkConfiguration {
  readonly linkType: RobotModelLinkType;
  readonly dhAlphaComponent: number;
  readonly dhAComponent: number;
  readonly dhDComponent: number;
  readonly dhThetaComponent: number;
  readonly dhXAxisDeflectionFactor: number;
  readonly dhYAxisDeflectionFactor: number;
  readonly dhZAxisDeflectionFactor: number;
  readonly sixDofXComponent: number;
  readonly sixDofYComponent: number;
  readonly sixDofZComponent: number;
  readonly sixDofRxComponent: number;
  readonly sixDofRyComponent: number;
  readonly sixDofRzComponent: number;
  readonly activeJointComponent: RobotActiveJointComponent;
  readonly encoderOffsetValue: number;
  readonly minimumEncoderLimit: number;
  readonly maximumEncoderLimit: number;
  readonly encoderSenseNegative: boolean;
  readonly includeAdditionalEncoder: boolean;
  readonly additionalEncoderIndexOffset: number;
  readonly additionalEncoderSenseNegative: boolean;
  readonly segmentOriginMassKg: number;
  readonly segmentCgMassKg: number;
  readonly segmentCgInSegment: Vector;
}

export interface RobotModelLinkParameters {
  readonly configuration: RobotModelLinkConfiguration;
  readonly encoderValue: number;
}

export interface SetInstrumentBaseUncertaintyCovarianceMatrixInput {
  readonly instrument: CollectionInstrumentId;
  readonly covarianceMatrix: UncertaintyCovarianceMatrix;
}

export interface SetMeasurementsInput {
  readonly pointNames: Iterable<PointName>;
  readonly cloudNames: Iterable<CollectionObjectName>;
  readonly replaceExistingMeasurements?: boolean;
}

export interface TrackerEdmTheodoliteUncertainties {
  /** Angle in arcseconds. */
  readonly thetaDispersion: number;
  readonly thetaThreshold: number;
  /** Angle in arcseconds. */
  readonly phiDispersion: number;
  readonly phiThreshold: number;
  /** Value in parts per million. */
  readonly distance: number;
  readonly distanceThreshold: number;
}

export interface TransformAxes {
  readonly origin: Vector;
  readonly xAxis: Vector;
  readonly yAxis: Vector;
  readonly zAxis: Vector;
}

export interface WorldFixedXyzTransformComponents extends FixedXyzTransformComponents {
  readonly scale: number;
}

export interface WorldFixedXyzTransformVectors {
  readonly positionInWorking: Vector;
  readonly orientationInWorking: Vector;
  readonly scale: number;
}
