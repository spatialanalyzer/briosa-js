// Compile the public input types with exactOptionalPropertyTypes on and off.
import {
  extractGeometryFromPointClouds,
  getRelationshipAssociatedData,
  getRelationshipAssociatedDataWithOutputs,
  type BriosaCallOptions,
  type CollectionItemName,
  type OutputRetrievalDetails,
  type RelationshipAssociatedData,
  type RelationshipAssociatedDataWithOutputs,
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

// A 0.5.x wrapper and a strict test double still implement the whole function.
type StrictRead = (
  client: BriosaClient,
  input: { readonly relationshipName: CollectionItemName },
  options?: BriosaCallOptions,
) => Promise<RelationshipAssociatedData>;
const wrapper: StrictRead = getRelationshipAssociatedData;
declare const strictDouble: StrictRead;
const double: typeof getRelationshipAssociatedData = strictDouble;
declare const options: BriosaCallOptions;
const readInput = { relationshipName };
void wrapper(client, readInput, options);
void double(client, readInput);
const strict: Promise<RelationshipAssociatedData> =
  getRelationshipAssociatedData(
    client,
    { ...readInput, allowPartialResults: false },
    options,
  );
void strict;
void getRelationshipAssociatedData(client, {
  ...readInput,
  allowPartialResults: undefined,
});
const opted: Promise<RelationshipAssociatedDataWithOutputs> =
  getRelationshipAssociatedDataWithOutputs(
    client,
    { ...readInput, allowPartialResults: true },
    {
      signal: new AbortController().signal,
      onMpCompletion: (completion) => completion.mpResultCode,
    },
  );
void opted.then((result) => {
  const rows: readonly OutputRetrievalDetails[] = result.outputRetrievals;
  void rows;
  // @ts-expect-error Refused groups are unavailable, not an empty array.
  return result.pointGroups.length;
});
void getRelationshipAssociatedData(client, {
  ...readInput,
  // @ts-expect-error Existing reads can only request complete results.
  allowPartialResults: true,
});
// @ts-expect-error An ordinary input cannot opt in.
void getRelationshipAssociatedDataWithOutputs(client, readInput, options);
void getRelationshipAssociatedDataWithOutputs(client, {
  ...readInput,
  // @ts-expect-error The opted-in API requires literal true.
  allowPartialResults: false,
});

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
