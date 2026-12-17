import { BinaryReader } from '@bufbuild/protobuf/wire';
import {
  mergeMessageFields,
  type MessageFields,
} from './mergeMessageFields.js';
import type { OperationCodec } from './transport.js';
import { BriosaProtocolError, mapMpExecution } from './errors.js';
import type { MpExecutionDetails as WireMpExecutionDetails } from './generated/protocol/briosa/operation_outcomes.js';
import type {
  CollectionItemName,
  CollectionObjectName,
} from './operationValues.js';
import type { CurrentTrappingStatus } from './waveBOperationValues.js';
import { registerWaveBOperationValueSchemas } from './waveBOperationSchemas.js';

export type OperationValueSchema =
  | {
      readonly kind: 'scalar';
      readonly type:
        | 'number'
        | 'integer'
        | 'unsignedInteger'
        | 'bigint'
        | 'boolean'
        | 'string';
    }
  | { readonly kind: 'enum'; readonly values: readonly (string | null)[] }
  | {
      readonly kind: 'message';
      readonly name: string;
      readonly fields: Readonly<Record<string, OperationMessageField>>;
      /** Oneofs that must carry exactly one member when the message is given. */
      readonly requiredOneofs?: readonly string[];
    }
  | { readonly kind: 'repeated'; readonly item: OperationValueSchema }
  | { readonly kind: 'listWrapper'; readonly item: OperationValueSchema };

interface OperationMessageField {
  readonly schema: OperationValueSchema;
  readonly optional: boolean;
  /** The protobuf oneof that carries this member as `{ $case, value }`. */
  readonly oneof?: string;
}

export const operationScalarSchemas = Object.freeze({
  number: { kind: 'scalar', type: 'number' },
  integer: { kind: 'scalar', type: 'integer' },
  unsignedInteger: { kind: 'scalar', type: 'unsignedInteger' },
  bigint: { kind: 'scalar', type: 'bigint' },
  boolean: { kind: 'scalar', type: 'boolean' },
  string: { kind: 'scalar', type: 'string' },
} satisfies Record<string, OperationValueSchema>);

