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

/** Nested messages and packed numeric lists by field number. */
export interface MessageShape {
  readonly packedDoubles?: ReadonlySet<number>;
  readonly packedVarints?: ReadonlySet<number>;
  readonly [number: number]: {
    readonly repeated: boolean;
    /** A message case of a oneof. */
    readonly oneof?: true;
    readonly fields: MessageShape;
  };
}

const shapes = new WeakMap<object, MessageShape>();

// MP results nest messages at most two levels deep. A much deeper shape is
// probably recursive, so it is refused instead of explored without end.
const maximumNesting = 8;

// fromPartial sets a oneof only from a case that it names, and the generated
// functions do not list the names. These are the message cases of the oneofs
// in the replies that this client reads: the host shutdown limit.
const oneofMessageCases: ReadonlyMap<string, readonly string[]> = new Map([
  ['limit', ['unbounded']],
]);

type Wrap = (value: object) => object;
type Select = (message: unknown) => Readonly<Record<string, unknown>>;

/**
 * Probe the generated encoder once per message type. An empty message
 * produces one empty length-delimited field. A repeated double has its
 * own fixed-width encoding. These rules cover the replies that this
 * client reads, which have no maps. A oneof is found only through a
 * case listed in oneofMessageCases.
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
  const packedVarints = new Set<number>();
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
        else {
          // An enum list encodes 150 as a two-byte varint. A string
          // list cannot produce the same bytes from this value.
          const flag = encodedField(codec, put(150), depth, 'varint');
          if (flag !== undefined) packedVarints.add(flag);
        }
      } else {
        for (const $case of oneofMessageCases.get(name) ?? []) {
          const putCase = (value: unknown) =>
            wrap({ [name]: { $case, value } });
          const caseNumber = encodedField(codec, putCase({}), depth, 'message');
          if (caseNumber === undefined) continue;
          const caseValue: Select = (message) =>
            readObject((select(message)[name] as { value: unknown }).value);
          const fields = findMessageFields(
            codec,
            putCase,
            caseValue,
            depth + 1,
          );
          // A case stays where it occurs, which merges a case without
          // fields exactly. A case with fields would need its parts merged.
          if (Object.keys(fields).length !== 0)
            throw new Error('A oneof message case with fields cannot merge.');
          shape[caseNumber] = { repeated: false, oneof: true, fields };
        }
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
  return {
    ...shape,
    ...(packedDoubles.size ? { packedDoubles } : {}),
    ...(packedVarints.size ? { packedVarints } : {}),
  };
}

// Peel off one enclosing field at each level before checking the probe.
function encodedField(
  codec: MessageCodec<unknown>,
  object: object,
  depth: number,
  kind: 'message' | 'double' | 'varint',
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
          : kind === 'varint'
            ? bytes.length === 2 && bytes[0] === 0x96 && bytes[1] === 0x01
            : bytes.length === 8 && new BinaryReader(bytes).double() === 1.25;
      return matches ? number : undefined;
    }
  }
}

// A leading U+FEFF belongs to the string. The default reader drops it.
const keepByteOrderMark = new TextDecoder('utf-8', { ignoreBOM: true });

/** Reads a string with any leading U+FEFF, which the default reader drops. */
export function decodeUtf8KeepingByteOrderMark(bytes: Uint8Array): string {
  return keepByteOrderMark.decode(bytes);
}

/**
 * Decodes a message after merging its split singular messages at every
 * depth. Strings are read with the given decoder.
 */
export function decodeMessage<T>(
  codec: MessageCodec<T>,
  bytes: Uint8Array,
  decodeUtf8: (bytes: Uint8Array) => string,
  allowZeroTerminator = false,
): T {
  const merged = mergeMessages(bytes, messageShape(codec), allowZeroTerminator);
  return codec.decode(new BinaryReader(merged, decodeUtf8));
}

interface Occurrence {
  readonly start: number;
  readonly end: number;
  readonly number: number;
  readonly inPlace: boolean;
  readonly value: Uint8Array;
}

/**
 * Merges the parts of each singular message field, at every depth, and keeps
 * list elements and oneof cases apart and in order. A later oneof case
 * therefore still replaces an earlier one. Each part, list element and case
 * must be a complete message on its own, so malformed content cannot borrow
 * bytes from the next one. An unsplit message is returned unchanged
 * unless the caller allows a zero terminator and the reader encounters one.
 * In that case, return only the checked prefix before the terminator.
 */
