import { status } from '@grpc/grpc-js';
import { validateInstallation } from './compatibility.js';

import {
  BriosaCallAbortedError,
  BriosaError,
  BriosaLifecycleError,
  BriosaProtocolError,
  BriosaStartupError,
  isServiceError,
  mapServiceError,
} from './errors.js';
import {
  MpExecutionState,
  type MpExecutionDetails as WireMpExecutionDetails,
} from './generated/protocol/briosa/operation_outcomes.js';
import type {
  BriosaCallOptions,
  BriosaCapabilityListing,
  BriosaCapabilityListOptions,
  BriosaClientOptions,
  BriosaLifecycleCallOptions,
  BriosaServerSnapshot,
  BriosaStartOptions,
  MpCompletion,
  NormalizedBriosaStartOptions,
  SpatialAnalyzerLaunchOptions,
  SpatialAnalyzerLifecycleState,
  SpatialAnalyzerSdkLifecycleState,
  SpatialAnalyzerSdkRecoveryMode,
} from './models.js';
import {
  normalizeStartOptions,
  validateCallOptions,
  validateClientOptions,
  validateLaunchOptions,
} from './models.js';
import {
  mapApplicationState,
  mapCapabilityListing,
  mapSdkState,
  mapSnapshot,
} from './protocolMapping.js';
import {
  LocalServerLauncher,
  type OwnedServer,
  type ServerLauncher,
} from './serverLauncher.js';
import {
  StartupBudget,
  systemStartupClock,
  type StartupClock,
} from './startupBudget.js';
import {
  type ClientTransport,
  GrpcClientTransport,
  type OperationCodec,
} from './transport.js';
import {
  createConstructionOperations,
  createGdtOperations,
  createInstrumentOperations,
  createRobotCalibrationApplianceNodeOperations,
  createRobotOperations,
  type ConstructionOperations,
  type GdtOperations,
  type InstrumentOperations,
  type RobotCalibrationApplianceNodeOperations,
  type RobotOperations,
} from './waveBOperations.js';

const getWorkingDirectoryInternal = Symbol('getWorkingDirectoryInternal');
const invokeOperationInternal = Symbol('invokeOperationInternal');

interface Session {
  readonly server: OwnedServer;
  readonly transport: ClientTransport;
  snapshot: BriosaServerSnapshot;
  applicationState: SpatialAnalyzerLifecycleState | null;
  sdkState: SpatialAnalyzerSdkLifecycleState | null;
  startupCompleted: boolean;
  // Published-bounds path (Server 0.10.1 and later): admission opens only once
  // startup has published, so a timed-out startup never admits MP work.
  readonly admissionAwaitsPublication: boolean;
  commandAdmissionOpen: boolean;
  activeCommands: number;
  commandsDrained: Promise<void>;
  resolveCommandsDrained: (() => void) | null;
}

type TransportFactory = (target: string) => ClientTransport;

