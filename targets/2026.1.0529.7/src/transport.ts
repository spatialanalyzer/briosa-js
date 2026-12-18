import {
  credentials,
  Client,
  Metadata,
  type CallOptions,
  type ChannelCredentials,
  type ChannelOptions,
  type ClientOptions,
  type ClientUnaryCall,
  type ServiceError,
} from '@grpc/grpc-js';

import {
  DiscoveryServiceClient,
  DiscoveryServiceService,
  GetServerInfoResponse,
  ListCapabilitiesResponse,
} from './generated/protocol/briosa/discovery.js';
import {
  FileOperationsClient,
  FileOperationsService,
  GetWorkingDirectoryResult,
} from './generated/protocol/briosa/file_operations.js';
import {
  CloseOwnedSpatialAnalyzerResponse,
  ConnectToSpatialAnalyzerResponse,
  GetSpatialAnalyzerSdkStateResponse,
  GetSpatialAnalyzerStateResponse,
  LaunchSpatialAnalyzerResponse,
  RecoverSpatialAnalyzerSdkResponse,
  ReconnectToSpatialAnalyzerResponse,
  SpatialAnalyzerLifecycleClient,
  SpatialAnalyzerLifecycleService,
  SpatialAnalyzerSdkLifecycleClient,
  SpatialAnalyzerSdkLifecycleService,
  SpatialAnalyzerSdkRecoveryMode,
  StartSpatialAnalyzerSdkResponse,
  StopSpatialAnalyzerSdkResponse,
  type SpatialAnalyzerLifecycleState,
  type SpatialAnalyzerSdkLifecycleState,
} from './generated/protocol/briosa/lifecycle.js';
import { BriosaCallAbortedError, BriosaProtocolError } from './errors.js';
import {
  decodeMessage,
  decodeUtf8KeepingByteOrderMark,
  mergeSplitExecution,
  type MessageCodec,
} from './mergeMessageFields.js';
import {
  validateCommandTimeout,
  type SpatialAnalyzerLaunchOptions,
} from './models.js';

export interface ClientTransport {
  getServerSnapshot(
    signal?: AbortSignal,
    beforeSubmit?: () => void,
  ): Promise<readonly [GetServerInfoResponse, ListCapabilitiesResponse]>;
  listCapabilities(
    includeDenied: boolean,
    signal?: AbortSignal,
    beforeSubmit?: () => void,
  ): Promise<ListCapabilitiesResponse>;
  getApplicationState(
    signal?: AbortSignal,
  ): Promise<SpatialAnalyzerLifecycleState>;
  launchApplication(
    options: SpatialAnalyzerLaunchOptions,
    signal?: AbortSignal,
    beforeSubmit?: () => void,
  ): Promise<SpatialAnalyzerLifecycleState>;
  closeApplication(
    expectedGeneration: number,
    signal?: AbortSignal,
  ): Promise<SpatialAnalyzerLifecycleState>;
  getSdkState(signal?: AbortSignal): Promise<SpatialAnalyzerSdkLifecycleState>;
  startSdk(
    signal?: AbortSignal,
    beforeSubmit?: () => void,
  ): Promise<SpatialAnalyzerSdkLifecycleState>;
  connectSdk(
    expectedGeneration: number,
    reconnect: boolean,
    signal?: AbortSignal,
    beforeSubmit?: () => void,
  ): Promise<SpatialAnalyzerSdkLifecycleState>;
  stopSdk(
    expectedGeneration: number,
    signal?: AbortSignal,
  ): Promise<SpatialAnalyzerSdkLifecycleState>;
  recoverSdk(
    expectedGeneration: number,
    signal?: AbortSignal,
  ): Promise<SpatialAnalyzerSdkLifecycleState>;
  getWorkingDirectory(
    timeoutMs: number | null,
    signal?: AbortSignal,
  ): Promise<GetWorkingDirectoryResult>;
  invokeOperation<TRequest, TResponse>(
    service: string,
    rpc: string,
    request: TRequest,
    requestCodec: OperationCodec<TRequest>,
    responseCodec: OperationCodec<TResponse>,
    timeoutMs: number | null,
    signal?: AbortSignal,
  ): Promise<TResponse>;
  close(): void;
}

