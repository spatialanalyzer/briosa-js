import { BinaryReader, BinaryWriter, WireType } from '@bufbuild/protobuf/wire';

// ts-proto replaces earlier occurrences of singular messages. Protobuf
// instead merges their contents. Only the listed fields are singular
// messages. In particular, strings and repeated entries are never joined.
export interface MessageFields {
  readonly [number: number]: MessageFields;
}

export function mergeMessageFields(
  bytes: Uint8Array,
  fields: MessageFields,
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
        const input = new BinaryReader(fragment);
        while (input.pos < input.len) {
          const [key, type] = input.tag();
          input.skip(type, key);
        }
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
 * Merges the parts of one singular message field when a message splits it.
 * Any other message is returned as it is, byte for byte, including one whose
 * top level does not parse: its decoder then reads it as before. Each part
 * of a split field must be complete on its own.
 */
export function mergeSplitMessageField(
  bytes: Uint8Array,
  field: number,
): Uint8Array {
  const reader = new BinaryReader(bytes);
  let parts = 0;
  try {
    while (reader.pos < reader.len) {
      const [number, wire] = reader.tag();
      reader.skip(wire, number);
      if (number === field && wire === WireType.LengthDelimited) parts += 1;
    }
  } catch {
    return bytes;
  }
  return parts > 1 ? mergeMessageFields(bytes, { [field]: {} }) : bytes;
}