/** Opaque public handle for one reusable local Briosa server session. */
export interface BriosaClient {
  readonly constructionOperations: ConstructionOperations;
  readonly gdtOperations: GdtOperations;
  readonly instrumentOperations: InstrumentOperations;
  readonly robotCalibrationApplianceNodeOperations: RobotCalibrationApplianceNodeOperations;
  readonly robotOperations: RobotOperations;
  start(options?: BriosaStartOptions): Promise<void>;
  getServerSnapshot(
    options?: BriosaLifecycleCallOptions,
  ): Promise<BriosaServerSnapshot>;
  /**
   * A diagnostic capability listing. With `includeDenied`, it also reports
   * every denied operation with its denial reason. It never changes which
   * operations the generation admits.
   */
  listCapabilities(
    options?: BriosaCapabilityListOptions,
  ): Promise<BriosaCapabilityListing>;
  getSpatialAnalyzerState(
    options?: BriosaLifecycleCallOptions,
  ): Promise<SpatialAnalyzerLifecycleState>;
  launchSpatialAnalyzer(
    launchOptions?: SpatialAnalyzerLaunchOptions,
    options?: BriosaLifecycleCallOptions,
  ): Promise<SpatialAnalyzerLifecycleState>;
  closeOwnedSpatialAnalyzer(
    options?: BriosaLifecycleCallOptions,
  ): Promise<SpatialAnalyzerLifecycleState>;
  getSpatialAnalyzerSdkState(
    options?: BriosaLifecycleCallOptions,
  ): Promise<SpatialAnalyzerSdkLifecycleState>;
  startSpatialAnalyzerSdk(
    options?: BriosaLifecycleCallOptions,
  ): Promise<SpatialAnalyzerSdkLifecycleState>;
  connectToSpatialAnalyzer(
    options?: BriosaLifecycleCallOptions,
  ): Promise<SpatialAnalyzerSdkLifecycleState>;
  reconnectToSpatialAnalyzer(
    options?: BriosaLifecycleCallOptions,
  ): Promise<SpatialAnalyzerSdkLifecycleState>;
  stopSpatialAnalyzerSdk(
    options?: BriosaLifecycleCallOptions,
  ): Promise<SpatialAnalyzerSdkLifecycleState>;
  recoverSpatialAnalyzerSdk(
    mode: SpatialAnalyzerSdkRecoveryMode,
    options?: BriosaLifecycleCallOptions,
  ): Promise<SpatialAnalyzerSdkLifecycleState>;
  stop(): Promise<void>;
  [Symbol.asyncDispose](): Promise<void>;
}

/** @internal Concrete implementation; not exported from the package root. */
export class BriosaClientImplementation implements BriosaClient {
  readonly constructionOperations: ConstructionOperations;
  readonly gdtOperations: GdtOperations;
  readonly instrumentOperations: InstrumentOperations;
  readonly robotCalibrationApplianceNodeOperations: RobotCalibrationApplianceNodeOperations;
  readonly robotOperations: RobotOperations;
  readonly #options: BriosaClientOptions;
  readonly #serverLauncher: ServerLauncher;
  readonly #transportFactory: TransportFactory;
  readonly #startupClock: StartupClock;
  #lockTail: Promise<void> = Promise.resolve();
  #session: Session | null = null;
  #startTask: Promise<void> | null = null;
  #stopTask: Promise<void> | null = null;
  #finallyDisposed = false;

  /** @internal Use createBriosaClient. */
  constructor(
    options: BriosaClientOptions = {},
    serverLauncher: ServerLauncher = new LocalServerLauncher(),
    transportFactory: TransportFactory = (target) =>
      new GrpcClientTransport(target),
    startupClock: StartupClock = systemStartupClock,
  ) {
    this.#options = { commandTimeoutMs: options.commandTimeoutMs ?? null };
    validateClientOptions(this.#options);
    this.#serverLauncher = serverLauncher;
    this.#transportFactory = transportFactory;
    this.#startupClock = startupClock;
    this.constructionOperations = createConstructionOperations(this);
    this.gdtOperations = createGdtOperations(this);
    this.instrumentOperations = createInstrumentOperations(this);
    this.robotCalibrationApplianceNodeOperations =
      createRobotCalibrationApplianceNodeOperations(this);
    this.robotOperations = createRobotOperations(this);
  }

  async start(options: BriosaStartOptions = {}): Promise<void> {
    const normalized = normalizeStartOptions(options);
    const selected = await this.#withLock(() => {
      this.#ensureOpen();
      if (this.#session?.startupCompleted === true) return { task: null };
      if (this.#startTask !== null) return { task: this.#startTask };
      if (this.#session !== null) {
        throw new BriosaLifecycleError('startup-partially-completed');
      }
      if (this.#stopTask !== null) {
        throw new BriosaLifecycleError('client-stop-in-progress');
      }
      const startTask = this.#runStart(normalized);
      this.#startTask = startTask;
      void startTask
        .finally(() => {
          if (this.#startTask === startTask) this.#startTask = null;
        })
        .catch(() => undefined);
      return { task: startTask };
    });
    if (selected.task !== null) {
      await waitForCaller(selected.task, normalized.signal);
    }
  }

  getServerSnapshot(
    options: BriosaLifecycleCallOptions = {},
  ): Promise<BriosaServerSnapshot> {
    return this.#runLifecycle(options.signal, async (session) => {
      try {
        const snapshot = mapSnapshot(
          ...(await session.transport.getServerSnapshot(options.signal)),
        );
        updateSnapshot(session, snapshot);
        return snapshot;
      } catch (error) {
        throw mapTransportFailure(error, session.applicationState);
      }
    });
  }