export const operationValueSchemas: Record<string, OperationValueSchema> = {
  angularUnits: {
    kind: 'enum',
    values: [
      null,
      'degrees',
      'degreesMinutesSeconds',
      'radians',
      'milliradians',
      'gonsGrad',
      'mils',
      'arcseconds',
      'degreesMinutes',
    ],
  },
  asciiFileFormat: {
    kind: 'enum',
    values: [
      null,
      'xYZ',
      'xYZOffsetOffset2',
      'xYZNotes',
      'radiusThetaPhi',
      'radiusThetaZ',
      'pointNameXYZ',
      'pointNameXYZNotes',
      'pointNameXYZOffsetOffset2',
      'pointNameXYZUxUyUz',
      'pointNameXYZTxTyTzTd',
      'pointNameXYZWxWyWzWmag',
      'pointNameXYZHighLowTolerance',
      'pointNameXYZTxTyTzTdWxWyWz',
      'pointNameXYZWxWyWzTxTyTzTd',
      'pointNameXYZHighLowToleranceWxWyWz',
      'pointNameXYZWxWyWzHighLowTolerance',
      'pointNameRadiusThetaPhi',
      'pointNameRadiusThetaZ',
      'pointNameXYZGroupName',
      'pointNameYXZGroupName',
      'groupNamePointNameXYZ',
      'groupNamePointNameXYZOffsetOffset2',
      'groupNamePointNameXYZNotes',
      'groupNamePointNameXYZUxUyUz',
      'groupNamePointNameRadiusThetaPhi',
      'groupNamePointNameRadiusThetaZ',
      'collectionGroupPointXYZ',
      'collectionGroupPointXYZNotes',
      'collectionGroupPointRadiusThetaPhi',
      'collectionGroupPointRadiusThetaZ',
      'xYZIJK',
      'vectorNameXYZIJK',
      'vectorNameXYZDxDyDzSignedMagnitude',
      'vectorGroupNameVectorNameXYZIJK',
      'vectorGroupNameVectorNameXYZDxDyDzSignedMagnitude',
      'frameNameXYZRxRyRzTimestamp',
      'frameNameXYZEulerXYZTimestamp',
      'frameNameXYZEulerZYXTimestamp',
      'frameNameXYZEulerZYZTimestamp',
      'frameNameXYZEulerZXZTimestamp',
      'frameNameTransformationMatrixTimestamp',
      'transformationMatrixTimestamp',
      'frameNameXYZQuaternionTimestamp',
      'planeNameXYZDxDyDzPlaneSize',
    ],
  },
  chartType: {
    kind: 'enum',
    values: [null, 'runChart', 'individualXMovingRange', 'bullseyeChart'],
  },
  coordinateSystemType: {
    kind: 'enum',
    values: [null, 'cartesian', 'cylindric', 'polar'],
  },
  datasetType: { kind: 'enum', values: [null, 'x', 'y', 'z', 'magnitude'] },
  distanceUnits: {
    kind: 'enum',
    values: [
      null,
      'meters',
      'centimeters',
      'millimeters',
      'feet',
      'inches',
      'usSurveyFeet',
    ],
  },
  exportDataDelimeterType: {
    kind: 'enum',
    values: [null, 'space', 'comma', 'tab'],
  },
  exportTargetNameFormat: {
    kind: 'enum',
    values: [null, 'collectionGroupTarget', 'groupTarget', 'target', 'none'],
  },
  exportVectorNameFormat: {
    kind: 'enum',
    values: [null, 'collectionGroupVector', 'groupVector', 'vector', 'none'],
  },
  baseColorType: { kind: 'enum', values: [null, 'red', 'green', 'blue'] },
  baseMidColorType: {
    kind: 'enum',
    values: [null, 'red', 'green', 'gray', 'blue'],
  },
  colorRangeMethod: {
    kind: 'enum',
    values: [
      null,
      'singleColor',
      'continuous',
      'tolerancedContinuous',
      'tolerancedGoNoGo',
      'tolerancedGoNoGoWithWarning',
      'discreteColors',
    ],
  },
  geometryType: {
    kind: 'enum',
    values: [
      null,
      'line',
      'plane',
      'circle',
      'sphere',
      'cylinder',
      'cone',
      'paraboloid',
      'ellipse',
      'slot',
      'torus',
    ],
  },
  objectType: {
    kind: 'enum',
    values: [
      null,
      'any',
      'bSpline',
      'circle',
      'cloud',
      null, // Reserved: Enhanced Cloud is absent in SA 2024.
      'scanStripeCloud',
      'crossSectionCloud',
      'cone',
      'cylinder',
      'datum',
      'ellipse',
      'frame',
      'frameSet',
      'line',
      'paraboloid',
      'perimeter',
      'plane',
      'pointGroup',
      'pointSet',
      'polySurface',
      'scanStripeMesh',
      'slot',
      'sphere',
      'surface',
      'torus',
      'vectorGroup',
    ],
  },
  itemType: {
    kind: 'enum',
    values: [
      null,
      'any',
      'alignment',
      'annotation',
      'bSpline',
      'calibrationApplianceNode',
      'calloutView',
      'chart',
      'circle',
      'cloud',
      null, // Reserved: Enhanced Cloud is absent in SA 2024.
      'scanStripeCloud',
      'crossSectionCloud',
      'cone',
      'cylinder',
      'datum',
      'dimension',
      'ellipse',
      'event',
      'featureCheck',
      'frame',
      'frameSet',
      'line',
      'paraboloid',
      'perimeter',
      'picture',
      'plane',
      'pointGroup',
      'pointSet',
      'polySurface',
      'relationship',
      'saDoc',
      'saReport',
      'saReportTemplate',
      'scaleBar',
      'scanStripeMesh',
      'slot',
      'sphere',
      'surface',
      'table',
      'tcpFixture',
      'torus',
      'vectorGroup',
    ],
  },
  pointFilterInputType: {
    kind: 'enum',
    values: [null, 'cardinalPoints', 'inputPoints', 'nominalCardinalPoints'],
  },
  relWeightingMode: {
    kind: 'enum',
    values: [
      null,
      'normalizeEquationCount',
      'normalizeEquationCountAndToleranceWidth',
      'resetAllWeights',
      'normalizeSquareRootEquationCount',
      'normalizeSquareRootAndToleranceWidth',
    ],
  },
  renderModeType: {
    kind: 'enum',
    values: [null, 'wireframe', 'hiddenLineRemoved', 'solidAndEdges', 'solid'],
  },
  reportOutputType: {
    kind: 'enum',
    values: [null, 'none', 'saReport', 'saDocument', 'pdf', 'rtf'],
  },
  reportPageSettings: { kind: 'enum', values: [null, 'portrait', 'landscape'] },
  reportViewType: {
    kind: 'enum',
    values: [null, 'none', 'currentView', 'calloutView'],
  },
  surfaceAnalysisMode: {
    kind: 'enum',
    values: [
      null,
      'none',
      'relationship',
      'normals',
      'curvature',
      'deviationRms',
      'deviationMax',
      'deviationAverage',
      'deviationMin',
      'deviationMaxAbsolute',
      'deviationMaxDelta',
      'pseudoSurface',
    ],
  },
  temperatureUnits: { kind: 'enum', values: [null, 'fahrenheit', 'celsius'] },
  translucencyType: {
    kind: 'enum',
    values: [null, 'solid', 'translucent', 'wireframe'],
  },
  compTechnique: {
    kind: 'enum',
    values: [null, 'standard', 'maxInscribed', 'minCircumscribed'],
  },
  degreeOfFreedom: {
    kind: 'enum',
    values: [null, 'any', 'lockFocusLocation', 'lockVertexLocation'],
  },
  fitMethod: { kind: 'enum', values: [null, 'minimumRms', 'bestAxis'] },
  measuredSideForPlanarOffset: {
    kind: 'enum',
    values: [null, 'abovePlane', 'probeCenter', 'belowPlane'],
  },
  measuredSideForRadialOffset: {
    kind: 'enum',
    values: [null, 'inside', 'probeCenter', 'outside'],
  },
  mpDialogInteractionMode: {
    kind: 'enum',
    values: [
      null,
      'blockApplicationInteraction',
      'allowApplicationInteraction',
    ],
  },
  mpInteractionMode: {
    kind: 'enum',
    values: [
      null,
      'haltOnFailureOnly',
      'haltOnFailureOrPartialSuccess',
      'neverHalt',
    ],
  },
  normalDirection: {
    kind: 'enum',
    values: [
      null,
      'probingDirection',
      'workingOriginPositive',
      'rightHandRule',
    ],
  },
  saInteractionMode: {
    kind: 'enum',
    values: [null, 'manual', 'automatic', 'silent'],
  },
  slotType: { kind: 'enum', values: [null, 'round', 'square'] },
  sphereFitComputationMode: {
    kind: 'enum',
    values: [null, 'standard', 'maxInscribed', 'minCircumscribed'],
  },
  windowState: {
    kind: 'enum',
    values: [null, 'maximize', 'minimize', 'restore', 'show', 'hide'],
  },
};

