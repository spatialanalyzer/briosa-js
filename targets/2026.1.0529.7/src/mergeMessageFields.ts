import { BinaryReader, BinaryWriter, WireType } from '@bufbuild/protobuf/wire';

import { MpExecutionDetails } from './generated/protocol/briosa/operation_outcomes.js';

// ts-proto replaces earlier occurrences of a singular message field. Protobuf
// instead merges them, which equals reading their contents as one message:
// scalars and strings keep their last value and list entries append in wire
// order. The helpers here merge the parts before a generated decoder runs.

/** The functions that ts-proto generates for every message. */
export interface MessageCodec<T> {
  encode(message: T): { finish(): Uint8Array };
  decode(input: BinaryReader | Uint8Array): T;
  fromPartial(object: never): T;
}

/** Nested messages and packed double lists by field number. */
export interface MessageShape {
  readonly packedDoubles?: ReadonlySet<number>;
  readonly [number: number]: {
    readonly repeated: boolean;
    readonly fields: MessageShape;
  };
}

const shapes = new WeakMap<object, MessageShape>();

// MP results nest messages at most two levels deep. A much deeper shape is
// probably recursive, so it is refused instead of explored without end.
const maximumNesting = 8;

type Wrap = (value: object) => object;
type Select = (message: unknown) => Readonly<Record<string, unknown>>;

/**
 * Probe the generated encoder once per result type. An empty message
 * produces one empty length-delimited field. A repeated double has its
 * own fixed-width encoding. These rules cover the MP result types in
 * this target, which have no maps or oneof fields.
 */
export function messageShape(codec: MessageCodec<unknown>): MessageShape {
  let shape = shapes.get(codec);
  if (shape === undefined) {
    shape = findMessageFields(codec, (value) => value, readObject, 0);
    shapes.set(codec, shape);
  }
  return shape;
}

function readObject(value: unknown): Readonly<Record<string, unknown>> {
  return value as Readonly<Record<string, unknown>>;
}

function findMessageFields(
  codec: MessageCodec<unknown>,
  wrap: Wrap,
  select: Select,
  depth: number,
): MessageShape {
  if (depth > maximumNesting)
    throw new Error('Protobuf message nesting is too deep to merge.');
  const shape: Record<number, MessageShape[number]> = {};
  const packedDoubles = new Set<number>();
  const base = select(codec.fromPartial(wrap({}) as never));
  for (const [name, initial] of Object.entries(base)) {
    const repeated = Array.isArray(initial);
    if (!repeated && initial !== undefined) continue;
    const put = (value: unknown) =>
      wrap({ [name]: repeated ? [value] : value });
    const number = encodedField(codec, put({}), depth, 'message');
    if (number === undefined) {
      // Of the repeated scalars here, only a double encodes 1.25 as
      // exactly those eight bytes inside a length-delimited field.
      if (repeated) {
        const packed = encodedField(codec, put(1.25), depth, 'double');
        if (packed !== undefined) packedDoubles.add(packed);
      }
      continue;
    }
    const child: Select = (message) => {
      const value = select(message)[name];
      return readObject(repeated ? (value as readonly unknown[])[0] : value);
    };
    shape[number] = {
      repeated,
      fields: findMessageFields(codec, put, child, depth + 1),
    };
  }
  return packedDoubles.size === 0 ? shape : { ...shape, packedDoubles };
}

// Peel off one enclosing field at each level before checking the probe.
function encodedField(
  codec: MessageCodec<unknown>,
  object: object,
  depth: number,
  kind: 'message' | 'double',
): number | undefined {
  let bytes: Uint8Array;
  try {
    bytes = codec.encode(codec.fromPartial(object as never)).finish();
  } catch {
    return undefined;
  }
  for (let level = 0; ; level += 1) {
    const reader = new BinaryReader(bytes);
    if (reader.len === 0) return undefined;
    const [number, wire] = reader.tag();
    if (wire !== WireType.LengthDelimited) return undefined;
    bytes = reader.bytes();
    if (reader.pos !== reader.len) return undefined;
    if (level === depth) {
      const matches =
        kind === 'message'
          ? bytes.length === 0
          : bytes.length === 8 && new BinaryReader(bytes).double() === 1.25;
      return matches ? number : undefined;
    }
  }
}