export interface OperationCodec<T> {
  encode(message: T): { finish(): Uint8Array };
  decode(input: Uint8Array): T;
}

type UnaryInvoker<TResponse> = (
  callback: (error: ServiceError | null, response: TResponse) => void,
) => ClientUnaryCall;

/**
 * @internal The HTTP/2 flow-control window, in bytes, of every channel the
 * transport opens: 16 MiB.
 *
 * The transport sets no receive limit, so grpc-js 1.14.6 accepts response
 * messages of up to 4 MiB (its DEFAULT_MAX_RECEIVE_MESSAGE_LENGTH). The largest
 * accepted response is that message plus the 5-byte gRPC prefix. grpc-js
 * advertises this value as the initial window of every stream, in its SETTINGS
 * frame, and raises the connection window to it when the server's SETTINGS
 * arrive. Node.js returns connection credit only once at least half the window
 * has been consumed, so a response can start with just over half the
 * connection window free. 16 MiB is the smallest power of two for which both
 * windows hold the largest accepted response when calls run one at a time.
 * Concurrent responses share connection credit and can still have to wait.
 *
 * At grpc-js's default of 65,535 bytes, a large response such as the
 * capability listing waits for credit. Calls after such a response were
 * observed to get no reply, consistent with a defect in ASP.NET Core 10.0.15
 * (https://github.com/spatialanalyzer/briosa/issues/450,
 * https://github.com/dotnet/aspnetcore/issues/70124).
 */
export const http2FlowControlWindowBytes = 16 * 1024 * 1024;

/**
 * @internal Options of every channel the transport opens. The five service
 * clients share this object and one credentials object, so grpc-js keeps them
 * on one connection; a client built without it would open another connection
 * with the 65,535-byte default window.
 */
export const grpcChannelOptions: Readonly<ChannelOptions> = Object.freeze({
  'grpc-node.flow_control_window': http2FlowControlWindowBytes,
});

/** @internal A grpc-js client class: a generated service client or Client. */
export type GrpcServiceClientClass<TClient extends Client> = new (
  address: string,
  channelCredentials: ChannelCredentials,
  options: Partial<ClientOptions>,
) => TClient;

/**
 * @internal Hands the transport each client class before it is constructed.
 * Production passes the class unchanged; a test wraps it to record the
 * constructor arguments that newServiceClient passes.
 */
export type GrpcServiceClientClassHook = <TClient extends Client>(
  clientClass: GrpcServiceClientClass<TClient>,
) => GrpcServiceClientClass<TClient>;

// The one place in hand-written code that constructs a grpc-js client. It
// supplies grpcChannelOptions itself, so no caller can omit them, and a test
// fails if any other code constructs a client or channel.
function newServiceClient<TClient extends Client>(
  clientClass: GrpcServiceClientClass<TClient>,
  target: string,
  channelCredentials: ChannelCredentials,
): TClient {
  return new clientClass(target, channelCredentials, grpcChannelOptions);
}

export class GrpcClientTransport implements ClientTransport {
  readonly #discovery: DiscoveryServiceClient;
  readonly #application: SpatialAnalyzerLifecycleClient;
  readonly #sdk: SpatialAnalyzerSdkLifecycleClient;
  readonly #fileOperations: FileOperationsClient;
  readonly #operations: Client;

  constructor(
    target: string,
    clientClassHook: GrpcServiceClientClassHook = (clientClass) => clientClass,
  ) {
    const channelCredentials = credentials.createInsecure();
    // Every client is built here, with the same options and credentials.
    const create = <TClient extends Client>(
      clientClass: GrpcServiceClientClass<TClient>,
    ): TClient =>
      newServiceClient(
        clientClassHook(clientClass),
        target,
        channelCredentials,
      );
    this.#discovery = create(DiscoveryServiceClient);
    this.#application = create(SpatialAnalyzerLifecycleClient);
    this.#sdk = create(SpatialAnalyzerSdkLifecycleClient);
    this.#fileOperations = create(FileOperationsClient);
    this.#operations = create(Client);
  }