Object.assign(operationValueSchemas, {
  chartName: {
    kind: 'message',
    name: 'ChartName',
    fields: {
      name: { schema: operationScalarSchemas.string, optional: false },
    },
  },
});

Object.assign(operationValueSchemas, {
  collectionName: {
    kind: 'message',
    name: 'CollectionName',
    fields: {
      name: { schema: operationScalarSchemas.string, optional: false },
    },
  },
});

Object.assign(operationValueSchemas, {
  frameName: {
    kind: 'message',
    name: 'FrameName',
    fields: {
      name: { schema: operationScalarSchemas.string, optional: false },
    },
  },
});

Object.assign(operationValueSchemas, {
  viewName: {
    kind: 'message',
    name: 'ViewName',
    fields: {
      name: { schema: operationScalarSchemas.string, optional: false },
    },
  },
});

Object.assign(operationValueSchemas, {
  pointName: {
    kind: 'message',
    name: 'PointName',
    fields: {
      collectionName: {
        schema: operationScalarSchemas.string,
        optional: false,
      },
      groupName: { schema: operationScalarSchemas.string, optional: false },
      targetName: { schema: operationScalarSchemas.string, optional: false },
    },
  },
});

Object.assign(operationValueSchemas, {
  collectionInstrumentId: {
    kind: 'message',
    name: 'CollectionInstrumentId',
    fields: {
      collectionName: {
        schema: operationScalarSchemas.string,
        optional: false,
      },
      instrumentId: { schema: operationScalarSchemas.integer, optional: false },
    },
  },
});

Object.assign(operationValueSchemas, {
  collectionGroupName: {
    kind: 'message',
    name: 'CollectionGroupName',
    fields: {
      collectionName: {
        schema: operationScalarSchemas.string,
        optional: false,
      },
      groupName: { schema: operationScalarSchemas.string, optional: false },
    },
  },
});

Object.assign(operationValueSchemas, {
  collectionObjectName: {
    kind: 'message',
    name: 'CollectionObjectName',
    fields: {
      collectionName: {
        schema: operationScalarSchemas.string,
        optional: false,
      },
      objectName: { schema: operationScalarSchemas.string, optional: false },
      objectType: {
        schema: getOperationValueSchema('objectType'),
        optional: false,
      },
    },
  },
});

Object.assign(operationValueSchemas, {
  collectionItemName: {
    kind: 'message',
    name: 'CollectionItemName',
    fields: {
      collectionName: {
        schema: operationScalarSchemas.string,
        optional: false,
      },
      itemName: { schema: operationScalarSchemas.string, optional: false },
      itemType: { schema: getOperationValueSchema('itemType'), optional: true },
    },
  },
});

Object.assign(operationValueSchemas, {
  collectionVectorGroupName: {
    kind: 'message',
    name: 'CollectionVectorGroupName',
    fields: {
      collectionName: {
        schema: operationScalarSchemas.string,
        optional: false,
      },
      vectorGroupName: {
        schema: operationScalarSchemas.string,
        optional: false,
      },
    },
  },
});

Object.assign(operationValueSchemas, {
  vectorName: {
    kind: 'message',
    name: 'VectorName',
    fields: {
      collectionName: {
        schema: operationScalarSchemas.string,
        optional: false,
      },
      groupName: { schema: operationScalarSchemas.string, optional: false },
      name: { schema: operationScalarSchemas.string, optional: false },
    },
  },
});

Object.assign(operationValueSchemas, {
  vector: {
    kind: 'message',
    name: 'Vector',
    fields: {
      x: { schema: operationScalarSchemas.number, optional: false },
      y: { schema: operationScalarSchemas.number, optional: false },
      z: { schema: operationScalarSchemas.number, optional: false },
    },
  },
});