export function mergeMessages(
  bytes: Uint8Array,
  shape: MessageShape,
  allowZeroTerminator = false,
): Uint8Array {
  const reader = new BinaryReader(bytes);
  const found: Occurrence[] = [];
  const singular = new Set<number>();
  let changed = false;
  while (reader.pos < reader.len) {
    const start = reader.pos;
    if (allowZeroTerminator && !changed && bytes[start] === 0)
      return bytes.subarray(0, start);
    const next = readMessageField(reader, shape);
    if (next === undefined) continue;
    const [number, field, content] = next;
    if (field === 'doubles') {
      if (content.length % 8 !== 0)
        throw new Error('Incomplete double in a packed field.');
      continue;
    }
    if (field === 'varints') {
      const flags = new BinaryReader(content);
      while (flags.pos < flags.len) flags.int32();
      continue;
    }
    const value = mergeMessages(content, field.fields);
    const inPlace = field.repeated || field.oneof === true;
    // Unchanged list entries and cases stay in the raw spans copied below.
    if (inPlace && value === content) continue;
    if (value !== content) changed = true;
    if (!inPlace) {
      if (singular.has(number)) changed = true;
      singular.add(number);
    }
    found.push({ start, end: reader.pos, number, inPlace, value });
  }
  if (!changed) return bytes;

  // Lists and cases stay in place. The parts of each singular message move to
  // the end, where they are joined into one message and merged in turn.
  const writer = new BinaryWriter();
  const parts = new Map<number, Uint8Array[]>();
  let copied = 0;
  for (const { start, end, number, inPlace, value } of found) {
    writer.raw(bytes.subarray(copied, start));
    copied = end;
    if (inPlace) {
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
):
  | readonly [number, MessageShape[number] | 'doubles' | 'varints', Uint8Array]
  | undefined {
  const [number, wire] = reader.tag();
  if (wire === WireType.LengthDelimited && shape.packedDoubles?.has(number))
    return [number, 'doubles', reader.bytes()];
  if (wire === WireType.LengthDelimited && shape.packedVarints?.has(number))
    return [number, 'varints', reader.bytes()];
  const field = wire === WireType.LengthDelimited ? shape[number] : undefined;
  if (field === undefined) {
    reader.skip(wire, number);
    return undefined;
  }
  return [number, field, reader.bytes()];
}

/**
 * Decodes a typed error trailer. Its generated decoder reads the top level
 * up to a zero tag or an end group and skips unknown fields, so a trailer
 * without split messages is decoded as it is. Each nested message must still
 * be complete. Once a singular message repeats, or a nested one holds parts,
 * the whole trailer is merged and checked, including fields after the last
 * part. Strings keep a leading U+FEFF.
 */
export function decodeTrailerMessage<T>(
  codec: MessageCodec<T>,
  bytes: Uint8Array,
): T {
  const shape = messageShape(codec);
  const merged = trailerHasParts(bytes, shape)
    ? mergeMessages(bytes, shape)
    : bytes;
  return codec.decode(new BinaryReader(merged, decodeUtf8KeepingByteOrderMark));
}

function trailerHasParts(bytes: Uint8Array, shape: MessageShape): boolean {
  const reader = new BinaryReader(bytes);
  const singular = new Set<number>();
  while (reader.pos < reader.len) {
    const tag = reader.uint32();
    const number = tag >>> 3;
    const wire: WireType = tag & 7;
    if (tag === 0 || wire === WireType.EndGroup) return false;
    const field = wire === WireType.LengthDelimited ? shape[number] : undefined;
    if (field === undefined) {
      reader.skip(wire);
      continue;
    }
    const content = reader.bytes();
    if (mergeMessages(content, field.fields) !== content) return true;
    if (field.repeated || field.oneof === true) continue;
    if (singular.has(number)) return true;
    singular.add(number);
  }
  return false;
}

/**
 * Find a split execution (1000) in a result whose codec is not a generated
 * message codec. Leave the original decoder in charge until the second
 * occurrence. From then on check the entire reply, including any fields
 * after the last part.
 */
export function mergeSplitExecution(bytes: Uint8Array): Uint8Array {
  const field = 1000;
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