  async getServerSnapshot(
    signal?: AbortSignal,
    beforeSubmit?: () => void,
  ): Promise<readonly [GetServerInfoResponse, ListCapabilitiesResponse]> {
    const server = await invokeUnary<GetServerInfoResponse>(
      (callback) =>
        invokeControl(
          this.#discovery,
          DiscoveryServiceService.getServerInfo,
          {},
          GetServerInfoResponse,
          callback,
        ),
      signal,
      beforeSubmit,
    );
    // The guard runs again here, between the two discovery requests.
    const capabilities = await this.listCapabilities(
      false,
      signal,
      beforeSubmit,
    );
    return [server, capabilities];
  }

  listCapabilities(
    includeDenied: boolean,
    signal?: AbortSignal,
    beforeSubmit?: () => void,
  ): Promise<ListCapabilitiesResponse> {
    return invokeUnary<ListCapabilitiesResponse>(
      (callback) =>
        invokeControl(
          this.#discovery,
          DiscoveryServiceService.listCapabilities,
          includeDenied ? { includeDenied: true } : {},
          ListCapabilitiesResponse,
          callback,
        ),
      signal,
      beforeSubmit,
    );
  }

  async getApplicationState(
    signal?: AbortSignal,
  ): Promise<SpatialAnalyzerLifecycleState> {
    const response = await invokeUnary<GetSpatialAnalyzerStateResponse>(
      (callback) =>
        invokeControl(
          this.#application,
          SpatialAnalyzerLifecycleService.getSpatialAnalyzerState,
          {},
          GetSpatialAnalyzerStateResponse,
          callback,
        ),
      signal,
    );
    return requireState(response.state, 'application-state-missing');
  }

  async launchApplication(
    options: SpatialAnalyzerLaunchOptions,
    signal?: AbortSignal,
    beforeSubmit?: () => void,
  ): Promise<SpatialAnalyzerLifecycleState> {
    const initialContent =
      options.jobFilePath !== undefined
        ? ({ $case: 'jobFilePath', value: options.jobFilePath } as const)
        : options.quickStartInstrumentName !== undefined
          ? ({
              $case: 'quickStartInstrumentName',
              value: options.quickStartInstrumentName,
            } as const)
          : undefined;
    // The request is built inside the call setup, where Client 0.5.0 built it:
    // after the signal is sampled and inside the setup's error handling. The
    // guard then runs after every option is read and before the call is made.
    const response = await invokeUnary<LaunchSpatialAnalyzerResponse>(
      (callback) => {
        const request = {
          ...(initialContent === undefined ? {} : { initialContent }),
          startMinimized: options.startMinimized ?? false,
        };
        beforeSubmit?.();
        return invokeControl(
          this.#application,
          SpatialAnalyzerLifecycleService.launchSpatialAnalyzer,
          request,
          LaunchSpatialAnalyzerResponse,
          callback,
        );
      },
      signal,
    );
    return requireState(response.state, 'application-state-missing');
  }

  async closeApplication(
    expectedGeneration: number,
    signal?: AbortSignal,
  ): Promise<SpatialAnalyzerLifecycleState> {
    const response = await invokeUnary<CloseOwnedSpatialAnalyzerResponse>(
      (callback) =>
        invokeControl(
          this.#application,
          SpatialAnalyzerLifecycleService.closeOwnedSpatialAnalyzer,
          { expectedApplicationGeneration: expectedGeneration },
          CloseOwnedSpatialAnalyzerResponse,
          callback,
        ),
      signal,
    );
    return requireState(response.state, 'application-state-missing');
  }

  async getSdkState(
    signal?: AbortSignal,
  ): Promise<SpatialAnalyzerSdkLifecycleState> {
    const response = await invokeUnary<GetSpatialAnalyzerSdkStateResponse>(
      (callback) =>
        invokeControl(
          this.#sdk,
          SpatialAnalyzerSdkLifecycleService.getSpatialAnalyzerSdkState,
          {},
          GetSpatialAnalyzerSdkStateResponse,
          callback,
        ),
      signal,
    );
    return requireState(response.state, 'sdk-state-missing');
  }

  async startSdk(
    signal?: AbortSignal,
    beforeSubmit?: () => void,
  ): Promise<SpatialAnalyzerSdkLifecycleState> {
    const response = await invokeUnary<StartSpatialAnalyzerSdkResponse>(
      (callback) =>
        invokeControl(
          this.#sdk,
          SpatialAnalyzerSdkLifecycleService.startSpatialAnalyzerSdk,
          {},
          StartSpatialAnalyzerSdkResponse,
          callback,
        ),
      signal,
      beforeSubmit,
    );
    return requireState(response.state, 'sdk-state-missing');
  }