Object.assign(operationValueSchemas, {
  transform: {
    kind: 'message',
    name: 'Transform',
    fields: {
      values: {
        schema: repeatedOperationValue(operationScalarSchemas.number),
        optional: false,
      },
    },
  },
});

Object.assign(operationValueSchemas, {
  worldTransform: {
    kind: 'message',
    name: 'WorldTransform',
    fields: {
      transform: {
        schema: getOperationValueSchema('transform'),
        optional: false,
      },
      scaleFactor: { schema: operationScalarSchemas.number, optional: false },
    },
  },
});

Object.assign(operationValueSchemas, {
  color: {
    kind: 'message',
    name: 'Color',
    fields: {
      red: { schema: operationScalarSchemas.unsignedInteger, optional: false },
      green: {
        schema: operationScalarSchemas.unsignedInteger,
        optional: false,
      },
      blue: { schema: operationScalarSchemas.unsignedInteger, optional: false },
    },
  },
});

Object.assign(operationValueSchemas, {
  colorizationOptions: {
    kind: 'message',
    name: 'ColorizationOptions',
    fields: {
      colorRangeMethod: {
        schema: getOperationValueSchema('colorRangeMethod'),
        optional: false,
      },
      baseHighColor: {
        schema: getOperationValueSchema('baseColorType'),
        optional: false,
      },
      baseMidColor: {
        schema: getOperationValueSchema('baseMidColorType'),
        optional: false,
      },
      baseLowColor: {
        schema: getOperationValueSchema('baseColorType'),
        optional: false,
      },
      drawTubes: { schema: operationScalarSchemas.boolean, optional: false },
      drawArrowheads: {
        schema: operationScalarSchemas.boolean,
        optional: false,
      },
      indicateValues: {
        schema: operationScalarSchemas.boolean,
        optional: false,
      },
      vectorMagnification: {
        schema: operationScalarSchemas.number,
        optional: false,
      },
      vectorWidth: { schema: operationScalarSchemas.integer, optional: false },
      drawBlotches: { schema: operationScalarSchemas.boolean, optional: false },
      blotchSize: { schema: operationScalarSchemas.number, optional: false },
      showOutOfToleranceOnly: {
        schema: operationScalarSchemas.boolean,
        optional: false,
      },
      showColorBarInView: {
        schema: operationScalarSchemas.boolean,
        optional: false,
      },
      showColorBarPercentages: {
        schema: operationScalarSchemas.boolean,
        optional: false,
      },
      showColorBarFractions: {
        schema: operationScalarSchemas.boolean,
        optional: false,
      },
      highSaturationLimit: {
        schema: operationScalarSchemas.number,
        optional: false,
      },
      lowSaturationLimit: {
        schema: operationScalarSchemas.number,
        optional: false,
      },
      highTolerance: { schema: operationScalarSchemas.number, optional: false },
      lowTolerance: { schema: operationScalarSchemas.number, optional: false },
    },
  },
});

Object.assign(operationValueSchemas, {
  fileReference: {
    kind: 'message',
    name: 'FileReference',
    fields: {
      path: { schema: operationScalarSchemas.string, optional: false },
      embeddedFile: { schema: operationScalarSchemas.boolean, optional: false },
    },
  },
});

Object.assign(operationValueSchemas, {
  font: {
    kind: 'message',
    name: 'Font',
    fields: {
      fontName: { schema: operationScalarSchemas.string, optional: false },
      size: { schema: operationScalarSchemas.unsignedInteger, optional: false },
      color: { schema: getOperationValueSchema('color'), optional: false },
    },
  },
});

Object.assign(operationValueSchemas, {
  scalarToleranceLimit: {
    kind: 'message',
    name: 'ScalarToleranceLimit',
    fields: {
      enabled: { schema: operationScalarSchemas.boolean, optional: false },
      value: { schema: operationScalarSchemas.number, optional: false },
    },
  },
});

Object.assign(operationValueSchemas, {
  toleranceLimit: {
    kind: 'message',
    name: 'ToleranceLimit',
    fields: {
      enabled: { schema: operationScalarSchemas.boolean, optional: false },
      value: { schema: operationScalarSchemas.number, optional: false },
    },
  },
});

Object.assign(operationValueSchemas, {
  toleranceVectorOptions: {
    kind: 'message',
    name: 'ToleranceVectorOptions',
    fields: {
      highX: {
        schema: getOperationValueSchema('toleranceLimit'),
        optional: false,
      },
      highY: {
        schema: getOperationValueSchema('toleranceLimit'),
        optional: false,
      },
      highZ: {
        schema: getOperationValueSchema('toleranceLimit'),
        optional: false,
      },
      highMagnitude: {
        schema: getOperationValueSchema('toleranceLimit'),
        optional: false,
      },
      lowX: {
        schema: getOperationValueSchema('toleranceLimit'),
        optional: false,
      },
      lowY: {
        schema: getOperationValueSchema('toleranceLimit'),
        optional: false,
      },
      lowZ: {
        schema: getOperationValueSchema('toleranceLimit'),
        optional: false,
      },
      lowMagnitude: {
        schema: getOperationValueSchema('toleranceLimit'),
        optional: false,
      },
    },
  },
});