  listCapabilities(
    options: BriosaCapabilityListOptions = {},
  ): Promise<BriosaCapabilityListing> {
    if (
      options.includeDenied !== undefined &&
      typeof options.includeDenied !== 'boolean'
    ) {
      return Promise.reject(new TypeError('includeDenied must be a boolean.'));
    }
    return this.#runLifecycle(options.signal, async (session) => {
      try {
        return mapCapabilityListing(
          await session.transport.listCapabilities(
            options.includeDenied === true,
            options.signal,
          ),
        );
      } catch (error) {
        throw mapTransportFailure(error, session.applicationState);
      }
    });
  }

  getSpatialAnalyzerState(
    options: BriosaLifecycleCallOptions = {},
  ): Promise<SpatialAnalyzerLifecycleState> {
    return this.#runLifecycle(options.signal, (session) =>
      this.#refreshApplicationState(session, options.signal),
    );
  }

  launchSpatialAnalyzer(
    launchOptions: SpatialAnalyzerLaunchOptions = {},
    options: BriosaLifecycleCallOptions = {},
  ): Promise<SpatialAnalyzerLifecycleState> {
    validateLaunchOptions(launchOptions);
    return this.#runLifecycle(options.signal, async (session) => {
      try {
        const state = mapApplicationState(
          await session.transport.launchApplication(
            launchOptions,
            options.signal,
          ),
        );
        session.applicationState = state;
        return state;
      } catch (error) {
        throw mapTransportFailure(error, session.applicationState);
      }
    });
  }

  closeOwnedSpatialAnalyzer(
    options: BriosaLifecycleCallOptions = {},
  ): Promise<SpatialAnalyzerLifecycleState> {
    return this.#runLifecycle(options.signal, async (session) => {
      const current = await this.#ensureApplicationState(
        session,
        options.signal,
      );
      const generation = requireGeneration(
        current.applicationGeneration,
        'application-generation-unavailable',
      );
      try {
        const state = mapApplicationState(
          await session.transport.closeApplication(generation, options.signal),
        );
        session.applicationState = state;
        return state;
      } catch (error) {
        throw mapTransportFailure(error, current);
      }
    });
  }

  getSpatialAnalyzerSdkState(
    options: BriosaLifecycleCallOptions = {},
  ): Promise<SpatialAnalyzerSdkLifecycleState> {
    return this.#runLifecycle(options.signal, (session) =>
      this.#refreshSdkState(session, options.signal),
    );
  }

  startSpatialAnalyzerSdk(
    options: BriosaLifecycleCallOptions = {},
  ): Promise<SpatialAnalyzerSdkLifecycleState> {
    return this.#runLifecycle(options.signal, async (session) => {
      try {
        const state = mapSdkState(
          await session.transport.startSdk(options.signal),
        );
        updateSdkState(session, state);
        return state;
      } catch (error) {
        throw mapTransportFailure(error, session.applicationState);
      }
    });
  }
  connectToSpatialAnalyzer(
    options: BriosaLifecycleCallOptions = {},
  ): Promise<SpatialAnalyzerSdkLifecycleState> {
    return this.#connectSdk(false, options.signal);
  }

  reconnectToSpatialAnalyzer(
    options: BriosaLifecycleCallOptions = {},
  ): Promise<SpatialAnalyzerSdkLifecycleState> {
    return this.#connectSdk(true, options.signal);
  }

  stopSpatialAnalyzerSdk(
    options: BriosaLifecycleCallOptions = {},
  ): Promise<SpatialAnalyzerSdkLifecycleState> {
    return this.#sdkGenerationTransition(
      options.signal,
      (transport, generation) => transport.stopSdk(generation, options.signal),
    );
  }

  recoverSpatialAnalyzerSdk(
    mode: SpatialAnalyzerSdkRecoveryMode,
    options: BriosaLifecycleCallOptions = {},
  ): Promise<SpatialAnalyzerSdkLifecycleState> {
    if (mode !== 'replaceWithoutReplay') {
      throw new TypeError("mode must be 'replaceWithoutReplay'.");
    }
    return this.#sdkGenerationTransition(
      options.signal,
      (transport, generation) =>
        transport.recoverSdk(generation, options.signal),
    );
  }

  async stop(): Promise<void> {
    const selected = await this.#withLock(() => {
      this.#ensureOpen();
      return { task: this.#getOrCreateStopTask() };
    });
    await selected.task;
  }

  async [Symbol.asyncDispose](): Promise<void> {
    const selected = await this.#withLock(() => {
      if (this.#finallyDisposed) return { task: this.#stopTask };
      this.#finallyDisposed = true;
      return { task: this.#getOrCreateStopTask() };
    });
    if (selected.task !== null) await selected.task;
  }

  async [getWorkingDirectoryInternal](
    options: BriosaCallOptions = {},
  ): Promise<string> {
    validateCallOptions(options);
    const session = await this.#withLock(() => {
      this.#ensureOpen();
      if (this.#startTask !== null) {
        throw new BriosaLifecycleError('client-start-in-progress');
      }
      const current = this.#requireSession();
      if (!current.commandAdmissionOpen) {
        throw new BriosaLifecycleError('mp-command-admission-closed');
      }
      current.activeCommands += 1;
      if (current.activeCommands === 1) {
        current.commandsDrained = new Promise<void>((resolvePromise) => {
          current.resolveCommandsDrained = resolvePromise;
        });
      }
      return current;
    }, options.signal);
    try {
      let response;
      try {
        response = await session.transport.getWorkingDirectory(
          this.#options.commandTimeoutMs ?? null,
          options.signal,
        );
      } catch (error) {
        throw mapTransportFailure(error, session.applicationState);
      }
      reportMpCompletion(response, options.onMpCompletion);
      if (response.directory === undefined) {
        throw new BriosaProtocolError('working-directory-missing');
      }
      return response.directory;
    } finally {
      await this.#withLock(() => {
        session.activeCommands -= 1;
        if (session.activeCommands === 0) {
          session.resolveCommandsDrained?.();
          session.resolveCommandsDrained = null;
        }
      });
    }
  }

  async [invokeOperationInternal]<TRequest, TResponse>(
    service: string,
    rpc: string,
    request: TRequest,
    requestCodec: OperationCodec<TRequest>,
    responseCodec: OperationCodec<TResponse>,
    options: BriosaCallOptions = {},
  ): Promise<TResponse> {
    validateCallOptions(options);
    const session = await this.#withLock(() => {
      this.#ensureOpen();
      if (this.#startTask !== null) {
        throw new BriosaLifecycleError('client-start-in-progress');
      }
      const current = this.#requireSession();
      if (!current.commandAdmissionOpen) {
        throw new BriosaLifecycleError('mp-command-admission-closed');
      }
      current.activeCommands += 1;
      if (current.activeCommands === 1) {
        current.commandsDrained = new Promise<void>((resolvePromise) => {
          current.resolveCommandsDrained = resolvePromise;
        });
      }
      return current;
    }, options.signal);
    try {
      let response: TResponse;
      try {
        response = await session.transport.invokeOperation(
          service,
          rpc,
          request,
          requestCodec,
          responseCodec,
          this.#options.commandTimeoutMs ?? null,
          options.signal,
        );
      } catch (error) {
        throw mapTransportFailure(error, session.applicationState);
      }
      reportMpCompletion(response, options.onMpCompletion);
      return response;
    } finally {
      await this.#withLock(() => {
        session.activeCommands -= 1;
        if (session.activeCommands === 0) {
          session.resolveCommandsDrained?.();
          session.resolveCommandsDrained = null;
        }
      });
    }
  }

  async #runStart(options: NormalizedBriosaStartOptions): Promise<void> {
    const budget = new StartupBudget(
      options.startupTimeoutMs,
      options.startupTimeoutExplicit,
      this.#startupClock,
    );
    try {
      await this.#startInner(options, budget);
    } catch (error) {
      // On the published-bounds path a step that fails at or past the deadline
      // is reported as the timeout, with its own failure as the cause.
      if (budget.spentWhenFailed()) {
        throw new BriosaStartupError('startup-timeout', { cause: error });
      }
      throw error;
    } finally {
      budget.finish();
    }
  }

  async #startInner(
    options: NormalizedBriosaStartOptions,
    budget: StartupBudget,
  ): Promise<void> {
    const signal = budget.signal;
    let server: OwnedServer | null = null;
    let transport: ClientTransport | null = null;
    let session: Session | null = null;
    try {
      const launch = this.#serverLauncher.launch(
        options.logging,
        options.serverSelection,
        signal,
      );
      try {
        server = await waitForCaller(launch, signal);
      } catch (error) {
        // A spawn already in progress can finish after the budget wins.
        // Only this path lacks a local owner for the returned process.
        if (signal.aborted)
          void launch.then((late) => late.close()).catch(() => undefined);
        throw error;
      }
      if (budget.expired()) throw new BriosaCallAbortedError(signal.reason);
      transport = this.#transportFactory(server.target);
      const { snapshot, lifecycleBoundsPublished } = await this.#waitForServer(
        server,
        transport,
        signal,
      );
      // The first validated startup snapshot. Only a server that publishes
      // lifecycle bounds (Server 0.10.1 and later) can size the budget, and
      // only then does the startup check its deadline before each later step,
      // so that it submits nothing after the deadline even before the timer
      // runs. Against Server 0.10.0 it keeps Client 0.5.0's timing exactly.
      const guard = lifecycleBoundsPublished
        ? (): void => {
            if (budget.expired()) {
              throw new BriosaCallAbortedError(signal.reason);
            }
          }
        : undefined;
      const checkDeadline = guard ?? ((): void => undefined);
      if (lifecycleBoundsPublished) {
        budget.enableDeadlineChecks();
        budget.adopt(snapshot.lifecycleBounds, options);
      }
      checkDeadline();
      session = createSession(
        server,
        transport,
        snapshot,
        lifecycleBoundsPublished,
      );
      await this.#withLock(() => {
        this.#ensureOpen();
        this.#session = session;
      });
      server = null;
      transport = null;

      if (options.startSpatialAnalyzerSdk) {
        checkDeadline();
        updateSdkState(
          session,
          mapSdkState(await session.transport.startSdk(signal, guard)),
        );
      }
      if (options.launchSpatialAnalyzer) {
        checkDeadline();
        session.applicationState = mapApplicationState(
          await session.transport.launchApplication(
            options.launchOptions,
            signal,
            guard,
          ),
        );
      }
      if (options.connectToSpatialAnalyzer) {
        const sdk = await this.#ensureSdkState(session, signal);
        const generation = requireGeneration(
          sdk.sdkGeneration,
          'sdk-generation-unavailable',
        );
        checkDeadline();
        const connected = mapSdkState(
          await session.transport.connectSdk(generation, false, signal, guard),
        );
        updateSdkState(session, connected);
        checkDeadline();
        updateSnapshot(
          session,
          mapSnapshot(
            ...(await session.transport.getServerSnapshot(signal, guard)),
          ),
        );
        if (!connected.readyForMp || !session.snapshot.readyForMp) {
          throw new BriosaProtocolError('startup-readiness-not-established');
        }
      }
      checkDeadline();
      publishStartup(session);
    } catch (error) {
      throw mapTransportFailure(error, session?.applicationState ?? null);
    } finally {
      // Publication transfers ownership by clearing both local references.
      await closeOwnedResources(transport, server);
    }
  }

  async #waitForServer(
    server: OwnedServer,
    transport: ClientTransport,
    signal: AbortSignal,
  ): Promise<{
    readonly snapshot: BriosaServerSnapshot;
    readonly lifecycleBoundsPublished: boolean;
  }> {
    // A competing listener can hold discovery open even after the child exits.
    // Cancel both discovery RPCs and the retry delay on either completion.
    const discoverySignal =
      server.exitSignal === undefined
        ? signal
        : AbortSignal.any([signal, server.exitSignal]);
    let retry = false;
    while (!server.hasExited) {
      try {
        if (retry) await abortableDelay(50, discoverySignal);
        const snapshot = await transport.getServerSnapshot(discoverySignal);
        if (server.hasExited) break;
        validateInstallation(snapshot[0], server.installation);
        return {
          snapshot: mapSnapshot(...snapshot),
          // The wire presence of lifecycle_bounds; the mapped snapshot reports
          // an absent message as unavailable values.
          lifecycleBoundsPublished: snapshot[0].lifecycleBounds !== undefined,
        };
      } catch (error) {
        if (server.hasExited) break;
        if (!isServiceError(error) || error.code !== status.UNAVAILABLE) {
          throw error;
        }
        retry = true;
      }
    }
    switch (server.exitCode) {
      case 2:
        throw new BriosaStartupError('server-configuration-invalid');
      case 3:
        throw new BriosaStartupError('server-endpoint-bind-failed');
      default:
        throw new BriosaStartupError('server-process-exited');
    }
  }

  #connectSdk(
    reconnect: boolean,
    signal: AbortSignal | undefined,
  ): Promise<SpatialAnalyzerSdkLifecycleState> {
    return this.#runLifecycle(signal, async (session) => {
      const current = await this.#ensureSdkState(session, signal);
      const generation = requireGeneration(
        current.sdkGeneration,
        'sdk-generation-unavailable',
      );
      try {
        const state = mapSdkState(
          await session.transport.connectSdk(generation, reconnect, signal),
        );
        updateSdkState(session, state);
        return state;
      } catch (error) {
        throw mapTransportFailure(error, session.applicationState);
      }
    });
  }

  #sdkGenerationTransition(
    signal: AbortSignal | undefined,
    transition: (
      transport: ClientTransport,
      generation: number,
    ) => Promise<unknown>,
  ): Promise<SpatialAnalyzerSdkLifecycleState> {
    return this.#runLifecycle(signal, async (session) => {
      const current = await this.#ensureSdkState(session, signal);
      if (signal?.aborted) throw new BriosaCallAbortedError(signal.reason);
      const generation = requireGeneration(
        current.sdkGeneration,
        'sdk-generation-unavailable',
      );
      try {
        const state = mapSdkState(
          (await transition(session.transport, generation)) as Parameters<
            typeof mapSdkState
          >[0],
        );
        updateSdkState(session, state);
        return state;
      } catch (error) {
        throw mapTransportFailure(error, session.applicationState);
      }
    });
  }

  #runLifecycle<T>(
    signal: AbortSignal | undefined,
    operation: (session: Session) => Promise<T>,
  ): Promise<T> {
    return this.#withLock(async () => {
      this.#ensureOpen();
      if (this.#startTask !== null) {
        throw new BriosaLifecycleError('client-start-in-progress');
      }
      if (this.#stopTask !== null) {
        throw new BriosaLifecycleError('client-stop-in-progress');
      }
      return await operation(this.#requireSession());
    }, signal);
  }
  async #refreshApplicationState(
    session: Session,
    signal?: AbortSignal,
  ): Promise<SpatialAnalyzerLifecycleState> {
    try {
      const state = mapApplicationState(
        await session.transport.getApplicationState(signal),
      );
      session.applicationState = state;
      return state;
    } catch (error) {
      throw mapTransportFailure(error, session.applicationState);
    }
  }

  #ensureApplicationState(
    session: Session,
    signal?: AbortSignal,
  ): Promise<SpatialAnalyzerLifecycleState> {
    return session.applicationState === null
      ? this.#refreshApplicationState(session, signal)
      : Promise.resolve(session.applicationState);
  }

  async #refreshSdkState(
    session: Session,
    signal?: AbortSignal,
  ): Promise<SpatialAnalyzerSdkLifecycleState> {
    try {
      const state = mapSdkState(await session.transport.getSdkState(signal));
      updateSdkState(session, state);
      return state;
    } catch (error) {
      throw mapTransportFailure(error, session.applicationState);
    }
  }

  #ensureSdkState(
    session: Session,
    signal?: AbortSignal,
  ): Promise<SpatialAnalyzerSdkLifecycleState> {
    return session.sdkState === null
      ? this.#refreshSdkState(session, signal)
      : Promise.resolve(session.sdkState);
  }

  #getOrCreateStopTask(): Promise<void> {
    if (this.#stopTask === null) {
      const task = this.#stopInner(this.#startTask);
      this.#stopTask = task;
      void task
        .finally(() => {
          if (this.#stopTask === task) this.#stopTask = null;
        })
        .catch(() => undefined);
    }
    return this.#stopTask;
  }

  async #stopInner(pendingStart: Promise<void> | null): Promise<void> {
    if (pendingStart !== null) {
      try {
        await pendingStart;
      } catch {
        // Startup reports its own failure. A published session still needs cleanup.
      }
    }
    const session = await this.#withLock(() => {
      const current = this.#session;
      this.#session = null;
      if (current !== null) {
        current.commandAdmissionOpen = false;
        if (current.activeCommands === 0) current.resolveCommandsDrained?.();
      }
      return current;
    });
    if (session === null) return;
    await session.commandsDrained;
    try {
      await this.#stopSdkBestEffort(session);
    } finally {
      await closeOwnedResources(session.transport, session.server);
    }
  }

  async #stopSdkBestEffort(session: Session): Promise<void> {
    try {
      const state = await this.#ensureSdkState(session);
      if (state.sdkGeneration !== null && state.sdkState !== 'stopped') {
        await session.transport.stopSdk(state.sdkGeneration);
      }
    } catch (error) {
      if (!(error instanceof BriosaError) && !isServiceError(error))
        throw error;
    }
  }

  async #withLock<T>(
    operation: () => T | Promise<T>,
    signal?: AbortSignal,
  ): Promise<T> {
    const previous = this.#lockTail;
    let release!: () => void;
    const held = new Promise<void>((resolvePromise) => {
      release = resolvePromise;
    });
    // A cancelled waiter must never let the next one bypass the current owner.
    this.#lockTail = previous.then(() => held);
    try {
      await waitForCaller(previous, signal);
      if (signal?.aborted) throw new BriosaCallAbortedError(signal.reason);
      return await operation();
    } finally {
      release();
    }
  }

  #requireSession(): Session {
    if (this.#session === null) {
      throw new BriosaLifecycleError('client-not-started');
    }
    return this.#session;
  }

  #ensureOpen(): void {
    if (this.#finallyDisposed) {
      throw new BriosaLifecycleError('client-finally-disposed');
    }
  }
}

