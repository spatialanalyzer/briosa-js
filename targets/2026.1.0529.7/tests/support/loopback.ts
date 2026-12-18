/* eslint-disable @typescript-eslint/require-await -- Async test doubles implement the launcher contract. */

// The client over its real gRPC transport. An in-process loopback server
// records each request's bytes and answers with chosen bytes, so the tests see
// what is on the wire, not what a codec of this package makes of it.

import assert from 'node:assert/strict';

import {
  Server,
  ServerCredentials,
  type sendUnaryData,
  type ServerUnaryCall,
} from '@grpc/grpc-js';

import { BriosaClientImplementation } from '../../src/client.js';
import {
  DiscoveryServiceService,
  type GetServerInfoResponse,
  type ListCapabilitiesResponse,
} from '../../src/generated/protocol/briosa/discovery.js';
import {
  SpatialAnalyzerLifecycleService,
  SpatialAnalyzerSdkLifecycleService,
} from '../../src/generated/protocol/briosa/lifecycle.js';
import type { BriosaClient } from '../../src/index.js';
import type { OwnedServer, ServerLauncher } from '../../src/serverLauncher.js';
import { ScriptedTransport, defaultCapabilities } from './fakes.js';

export interface ReceivedCall {
  readonly rpc: string;
  readonly request: Buffer;
}
export type Responder = (
  call: ReceivedCall,
  answer: sendUnaryData<Buffer>,
) => void;

/** The fields of one message, read without any protobuf code. */
export function topLevelFields(message: Buffer): Map<number, Buffer[]> {
  const fields = new Map<number, Buffer[]>();
  let at = 0;
  const varint = (): number => {
    let value = 0;
    for (let shift = 0; ; shift += 7) {
      const byte = message.readUInt8(at++);
      value += (byte & 0x7f) * 2 ** shift;
      if (byte < 0x80) return value;
    }
  };
  while (at < message.length) {
    const tag = varint();
    const wireType = tag & 7;
    let start = at;
    if (wireType === 0) varint();
    else if (wireType === 1) at += 8;
    else {
      assert.equal(wireType, 2);
      const length = varint();
      start = at;
      at += length;
    }
    const values = fields.get(tag >>> 3) ?? [];
    fields.set(tag >>> 3, [...values, message.subarray(start, at)]);
  }
  return fields;
}

export class Loopback {
  /** Every MP call the server received, in order. */
  readonly calls: ReceivedCall[] = [];
  readonly controlCalls: string[] = [];
  respond: Responder;
  /** The compatibility revision the server reports. */
  revision = 1;
  readonly #defaultRespond: Responder;
  readonly #server = new Server();
  // Supplies the lifecycle states that the server reports.
  #state = new ScriptedTransport();
  #port = 0;

  constructor(respond: Responder) {
    this.respond = respond;
    this.#defaultRespond = respond;
  }

  /** Serves the named methods, each as "Service/Rpc". */
  async start(methods: readonly string[]): Promise<void> {
    const server = this.#server;
    server.addService(DiscoveryServiceService, {
      getServerInfo: this.#answering<GetServerInfoResponse>(
        'info',
        async () => ({
          ...(await this.#state.getServerSnapshot())[0],
          compatibility: { major: 4, revision: this.revision },
        }),
      ),
      listCapabilities: this.#answering<ListCapabilitiesResponse>(
        'capabilities',
        async () => defaultCapabilities(),
      ),
    });
    server.addService(SpatialAnalyzerLifecycleService, {
      getSpatialAnalyzerState: this.#wrapped('application', () =>
        this.#state.getApplicationState(),
      ),
      launchSpatialAnalyzer: this.#wrapped('launch', () =>
        this.#state.launchApplication(),
      ),
      closeOwnedSpatialAnalyzer: this.#wrapped('close', () =>
        this.#state.closeApplication(),
      ),
    });
    server.addService(SpatialAnalyzerSdkLifecycleService, {
      getSpatialAnalyzerSdkState: this.#wrapped('sdk', () =>
        this.#state.getSdkState(),
      ),
      startSpatialAnalyzerSdk: this.#wrapped('start', () =>
        this.#state.startSdk(),
      ),
      connectToSpatialAnalyzer: this.#wrapped('connect', () =>
        this.#state.connectSdk(),
      ),
      stopSpatialAnalyzerSdk: this.#wrapped('stop', () =>
        this.#state.stopSdk(),
      ),
    });
    const unchanged = (value: Buffer): Buffer => value;
    for (const method of methods) {
      const rpc = method.slice(method.indexOf('/') + 1);
      server.register(
        `/briosa.${method}`,
        (
          call: ServerUnaryCall<Buffer, Buffer>,
          callback: sendUnaryData<Buffer>,
        ) => {
          const received = { rpc, request: call.request };
          this.calls.push(received);
          this.respond(received, callback);
        },
        unchanged,
        unchanged,
        'unary',
      );
    }
    this.#port = await new Promise<number>((resolvePromise, reject) => {
      server.bindAsync(
        '127.0.0.1:0',
        ServerCredentials.createInsecure(),
        (error, bound) =>
          error === null ? resolvePromise(bound) : reject(error),
      );
    });
  }

  stop(): void {
    this.#server.forceShutdown();
  }

  /** Forgets the recorded calls and restores the first responder. */
  reset(): void {
    this.calls.length = 0;
    this.controlCalls.length = 0;
    this.revision = 1;
    this.#state = new ScriptedTransport();
    this.respond = this.#defaultRespond;
  }

  get target(): string {
    return `127.0.0.1:${this.#port}`;
  }

  createClient(): BriosaClientImplementation {
    const target = this.target;
    const launcher: ServerLauncher = {
      launch: async (): Promise<OwnedServer> => ({
        target,
        hasExited: false,
        close: async () => undefined,
      }),
    };
    return new BriosaClientImplementation({}, launcher);
  }

  async withClient(
    use: (client: BriosaClient) => Promise<void>,
  ): Promise<void> {
    const client = this.createClient();
    try {
      await client.start();
      await use(client);
    } finally {
      await client.stop();
    }
  }

  #answering<T>(
    name: string,
    answer: () => Promise<T>,
  ): (call: ServerUnaryCall<unknown, T>, callback: sendUnaryData<T>) => void {
    return (_call, callback) => {
      this.controlCalls.push(name);
      void answer().then((value) => callback(null, value));
    };
  }

  #wrapped<T>(
    name: string,
    answer: () => Promise<T>,
  ): (
    call: ServerUnaryCall<unknown, { state: T }>,
    callback: sendUnaryData<{ state: T }>,
  ) => void {
    return this.#answering(name, async () => ({ state: await answer() }));
  }
}
