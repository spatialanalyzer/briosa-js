import { BinaryReader, BinaryWriter, WireType } from '@bufbuild/protobuf/wire';

// ts-proto replaces earlier occurrences of singular messages. Protobuf
// instead merges their contents. Only the listed fields are singular
// messages. In particular, strings and repeated entries are never joined.
export interface MessageFields {
  readonly [number: number]: MessageFields;
}

function checkFragment(fragment: Uint8Array, execution: boolean): void {
  const input = new BinaryReader(fragment);
  while (input.pos < input.len) {
    const [key, type] = input.tag();
    // Each output_retrievals entry is a separate message. Check its own
    // boundary before joining execution parts, without joining the rows.
    if (execution && key === 3 && type === WireType.LengthDelimited) {
      checkFragment(input.bytes(), false);
    } else {
      input.skip(type, key);
    }
  }
}

export function mergeMessageFields(
  bytes: Uint8Array,
  fields: MessageFields,
  executionField?: 6 | 1000,
): Uint8Array {
  const reader = new BinaryReader(bytes);
  const parts = new Map<number, Uint8Array[]>();
  const other = new BinaryWriter();
  let changed = false;
  let start = 0;
  while (reader.pos < reader.len) {
    const offset = reader.pos;
    const [number, wire] = reader.tag();
    if (wire !== WireType.LengthDelimited || fields[number] === undefined) {
      reader.skip(wire, number);
      continue;
    }
    if (offset > start) other.raw(bytes.subarray(start, offset));
    const value = reader.bytes();
    start = reader.pos;
    const previous = parts.get(number);
    if (previous === undefined) parts.set(number, [value]);
    else {
      previous.push(value);
      changed = true;
    }
  }

  if (start < bytes.length) other.raw(bytes.subarray(start));
  for (const [number, values] of parts) {
    const children = fields[number]!;
    const first = values[0]!;
    let value = first;
    if (values.length > 1) {
      // A truncated field must never borrow bytes from the next occurrence.
      for (const fragment of values) {
        checkFragment(fragment, number === executionField);
      }
      value = Buffer.concat(values);
    }
    if (Object.keys(children).length > 0)
      value = mergeMessageFields(value, children);
    if (value !== first) changed = true;
    other.tag(number, WireType.LengthDelimited).bytes(value);
  }
  return changed ? other.finish() : bytes;
}

/**
 * Find a split mp_execution (error) or execution (result). Leave the
 * original decoder in charge until the second occurrence. From then on
 * check the entire reply, including any fields after the last part.
 */
export function mergeSplitExecution(
  bytes: Uint8Array,
  field: 6 | 1000,
): Uint8Array {
  const reader = new BinaryReader(bytes);
  let parts = 0;
  try {
    while (reader.pos < reader.len) {
      const [number, wire] = reader.tag();
      if (number === field && wire === WireType.LengthDelimited) {
        parts += 1;
        if (parts === 2) break;
      }
      reader.skip(wire, number);
    }
  } catch {
    return bytes;
  }
  return parts === 2
    ? mergeMessageFields(bytes, { [field]: {} }, field)
    : bytes;
}