export function createBriosaClient(
  options: BriosaClientOptions = {},
): BriosaClient {
  return new BriosaClientImplementation(options);
}

export function getWorkingDirectory(
  client: BriosaClient,
  options: BriosaCallOptions = {},
): Promise<string> {
  if (!(client instanceof BriosaClientImplementation)) {
    return Promise.reject(
      new TypeError('client must be created by createBriosaClient().'),
    );
  }
  return client[getWorkingDirectoryInternal](options);
}

/** @internal Shared admission and error mapping for handwritten MP functions. */
export function invokeClientOperation<TRequest, TResponse>(
  client: BriosaClient,
  service: string,
  rpc: string,
  request: TRequest,
  requestCodec: OperationCodec<TRequest>,
  responseCodec: OperationCodec<TResponse>,
  options: BriosaCallOptions = {},
): Promise<TResponse> {
  if (!(client instanceof BriosaClientImplementation)) {
    return Promise.reject(
      new TypeError('client must be created by createBriosaClient().'),
    );
  }
  return client[invokeOperationInternal](
    service,
    rpc,
    request,
    requestCodec,
    responseCodec,
    options,
  );
}

function createSession(
  server: OwnedServer,
  transport: ClientTransport,
  snapshot: BriosaServerSnapshot,
  admissionAwaitsPublication: boolean,
): Session {
  return {
    server,
    transport,
    snapshot,
    applicationState: null,
    sdkState: null,
    startupCompleted: false,
    admissionAwaitsPublication,
    commandAdmissionOpen: false,
    activeCommands: 0,
    commandsDrained: Promise.resolve(),
    resolveCommandsDrained: null,
  };
}