Object.assign(operationValueSchemas, {
  fitConstraintScalarOptions: {
    kind: 'message',
    name: 'FitConstraintScalarOptions',
    fields: {
      high: {
        schema: getOperationValueSchema('scalarToleranceLimit'),
        optional: false,
      },
      low: {
        schema: getOperationValueSchema('scalarToleranceLimit'),
        optional: false,
      },
    },
  },
});

Object.assign(operationValueSchemas, {
  toleranceScalarOptions: {
    kind: 'message',
    name: 'ToleranceScalarOptions',
    fields: {
      high: {
        schema: getOperationValueSchema('scalarToleranceLimit'),
        optional: false,
      },
      low: {
        schema: getOperationValueSchema('scalarToleranceLimit'),
        optional: false,
      },
    },
  },
});

Object.assign(operationValueSchemas, {
  embeddedReportFile: {
    kind: 'message',
    name: 'EmbeddedReportFile',
    fields: {
      collectionName: {
        schema: operationScalarSchemas.string,
        optional: false,
      },
      fileName: { schema: operationScalarSchemas.string, optional: false },
    },
  },
});

Object.assign(operationValueSchemas, {
  reportOutputOptions: {
    kind: 'message',
    name: 'ReportOutputOptions',
    requiredOneofs: ['destination'],
    fields: {
      outputType: {
        schema: getOperationValueSchema('reportOutputType'),
        optional: false,
      },
      externalPath: {
        schema: operationScalarSchemas.string,
        optional: true,
        oneof: 'destination',
      },
      embeddedFile: {
        schema: getOperationValueSchema('embeddedReportFile'),
        optional: true,
        oneof: 'destination',
      },
    },
  },
});

Object.assign(operationValueSchemas, {
  reportViewOptions: {
    kind: 'message',
    name: 'ReportViewOptions',
    fields: {
      viewType: {
        schema: getOperationValueSchema('reportViewType'),
        optional: false,
      },
      collectionName: {
        schema: operationScalarSchemas.string,
        optional: false,
      },
      calloutName: { schema: operationScalarSchemas.string, optional: false },
    },
  },
});

Object.assign(operationValueSchemas, {
  projectionOptions: {
    kind: 'message',
    name: 'ProjectionOptions',
    fields: {
      projectionType: {
        schema: operationScalarSchemas.string,
        optional: false,
      },
      ignoreEdgeProjections: {
        schema: operationScalarSchemas.boolean,
        optional: false,
      },
      overrideTargetOffsets: {
        schema: operationScalarSchemas.boolean,
        optional: false,
      },
      overrideTargetOffsetsValue: {
        schema: operationScalarSchemas.number,
        optional: false,
      },
      addExtraMaterialThickness: {
        schema: operationScalarSchemas.boolean,
        optional: false,
      },
      extraMaterialThicknessValue: {
        schema: operationScalarSchemas.number,
        optional: false,
      },
    },
  },
});

Object.assign(operationValueSchemas, {
  pointDeltaReportOptions: {
    kind: 'message',
    name: 'PointDeltaReportOptions',
    fields: {
      coordinateSystem: {
        schema: getOperationValueSchema('coordinateSystemType'),
        optional: false,
      },
      detailsFormat: { schema: operationScalarSchemas.string, optional: false },
      showPointA: { schema: operationScalarSchemas.boolean, optional: false },
      showPointB: { schema: operationScalarSchemas.boolean, optional: false },
      showDelta: { schema: operationScalarSchemas.boolean, optional: false },
      showMagnitude: {
        schema: operationScalarSchemas.boolean,
        optional: false,
      },
      showComponent1: {
        schema: operationScalarSchemas.boolean,
        optional: false,
      },
      showComponent2: {
        schema: operationScalarSchemas.boolean,
        optional: false,
      },
      showComponent3: {
        schema: operationScalarSchemas.boolean,
        optional: false,
      },
      sortPointNames: {
        schema: operationScalarSchemas.boolean,
        optional: false,
      },
      showToleranceFields: {
        schema: operationScalarSchemas.boolean,
        optional: false,
      },
      colorizeInToleranceFields: {
        schema: operationScalarSchemas.boolean,
        optional: false,
      },
    },
  },
});

function registerOperationValueSchema(
  name: string,
  schema: OperationValueSchema,
): void {
  if (operationValueSchemas[name] !== undefined)
    throw new Error(`Duplicate operation value schema: ${name}`);
  operationValueSchemas[name] = schema;
}

registerWaveBOperationValueSchemas(
  registerOperationValueSchema,
  getOperationValueSchema,
  operationScalarSchemas,
);
Object.freeze(operationValueSchemas);