  async connectSdk(
    expectedGeneration: number,
    reconnect: boolean,
    signal?: AbortSignal,
    beforeSubmit?: () => void,
  ): Promise<SpatialAnalyzerSdkLifecycleState> {
    const response = reconnect
      ? await invokeUnary<ReconnectToSpatialAnalyzerResponse>(
          (callback) =>
            invokeControl(
              this.#sdk,
              SpatialAnalyzerSdkLifecycleService.reconnectToSpatialAnalyzer,
              { expectedSdkGeneration: expectedGeneration },
              ReconnectToSpatialAnalyzerResponse,
              callback,
            ),
          signal,
          beforeSubmit,
        )
      : await invokeUnary<ConnectToSpatialAnalyzerResponse>(
          (callback) =>
            invokeControl(
              this.#sdk,
              SpatialAnalyzerSdkLifecycleService.connectToSpatialAnalyzer,
              { expectedSdkGeneration: expectedGeneration },
              ConnectToSpatialAnalyzerResponse,
              callback,
            ),
          signal,
          beforeSubmit,
        );
    return requireState(response.state, 'sdk-state-missing');
  }

  async stopSdk(
    expectedGeneration: number,
    signal?: AbortSignal,
  ): Promise<SpatialAnalyzerSdkLifecycleState> {
    const response = await invokeUnary<StopSpatialAnalyzerSdkResponse>(
      (callback) =>
        invokeControl(
          this.#sdk,
          SpatialAnalyzerSdkLifecycleService.stopSpatialAnalyzerSdk,
          { expectedSdkGeneration: expectedGeneration },
          StopSpatialAnalyzerSdkResponse,
          callback,
        ),
      signal,
    );
    return requireState(response.state, 'sdk-state-missing');
  }

  async recoverSdk(
    expectedGeneration: number,
    signal?: AbortSignal,
  ): Promise<SpatialAnalyzerSdkLifecycleState> {
    const response = await invokeUnary<RecoverSpatialAnalyzerSdkResponse>(
      (callback) =>
        invokeControl(
          this.#sdk,
          SpatialAnalyzerSdkLifecycleService.recoverSpatialAnalyzerSdk,
          {
            expectedSdkGeneration: expectedGeneration,
            mode: SpatialAnalyzerSdkRecoveryMode.SPATIAL_ANALYZER_SDK_RECOVERY_MODE_REPLACE_WITHOUT_REPLAY,
          },
          RecoverSpatialAnalyzerSdkResponse,
          callback,
        ),
      signal,
    );
    return requireState(response.state, 'sdk-state-missing');
  }

  getWorkingDirectory(
    timeoutMs: number | null,
    signal?: AbortSignal,
  ): Promise<GetWorkingDirectoryResult> {
    // The generated method's path and request encoding, on the same client,
    // with the reader of every other MP result.
    const method = FileOperationsService.getWorkingDirectory;
    return invokeUnary<GetWorkingDirectoryResult>(
      (callback) =>
        this.#fileOperations.makeUnaryRequest(
          method.path,
          method.requestSerialize,
          (value: Buffer) => decodeResult(GetWorkingDirectoryResult, value),
          {},
          new Metadata(),
          callOptions(timeoutMs),
          (error, response) =>
            callback(error, response as GetWorkingDirectoryResult),
        ),
      signal,
    );
  }

  invokeOperation<TRequest, TResponse>(
    service: string,
    rpc: string,
    request: TRequest,
    requestCodec: OperationCodec<TRequest>,
    responseCodec: OperationCodec<TResponse>,
    timeoutMs: number | null,
    signal?: AbortSignal,
  ): Promise<TResponse> {
    return invokeUnary<TResponse>(
      (callback) =>
        this.#operations.makeUnaryRequest(
          `/briosa.${service}/${rpc}`,
          (value: TRequest) => Buffer.from(requestCodec.encode(value).finish()),
          (value: Buffer) => decodeResult(responseCodec, value),
          request,
          new Metadata(),
          callOptions(timeoutMs),
          (error, response) => callback(error, response as TResponse),
        ),
      signal,
    );
  }

  close(): void {
    this.#discovery.close();
    this.#application.close();
    this.#sdk.close();
    this.#fileOperations.close();
    this.#operations.close();
  }
}