function updateSdkState(
  session: Session,
  state: SpatialAnalyzerSdkLifecycleState,
): void {
  session.sdkState = state;
  refreshCommandAdmission(session);
}

function updateSnapshot(
  session: Session,
  snapshot: BriosaServerSnapshot,
): void {
  session.snapshot = snapshot;
  refreshCommandAdmission(session);
}

function publishStartup(session: Session): void {
  session.startupCompleted = true;
  refreshCommandAdmission(session);
}

function refreshCommandAdmission(session: Session): void {
  session.commandAdmissionOpen =
    (!session.admissionAwaitsPublication || session.startupCompleted) &&
    session.snapshot.readyForMp &&
    session.sdkState?.readyForMp === true;
}

// Every successful major-3 result carries its MP execution details, and every
// success is checked, whether or not the caller observes it (C1): SUCCEEDED
// with MP code 2, or PARTIAL_SUCCESS with MP code 4. Anything else breaks the
// protocol contract. A partial success is a success, so it is reported here and
// never thrown or retried. The observer runs after this check and before the
// outputs are mapped, so it sees the completion even if mapping then fails.
function reportMpCompletion(
  response: unknown,
  onMpCompletion: ((completion: MpCompletion) => void) | undefined,
): void {
  const execution = (
    response as { readonly execution?: WireMpExecutionDetails } | undefined
  )?.execution;
  if (execution === undefined) {
    throw new BriosaProtocolError('mp-completion-missing');
  }
  const completion = mpCompletion(execution);
  if (completion === null) {
    throw new BriosaProtocolError('mp-completion-invalid');
  }
  onMpCompletion?.(completion);
}