export function getOperationValueSchema(name: string): OperationValueSchema {
  const schema = operationValueSchemas[name];
  if (schema === undefined)
    throw new Error(`Unknown operation value schema: ${name}`);
  return schema;
}

export function repeatedOperationValue(
  item: OperationValueSchema,
): OperationValueSchema {
  return { kind: 'repeated', item };
}

export function listWrapperOperationValue(
  item: OperationValueSchema,
): OperationValueSchema {
  return { kind: 'listWrapper', item };
}

export function requireOperationInput(value: unknown, name: string): unknown {
  if (value === undefined || value === null)
    throw new TypeError(`${name} is required.`);
  return value;
}

export function resolveOperationDefault<T>(
  value: T | undefined | null,
  fallback: T,
  name: string,
): T {
  if (value === null) throw new TypeError(`${name} cannot be null.`);
  return value === undefined ? fallback : value;
}

// Read each entry while the iterator still points to it. A generator may
// yield one object repeatedly, changing its fields between yields.
export function mapOperationList(
  value: unknown,
  convert: (item: unknown, index: number) => unknown,
): unknown[] {
  if (
    typeof value === 'string' ||
    value === null ||
    value === undefined ||
    typeof (value as Iterable<unknown>)[Symbol.iterator] !== 'function'
  ) {
    throw new TypeError(
      'MP collection input must be a finite non-string iterable.',
    );
  }
  return Array.from(value as Iterable<unknown>, convert);
}

export function toWireOperationValue(
  schema: OperationValueSchema,
  value: unknown,
): unknown {
  if (value === null) throw new TypeError('An MP input cannot be null.');
  switch (schema.kind) {
    case 'scalar':
      return validateScalar(schema.type, value);
    case 'enum': {
      if (typeof value !== 'string')
        throw new TypeError('MP choice must be a string value.');
      const index = schema.values.indexOf(value);
      if (index <= 0) throw new RangeError(`Unknown MP choice: ${value}`);
      return index;
    }
    case 'repeated':
      return mapOperationList(value, (item) =>
        toWireOperationValue(schema.item, item),
      );
    case 'listWrapper': {
      const values = toWireOperationValue(
        { kind: 'repeated', item: schema.item },
        value,
      );
      return { values };
    }
    case 'message': {
      if (schema.name === 'DoubleVector6') return toWireDoubleVector6(value);
      if (typeof value !== 'object' || value === null || Array.isArray(value)) {
        throw new TypeError(`${schema.name} must be an object.`);
      }
      const source = value as Readonly<Record<string, unknown>>;
      const result: Record<string, unknown> = {};
      for (const [name, field] of Object.entries(schema.fields)) {
        const fieldValue = source[name];
        if (fieldValue === undefined) {
          if (field.optional) continue;
          throw new TypeError(`${schema.name}.${name} is required.`);
        }
        const wire = toWireOperationValue(field.schema, fieldValue);
        if (field.oneof === undefined) {
          result[name] = wire;
        } else {
          // A oneof member travels as { $case, value }; only one may be set.
          if (result[field.oneof] !== undefined)
            throw exactlyOneOf(schema, field.oneof);
          result[field.oneof] = { $case: name, value: wire };
        }
      }
      for (const oneof of schema.requiredOneofs ?? [])
        if (result[oneof] === undefined) throw exactlyOneOf(schema, oneof);
      validateStructuredValue(schema.name, result);
      return result;
    }
  }
}

// Protobuf strings have lengths. A leading U+FEFF belongs to the name.
// Dropping it can make the returned reference identify a different entity.
export function nameResultCodec<T>(
  codec: {
    encode(message: T): { finish(): Uint8Array };
    decode(input: BinaryReader | Uint8Array): T;
  },
  outputs: MessageFields = { 1: {} },
  diagnostic = 'name-output-invalid',
): OperationCodec<T> {
  // Every operation has exactly one execution message. Its retrievals
  // are repeated and must retain their order across split messages.
  const fields = { ...outputs, 1000: {} };
  return {
    encode: (message) => codec.encode(message),
    decode(bytes) {
      const decoder = new TextDecoder('utf-8', {
        ignoreBOM: true,
        fatal: true,
      });
      try {
        return codec.decode(
          new BinaryReader(mergeMessageFields(bytes, fields), (value) =>
            decoder.decode(value),
          ),
        );
      } catch {
        throw new BriosaProtocolError(diagnostic);
      }
    },
  };
}

export function mapOperationResponse(
  response: Readonly<Record<string, unknown>>,
  outputs: readonly (readonly [
    string,
    OperationValueSchema,
    string?,
    boolean?,
  ])[],
): unknown {
  if (outputs.length === 0) return undefined;
  if (outputs.length === 1) {
    const [name, schema, , optional] = outputs[0]!;
    if (optional === true && response[name] === undefined) return undefined;
    return readOutput(response, name, schema, outputs);
  }
  const result: Record<string, unknown> = {};
  for (const [name, schema, publicName, optional] of outputs) {
    const value =
      optional === true && response[name] === undefined
        ? undefined
        : readOutput(response, name, schema, outputs);
    assignPublicOutput(result, publicName ?? name, value);
  }
  return result;
}

