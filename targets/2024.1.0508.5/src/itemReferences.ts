import {
  getOperationValueSchema,
  mapOperationList,
  requireOperationInput,
  toWireOperationValue,
} from './operationProtocol.js';

// SpatialAnalyzer addresses TCP fixtures, relationships, reports, charts,
// events, dimensions, scale bars and calibration appliance nodes as items. The
// protocol keeps the older object fields for existing callers. This client
// neither sends them nor converts between the two type enums, whose numbers
// differ.

const itemReference = getOperationValueSchema('collectionItemName');

// The item type is optional, so a reference that mixes both shapes would
// otherwise lose its object type and select any item with that name.
function refuseObjectShape(value: unknown, name: string): void {
  if (
    typeof value === 'object' &&
    value !== null &&
    ('objectName' in value || 'objectType' in value)
  )
    throw new TypeError(
      `${name} must be a CollectionItemName. Use itemName and itemType instead of objectName and objectType.`,
    );
}

/** Builds the item reference of a required input. */
export function toWireItemReference(value: unknown, name: string): unknown {
  const reference = requireOperationInput(value, name);
  refuseObjectShape(reference, name);
  return toWireOperationValue(itemReference, reference);
}

/** Builds the item references of a required list, in the caller's order. */
export function toWireItemReferences(value: unknown, name: string): unknown {
  return mapOperationList(requireOperationInput(value, name), (entry, index) =>
    toWireItemReference(entry, `${name}[${index}]`),
  );
}