function mpCompletion(execution: WireMpExecutionDetails): MpCompletion | null {
  if (
    execution.state === MpExecutionState.MP_EXECUTION_STATE_SUCCEEDED &&
    execution.mpResultCode === 2
  ) {
    return { state: 'succeeded', mpResultCode: 2 };
  }
  if (
    execution.state === MpExecutionState.MP_EXECUTION_STATE_PARTIAL_SUCCESS &&
    execution.mpResultCode === 4
  ) {
    return { state: 'partialSuccess', mpResultCode: 4 };
  }
  return null;
}

function requireGeneration(
  generation: number | null,
  diagnosticCode: string,
): number {
  if (generation === null || generation <= 0) {
    throw new BriosaLifecycleError(diagnosticCode);
  }
  return generation;
}

function mapTransportFailure(
  error: unknown,
  applicationState: SpatialAnalyzerLifecycleState | null,
): Error {
  if (error instanceof BriosaError) {
    return error;
  }
  return isServiceError(error)
    ? mapServiceError(error, applicationState)
    : error instanceof Error
      ? error
      : new Error('Briosa transport operation failed.', { cause: error });
}

async function closeOwnedResources(
  transport: ClientTransport | null,
  server: OwnedServer | null,
): Promise<void> {
  try {
    transport?.close();
  } finally {
    await server?.close();
  }
}