// These outputs retain an explicit Any. All other single object getters
// return a concrete object. Lists and request selectors use separate rules.
const allowsAnyObject = new Set([
  'value',
  'workingFrame',
  'vectorGroupName',
  'autoVectorsNominalName',
  'autoVectorsFitName',
  'projectionPlaneName',
  'collectionObjectName',
]);

// Match the server's Unicode White_Space test. JavaScript trim() differs
// for the next-line character and byte order mark.
export function nonblank(value: string | undefined): boolean {
  return value !== undefined && /\P{White_Space}/u.test(value);
}

function readOutput(
  response: Readonly<Record<string, unknown>>,
  name: string,
  schema: OperationValueSchema,
  outputs: readonly (readonly [string, ...unknown[]])[],
): unknown {
  const result = fromWireOperationValue(
    schema,
    requireOutput(response[name], name),
  );
  if (schema.kind !== 'message') return result;

  if (schema.name === 'CollectionObjectName') {
    const reference = result as CollectionObjectName;
    if (
      !nonblank(reference.collectionName) ||
      !nonblank(reference.objectName) ||
      (reference.objectType === 'any' && !allowsAnyObject.has(name))
    )
      throw new BriosaProtocolError('object-reference-incomplete');
  } else if (
    schema.name === 'CurrentTrappingStatus' ||
    schema.name === 'CollectionItemName'
  ) {
    // Construct checks the selected encoding and its sole row together.
    if (name === 'resultingTcpFixtureItem') return result;
    let item: CollectionItemName | undefined;
    if (schema.name === 'CurrentTrappingStatus') {
      const status = result as CurrentTrappingStatus;
      if (status.instrument === undefined)
        throw new BriosaProtocolError(
          'required-domain-field-missing:instrument',
        );
      item = status.focusedItem;
    } else {
      item = result as CollectionItemName;
    }
    if (
      item?.itemType === undefined ||
      !nonblank(item.collectionName) ||
      !nonblank(item.itemName)
    )
      throw new BriosaProtocolError('item-reference-incomplete');
  } else {
    return result;
  }

  // The common call path has already notified the completion observer.
  const execution = response.execution as WireMpExecutionDetails | undefined;
  // Wire labels include the numbered pipe and dotted status paths.
  const expected = new Set(
    schema.name === 'CurrentTrappingStatus'
      ? ['status.active', 'status.focused_item', 'status.instrument']
      : outputs.map(([key]) =>
          key.replace(/[A-Z0-9]/g, (letter) => '_' + letter.toLowerCase()),
        ),
  );
  const rows =
    execution === undefined ? [] : mapMpExecution(execution).outputRetrievals;
  if (
    rows.length !== expected.size ||
    rows.some(
      (row) =>
        row.state !== 'retrieved' ||
        row.diagnosticCode !== null ||
        !expected.delete(row.fieldName),
    )
  )
    throw new BriosaProtocolError('name-retrieval-invalid');
  return result;
}

function assignPublicOutput(
  target: Record<string, unknown>,
  path: string,
  value: unknown,
): void {
  const parts = path.split('.');
  let current = target;
  for (const part of parts.slice(0, -1)) {
    const existing = current[part];
    if (existing === undefined) {
      const nested: Record<string, unknown> = {};
      current[part] = nested;
      current = nested;
      continue;
    }
    if (
      typeof existing !== 'object' ||
      existing === null ||
      Array.isArray(existing)
    )
      throw new BriosaProtocolError('operation-output-shape-drift');
    current = existing as Record<string, unknown>;
  }
  const leaf = parts.at(-1);
  if (leaf === undefined)
    throw new BriosaProtocolError('operation-output-shape-drift');
  current[leaf] = value;
}

