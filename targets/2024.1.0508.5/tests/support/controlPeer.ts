/* eslint-disable @typescript-eslint/require-await -- Async test doubles implement the launcher contract. */

// An inert peer for the discovery and lifecycle services and for Get Working
// Directory. Every reply is bytes or a status with trailers written by the
// test, without any protobuf code, so the client decodes exactly those bytes.
// The peer records each call with its request bytes and never does anything
// else.

import {
  Metadata,
  Server,
  ServerCredentials,
  type sendUnaryData,
  type ServerUnaryCall,
  type status,
} from '@grpc/grpc-js';

import { BriosaClientImplementation } from '../../src/client.js';
import type { OwnedServer, ServerLauncher } from '../../src/serverLauncher.js';

/** A reply body, or a failure status with binary trailers. */
export type PeerReply =
  | readonly number[]
  | {
      readonly code: status;
      readonly trailers: Readonly<Record<string, readonly number[]>>;
    };

export interface PeerCall {
  readonly rpc: string;
  readonly request: readonly number[];
}

/** Every method the peer serves, as "Service/Rpc" in package briosa. */
export const peerMethods = [
  'DiscoveryService/GetServerInfo',
  'DiscoveryService/ListCapabilities',
  'SpatialAnalyzerLifecycle/GetSpatialAnalyzerState',
  'SpatialAnalyzerLifecycle/LaunchSpatialAnalyzer',
  'SpatialAnalyzerLifecycle/CloseOwnedSpatialAnalyzer',
  'SpatialAnalyzerSdkLifecycle/GetSpatialAnalyzerSdkState',
  'SpatialAnalyzerSdkLifecycle/StartSpatialAnalyzerSdk',
  'SpatialAnalyzerSdkLifecycle/ConnectToSpatialAnalyzer',
  'SpatialAnalyzerSdkLifecycle/ReconnectToSpatialAnalyzer',
  'SpatialAnalyzerSdkLifecycle/StopSpatialAnalyzerSdk',
  'SpatialAnalyzerSdkLifecycle/RecoverSpatialAnalyzerSdk',
  'FileOperations/GetWorkingDirectory',
] as const;

type Method = (typeof peerMethods)[number];
export type PeerRpc = Method extends `${string}/${infer Rpc}` ? Rpc : never;

export class ControlPeer {
  /** Every call the peer received, in order. */
  readonly calls: PeerCall[] = [];
  readonly #defaults: Readonly<Record<PeerRpc, PeerReply>>;
  readonly #replies = new Map<PeerRpc, PeerReply>();
  readonly #server = new Server();
  #port = 0;

  constructor(defaults: Readonly<Record<PeerRpc, PeerReply>>) {
    this.#defaults = defaults;
  }

  /** Answers every later call of `rpc` with `value`. */
  reply(rpc: PeerRpc, value: PeerReply): void {
    this.#replies.set(rpc, value);
  }

  /** The names of the calls received so far, in order. */
  rpcs(): string[] {
    return this.calls.map(({ rpc }) => rpc);
  }

  /** Forgets the calls and restores every default reply. */
  reset(): void {
    this.calls.length = 0;
    this.#replies.clear();
  }

  async start(): Promise<void> {
    const unchanged = (value: Buffer): Buffer => value;
    for (const method of peerMethods) {
      const rpc = method.slice(method.indexOf('/') + 1) as PeerRpc;
      this.#server.register(
        `/briosa.${method}`,
        (
          call: ServerUnaryCall<Buffer, Buffer>,
          callback: sendUnaryData<Buffer>,
        ) => {
          this.calls.push({ rpc, request: [...call.request] });
          const answer = this.#replies.get(rpc) ?? this.#defaults[rpc];
          if (isBody(answer)) {
            callback(null, Buffer.from(answer));
            return;
          }
          const metadata = new Metadata();
          for (const [key, value] of Object.entries(answer.trailers))
            metadata.set(key, Buffer.from(value));
          callback({ code: answer.code, details: 'not parsed', metadata });
        },
        unchanged,
        unchanged,
        'unary',
      );
    }
    this.#port = await new Promise<number>((resolvePromise, reject) => {
      this.#server.bindAsync(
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

  /** A client of the public type whose launcher hands out this peer. */
  createClient(): BriosaClientImplementation {
    const target = `127.0.0.1:${this.#port}`;
    const launcher: ServerLauncher = {
      launch: async (): Promise<OwnedServer> => ({
        target,
        hasExited: false,
        close: async () => undefined,
      }),
    };
    return new BriosaClientImplementation({}, launcher);
  }
}

function isBody(reply: PeerReply): reply is readonly number[] {
  return Array.isArray(reply);
}