function waitForCaller<T>(
  task: Promise<T>,
  signal: AbortSignal | undefined,
): Promise<T> {
  if (signal === undefined) return task;
  if (signal.aborted) {
    return Promise.reject(new BriosaCallAbortedError(signal.reason));
  }
  return new Promise<T>((resolvePromise, reject) => {
    const aborted = (): void => {
      signal.removeEventListener('abort', aborted);
      reject(new BriosaCallAbortedError(signal.reason));
    };
    signal.addEventListener('abort', aborted, { once: true });
    void task.then(
      (value) => {
        signal.removeEventListener('abort', aborted);
        resolvePromise(value);
      },
      (error: unknown) => {
        signal.removeEventListener('abort', aborted);
        reject(
          error instanceof Error
            ? error
            : new Error('Briosa startup failed.', { cause: error }),
        );
      },
    );
  });
}

function abortableDelay(
  milliseconds: number,
  signal: AbortSignal,
): Promise<void> {
  return new Promise<void>((resolvePromise, reject) => {
    if (signal.aborted) {
      reject(new BriosaCallAbortedError(signal.reason));
      return;
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', aborted);
      resolvePromise();
    }, milliseconds);
    const aborted = (): void => {
      clearTimeout(timer);
      reject(new BriosaCallAbortedError(signal.reason));
    };
    signal.addEventListener('abort', aborted, { once: true });
  });
}
