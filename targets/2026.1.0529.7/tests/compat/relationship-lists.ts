// Compile the public input types with exactOptionalPropertyTypes on and off.
import {
  extractGeometryFromPointClouds,
  makeNewSaReport,
  setRelationshipAssociatedData,
  type BriosaClient,
  type ExtractGeometryFromPointCloudsInput,
  type MakeNewSaReportInput,
  type SetRelationshipAssociatedDataInput,
} from '../../src/index.js';

declare const client: BriosaClient;
declare const full: Required<SetRelationshipAssociatedDataInput>;
const { relationshipName, pointGroups } = full;
const update: SetRelationshipAssociatedDataInput = {
  relationshipName,
  pointGroups,
};
void setRelationshipAssociatedData(client, full);
void setRelationshipAssociatedData(client, update);
void setRelationshipAssociatedData(client, {
  relationshipName,
  individualPoints: undefined,
  pointGroups: undefined,
  pointClouds: undefined,
  objects: undefined,
});
// @ts-expect-error A relationship name is still required.
void setRelationshipAssociatedData(client, { pointGroups });
void setRelationshipAssociatedData(client, {
  relationshipName,
  // @ts-expect-error Omission does not allow null.
  pointGroups: null,
});

declare const report: Required<MakeNewSaReportInput>;
const { newSaReportName } = report;
const blank: MakeNewSaReportInput = { newSaReportName };
void makeNewSaReport(client, report);
void makeNewSaReport(client, blank);
void makeNewSaReport(client, { newSaReportName, saReportTemplate: undefined });
// @ts-expect-error A report name is still required.
void makeNewSaReport(client, {});
// @ts-expect-error The template cannot be null.
void makeNewSaReport(client, { newSaReportName, saReportTemplate: null });

declare const extraction: Required<ExtractGeometryFromPointCloudsInput>;
const { cloudName, seedPoints, geometryType } = extraction;
const unbounded: ExtractGeometryFromPointCloudsInput = {
  relationshipName,
  cloudName,
  seedPoints,
  geometryType,
};
void extractGeometryFromPointClouds(client, extraction);
void extractGeometryFromPointClouds(client, unbounded);
void extractGeometryFromPointClouds(client, {
  ...unbounded,
  boundingPoints: undefined,
});
void extractGeometryFromPointClouds(client, {
  ...unbounded,
  // @ts-expect-error The bounds cannot be null.
  boundingPoints: null,
});
// @ts-expect-error Seed points are still required.
void extractGeometryFromPointClouds(client, {
  relationshipName,
  cloudName,
  geometryType,
});
// @ts-expect-error Geometry type is still required.
void extractGeometryFromPointClouds(client, {
  relationshipName,
  cloudName,
  seedPoints,
});