// A discovery or lifecycle call: its generated path and request encoding, on
// its generated client, with the reader of the MP results.
function invokeControl<TRequest, TResponse>(
  client: Client,
  method: {
    readonly path: string;
    readonly requestSerialize: (value: TRequest) => Buffer;
  },
  request: TRequest,
  responseCodec: MessageCodec<TResponse>,
  callback: (error: ServiceError | null, response: TResponse) => void,
): ClientUnaryCall {
  return client.makeUnaryRequest(
    method.path,
    method.requestSerialize,
    (value: Buffer) => decodeResult(responseCodec, value),
    request,
    new Metadata(),
    {},
    (error, response) => callback(error, response as TResponse),
  );
}

// MP results and the discovery and lifecycle replies are generated messages.
// Protobuf merges a split singular message, including the execution details
// (1000), where the generated decoders keep only its last part. Each part,
// list element and oneof case must be complete on its own. For an unsplit
// reply, the generated decoder receives the checked bytes up to the first
// top-level zero terminator or the end of the reply. Strings keep a leading
// U+FEFF. Other codecs, such as a name-result codec, get only split execution
// merged.
function decodeResult<T>(codec: OperationCodec<T>, value: Uint8Array): T {
  if (!isMessageCodec(codec)) return codec.decode(mergeSplitExecution(value));
  return decodeMessage(codec, value, decodeUtf8KeepingByteOrderMark, true);
}

function isMessageCodec<T>(
  codec: OperationCodec<T>,
): codec is OperationCodec<T> & MessageCodec<T> {
  return typeof (codec as Partial<MessageCodec<T>>).fromPartial === 'function';
}

function callOptions(timeoutMs: number | null): Partial<CallOptions> {
  if (timeoutMs === null) return {};
  // The caller can mutate its options after construction. Check the actual
  // duration before gRPC formats its timeout outside the call's promise.
  validateCommandTimeout(timeoutMs);
  const deadline = new Date(Date.now() + timeoutMs);
  if (!Number.isFinite(deadline.getTime())) {
    throw new RangeError(
      'commandTimeoutMs cannot be represented as a deadline.',
    );
  }
  return { deadline };
}

function requireState<T>(state: T | undefined, diagnosticCode: string): T {
  if (state === undefined) throw new BriosaProtocolError(diagnosticCode);
  return state;
}

// beforeSubmit, when given, runs immediately before the call is made, after
// the request is built. If it throws, the call is never made and its error
// rejects the promise. Without it the call behaves as in Client 0.5.0.
function invokeUnary<TResponse>(
  invoke: UnaryInvoker<TResponse>,
  signal: AbortSignal | undefined,
  beforeSubmit?: () => void,
): Promise<TResponse> {
  return new Promise<TResponse>((resolve, reject) => {
    if (beforeSubmit !== undefined) {
      try {
        beforeSubmit();
      } catch (cause) {
        reject(
          cause instanceof Error
            ? cause
            : new Error('Briosa call was not submitted.', { cause }),
        );
        return;
      }
    }
    let call: ClientUnaryCall | undefined;
    let aborted = signal?.aborted === true;
    let abortReason: unknown = aborted ? readAbortReason(signal) : undefined;
    const cancel = (): void => {
      aborted = true;
      abortReason = readAbortReason(signal);
      call?.cancel();
    };
    const cleanup = (): void => signal?.removeEventListener('abort', cancel);
    try {
      call = invoke((error, response) => {
        cleanup();
        if (aborted) reject(new BriosaCallAbortedError(abortReason));
        else if (error === null) resolve(response);
        else reject(error);
      });
      if (aborted) call.cancel();
      else signal?.addEventListener('abort', cancel, { once: true });
    } catch (cause) {
      cleanup();
      reject(
        cause instanceof Error
          ? cause
          : new Error('Briosa call setup failed.', { cause }),
      );
    }
  });
}

function readAbortReason(signal: AbortSignal | undefined): unknown {
  return signal?.reason as unknown;
}