function fromWireOperationValue(
  schema: OperationValueSchema,
  value: unknown,
): unknown {
  switch (schema.kind) {
    case 'scalar':
      try {
        return validateScalar(schema.type, value);
      } catch (cause) {
        throw new BriosaProtocolError('invalid-scalar-value', { cause });
      }
    case 'enum': {
      if (!Number.isInteger(value) || typeof value !== 'number' || value <= 0) {
        throw new BriosaProtocolError('unknown-enum-value');
      }
      const mapped = schema.values[value];
      if (mapped === null || mapped === undefined)
        throw new BriosaProtocolError('unknown-enum-value');
      return mapped;
    }
    case 'repeated':
      if (!Array.isArray(value))
        throw new BriosaProtocolError('operation-output-shape-drift');
      return value.map((item) => fromWireOperationValue(schema.item, item));
    case 'listWrapper': {
      if (typeof value !== 'object' || value === null || Array.isArray(value))
        throw new BriosaProtocolError('operation-output-shape-drift');
      const values = (value as Readonly<Record<string, unknown>>).values;
      if (!Array.isArray(values))
        throw new BriosaProtocolError('operation-output-shape-drift');
      return values.map((item) => fromWireOperationValue(schema.item, item));
    }
    case 'message': {
      if (schema.name === 'DoubleVector6') return fromWireDoubleVector6(value);
      if (typeof value !== 'object' || value === null || Array.isArray(value)) {
        throw new BriosaProtocolError('operation-output-shape-drift');
      }
      const source = value as Readonly<Record<string, unknown>>;
      const result: Record<string, unknown> = {};
      for (const [name, field] of Object.entries(schema.fields)) {
        const fieldValue =
          field.oneof === undefined
            ? source[name]
            : oneofMember(source[field.oneof], name);
        if (fieldValue === undefined) {
          if (field.optional) continue;
          throw new BriosaProtocolError(
            `required-domain-field-missing:${name}`,
          );
        }
        result[name] = fromWireOperationValue(field.schema, fieldValue);
      }
      for (const oneof of schema.requiredOneofs ?? [])
        if (source[oneof] === undefined)
          throw new BriosaProtocolError(
            `required-domain-field-missing:${oneof}`,
          );
      try {
        validateStructuredValue(schema.name, result);
      } catch (cause) {
        throw new BriosaProtocolError('invalid-domain-value', { cause });
      }
      return result;
    }
  }
}

// The public DoubleVector6 is a tuple of exactly six numbers; the protocol
// carries it as a message with one repeated field.
function toWireDoubleVector6(value: unknown): unknown {
  if (!Array.isArray(value))
    throw new TypeError('DoubleVector6 must be an array of six numbers.');
  if (value.length !== 6)
    throw new RangeError('DoubleVector6 must contain exactly 6 values.');
  return {
    // Array.map skips holes. The encoder reads all six positions.
    values: Array.from({ length: 6 }, (_, i) =>
      validateScalar('number', value[i]),
    ),
  };
}

function fromWireDoubleVector6(value: unknown): readonly number[] {
  if (typeof value !== 'object' || value === null || Array.isArray(value))
    throw new BriosaProtocolError('operation-output-shape-drift');
  const values = (value as Readonly<Record<string, unknown>>).values;
  if (!Array.isArray(values))
    throw new BriosaProtocolError('operation-output-shape-drift');
  if (values.length !== 6)
    throw new BriosaProtocolError('invalid-domain-value');
  return values.map(
    (item: unknown) =>
      fromWireOperationValue(operationScalarSchemas.number, item) as number,
  );
}

function validateScalar(
  type: Extract<OperationValueSchema, { kind: 'scalar' }>['type'],
  value: unknown,
): unknown {
  if (type === 'bigint') {
    if (typeof value !== 'bigint')
      throw new TypeError('MP 64-bit integer must be a bigint.');
    return value;
  }
  if (type === 'boolean' || type === 'string') {
    if (typeof value !== type)
      throw new TypeError(`MP value must be a ${type}.`);
    return value;
  }
  if (typeof value !== 'number' || !Number.isFinite(value))
    throw new TypeError('MP numeric value must be finite.');
  if (
    (type === 'integer' || type === 'unsignedInteger') &&
    !Number.isInteger(value)
  )
    throw new TypeError('MP integer value must be integral.');
  if (type === 'integer' && (value < -(2 ** 31) || value >= 2 ** 31))
    throw new RangeError('MP integer must fit in a signed 32-bit field.');
  if (type === 'unsignedInteger' && (value < 0 || value >= 2 ** 32))
    throw new RangeError('MP integer must fit in an unsigned 32-bit field.');
  return value;
}

function validateStructuredValue(
  name: string,
  value: Readonly<Record<string, unknown>>,
): void {
  if (
    name === 'Transform' &&
    (value.values as readonly unknown[]).length !== 16
  ) {
    throw new RangeError('Transform.values must contain exactly 16 values.');
  }
  if (name === 'Color') {
    for (const channel of ['red', 'green', 'blue'] as const) {
      const current = value[channel] as number;
      if (current > 255)
        throw new RangeError('Color channels must be in 0..255.');
    }
  }
}

function exactlyOneOf(
  schema: Extract<OperationValueSchema, { kind: 'message' }>,
  oneof: string,
): TypeError {
  const members = Object.entries(schema.fields)
    .filter(([, field]) => field.oneof === oneof)
    .map(([name]) => name);
  return new TypeError(
    `${schema.name} needs exactly one ${oneof}: ${members.join(' or ')}.`,
  );
}

function oneofMember(value: unknown, name: string): unknown {
  if (typeof value !== 'object' || value === null) return undefined;
  const member = value as {
    readonly $case?: unknown;
    readonly value?: unknown;
  };
  return member.$case === name ? member.value : undefined;
}

function requireOutput(value: unknown, name: string): unknown {
  if (value === undefined)
    throw new BriosaProtocolError(`required-output-missing:${name}`);
  return value;
}