/**
 * Decodes a message after merging its split singular messages at every
 * depth. Strings are read with the given decoder.
 */
export function decodeMessage<T>(
  codec: MessageCodec<T>,
  bytes: Uint8Array,
  decodeUtf8: (bytes: Uint8Array) => string,
  lenient = false,
): T {
  const merged = mergeMessages(bytes, messageShape(codec), lenient);
  return codec.decode(new BinaryReader(merged, decodeUtf8));
}

interface Occurrence {
  readonly start: number;
  readonly end: number;
  readonly number: number;
  readonly repeated: boolean;
  readonly value: Uint8Array;
}

/**
 * Merges the parts of each singular message field, at every depth, and keeps
 * list elements apart and in order. Each part and each list element must be
 * a complete message on its own, so malformed content cannot borrow bytes
 * from the next part or element. Returns the input itself when nothing is
 * split.
 *
 * When `lenient`, a top level that cannot be read is left to the generated
 * decoder, as long as nothing has been merged before it. That decoder stops
 * at a zero or end-group tag and skips field number 0.
 */
export function mergeMessages(
  bytes: Uint8Array,
  shape: MessageShape,
  lenient = false,
): Uint8Array {
  const reader = new BinaryReader(bytes);
  const found: Occurrence[] = [];
  const singular = new Set<number>();
  let changed = false;
  while (reader.pos < reader.len) {
    const start = reader.pos;
    let next: ReturnType<typeof readMessageField>;
    try {
      next = readMessageField(reader, shape);
    } catch (error) {
      if (lenient && !changed) return bytes;
      throw error;
    }
    if (next === undefined) continue;
    const [number, field, content] = next;
    if (field === 'doubles') {
      if (content.length % 8 !== 0)
        throw new Error('Incomplete double in a packed field.');
      continue;
    }
    const value = mergeMessages(content, field.fields);
    // Unchanged list entries stay in the raw spans copied below.
    if (field.repeated && value === content) continue;
    if (value !== content) changed = true;
    if (!field.repeated) {
      if (singular.has(number)) changed = true;
      singular.add(number);
    }
    const { repeated } = field;
    found.push({ start, end: reader.pos, number, repeated, value });
  }
  if (!changed) return bytes;

  // Lists stay in place. The parts of each singular message move to the end,
  // where they are joined into one message and merged in turn.
  const writer = new BinaryWriter();
  const parts = new Map<number, Uint8Array[]>();
  let copied = 0;
  for (const { start, end, number, repeated, value } of found) {
    writer.raw(bytes.subarray(copied, start));
    copied = end;
    if (repeated) {
      writer.tag(number, WireType.LengthDelimited).bytes(value);
      continue;
    }
    const previous = parts.get(number);
    if (previous === undefined) parts.set(number, [value]);
    else previous.push(value);
  }
  writer.raw(bytes.subarray(copied));
  for (const [number, values] of parts) {
    const value =
      values.length === 1
        ? values[0]!
        : mergeMessages(Buffer.concat(values), shape[number]!.fields);
    writer.tag(number, WireType.LengthDelimited).bytes(value);
  }
  return writer.finish();
}

// Return fields that require a boundary check before generated decoding.
function readMessageField(
  reader: BinaryReader,
  shape: MessageShape,
): readonly [number, MessageShape[number] | 'doubles', Uint8Array] | undefined {
  const [number, wire] = reader.tag();
  if (wire === WireType.LengthDelimited && shape.packedDoubles?.has(number))
    return [number, 'doubles', reader.bytes()];
  const field = wire === WireType.LengthDelimited ? shape[number] : undefined;
  if (field === undefined) {
    reader.skip(wire, number);
    return undefined;
  }
  return [number, field, reader.bytes()];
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
  if (parts < 2) return bytes;
  const execution = {
    repeated: false,
    fields: messageShape(MpExecutionDetails),
  };
  return mergeMessages(bytes, { [field]: execution });
}
