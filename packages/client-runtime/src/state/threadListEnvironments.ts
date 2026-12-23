import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { EnvironmentMachineKind } from "@t3tools/contracts/environment";
import {
  resolveEnvironmentMachineKind,
  type ServerConfig,
  type ServerProvider,
} from "@t3tools/contracts/server";
import * as Atom from "effect/reactivity/Atom";

export type ThreadListProvider = Pick<
  ServerProvider,
  "instanceId" | "driver" | "enabled" | "displayName" | "accentColor" | "iconUrl"
> & {
  /** Distinct registry agents have distinct logos; local agents share one fallback glyph. */
  readonly acpRegistryAgentId?: string | undefined;
};

function acpRegistryAgentIdFor(config: ServerConfig, provider: ServerProvider) {
  if (provider.driver !== "acpRegistry") return undefined;
  const instanceConfig = config.settings.providerInstances?.[provider.instanceId]?.config;
  if (instanceConfig === null || typeof instanceConfig !== "object") return undefined;
  if ("source" in instanceConfig && instanceConfig.source === "local") return undefined;
  const agentId = "agentId" in instanceConfig ? instanceConfig.agentId : undefined;
  return typeof agentId === "string" ? agentId.trim() || undefined : undefined;
}

interface ListEnvironment {
  readonly config: ServerConfig;
  readonly isConnected: boolean;
  readonly providers: ReadonlyArray<ThreadListProvider>;
  readonly machineKind: EnvironmentMachineKind;
  readonly threadAutoSettleOptOut: boolean;
  readonly threadNotificationMuting: boolean;
  readonly threadBackgroundMode: boolean;
  readonly threadSnoozeUntilSettled: boolean;
  readonly snoozePresets: ServerConfig["settings"]["snoozePresets"];
}

function sameProviders(
  left: ReadonlyArray<ThreadListProvider>,
  right: ReadonlyArray<ThreadListProvider>,
) {
  return (
    left.length === right.length &&
    left.every((provider, index) => {
      const other = right[index]!;
      return (
        provider.instanceId === other.instanceId &&
        provider.driver === other.driver &&
        provider.enabled === other.enabled &&
        provider.displayName === other.displayName &&
        provider.accentColor === other.accentColor &&
        provider.iconUrl === other.iconUrl &&
        provider.acpRegistryAgentId === other.acpRegistryAgentId
      );
    })
  );
}

function sameSnoozePresets(
  left: ListEnvironment["snoozePresets"],
  right: ListEnvironment["snoozePresets"],
) {
  if (left === right) return true;
  if (left === undefined || right === undefined || left.length !== right.length) return false;
  return left.every((preset, index) => {
    const other = right[index]!;
    if (preset.kind === "after") {
      return other.kind === "after" && preset.minutes === other.minutes;
    }
    return other.kind === "at" && preset.day === other.day && preset.time === other.time;
  });
}

function sameMap<K, V>(left: ReadonlyMap<K, V>, right: ReadonlyMap<K, V>) {
  if (left.size !== right.size) return false;
  for (const [key, value] of left) {
    if (!right.has(key) || right.get(key) !== value) return false;
  }
  return true;
}

function sameSet<T>(left: ReadonlySet<T>, right: ReadonlySet<T>) {
  if (left.size !== right.size) return false;
  for (const value of left) {
    if (!right.has(value)) return false;
  }
  return true;
}

function selectEnvironment(
  config: ServerConfig,
  isConnected: boolean,
  prior: ListEnvironment | undefined,
): ListEnvironment {
  if (prior !== undefined && prior.config === config) {
    return prior.isConnected === isConnected ? prior : { ...prior, isConnected };
  }
  const selectedProviders = config.providers.map((provider) => ({
    instanceId: provider.instanceId,
    driver: provider.driver,
    enabled: provider.enabled,
    displayName: provider.displayName,
    accentColor: provider.accentColor,
    iconUrl: provider.iconUrl,
    acpRegistryAgentId: acpRegistryAgentIdFor(config, provider),
  }));
  const providers =
    prior !== undefined && sameProviders(prior.providers, selectedProviders)
      ? prior.providers
      : selectedProviders;
  const machineKind = resolveEnvironmentMachineKind(config);
  const threadAutoSettleOptOut = config.environment.capabilities.threadAutoSettleOptOut === true;
  const threadNotificationMuting =
    config.environment.capabilities.threadNotificationMuting === true;
  const threadBackgroundMode = config.environment.capabilities.threadBackgroundMode === true;
  const threadSnoozeUntilSettled =
    config.environment.capabilities.threadSnoozeUntilSettled === true;
  const snoozePresets =
    prior !== undefined && sameSnoozePresets(prior.snoozePresets, config.settings.snoozePresets)
      ? prior.snoozePresets
      : config.settings.snoozePresets;
  return {
    config,
    isConnected,
    providers,
    machineKind,
    threadAutoSettleOptOut,
    threadNotificationMuting,
    threadBackgroundMode,
    threadSnoozeUntilSettled,
    snoozePresets,
  };
}

interface ThreadListEnvironments {
  readonly providersByEnvironmentId: Map<EnvironmentId, ReadonlyArray<ThreadListProvider>>;
  readonly machineByEnvironmentId: Map<EnvironmentId, EnvironmentMachineKind>;
  readonly settlementEnvironmentIds: Set<EnvironmentId>;
  readonly snoozeEnvironmentIds: Set<EnvironmentId>;
  readonly pinningEnvironmentIds: Set<EnvironmentId>;
  readonly autoSettleOptOutEnvironmentIds: Set<EnvironmentId>;
  readonly notificationMutingEnvironmentIds: Set<EnvironmentId>;
  readonly backgroundModeEnvironmentIds: Set<EnvironmentId>;
  readonly snoozeUntilSettledEnvironmentIds: Set<EnvironmentId>;
  readonly pinReorderEnvironmentIds: Set<EnvironmentId>;
  readonly activeReorderEnvironmentIds: Set<EnvironmentId>;
  readonly titleRegenerationEnvironmentIds: Set<EnvironmentId>;
  readonly snoozePresetsByEnvironmentId: Map<EnvironmentId, ListEnvironment["snoozePresets"]>;
}

function collectEnvironments(
  environments: ReadonlyMap<EnvironmentId, ListEnvironment>,
  previous?: ThreadListEnvironments,
): ThreadListEnvironments {
  const nextProvidersByEnvironmentId = new Map<EnvironmentId, ReadonlyArray<ThreadListProvider>>();
  const nextMachineByEnvironmentId = new Map<EnvironmentId, EnvironmentMachineKind>();
  // Every protocol-2 server supports these thread actions; they only wait for its config.
  const nextLoadedEnvironmentIds = new Set<EnvironmentId>();
  const nextAutoSettleOptOutEnvironmentIds = new Set<EnvironmentId>();
  const nextNotificationMutingEnvironmentIds = new Set<EnvironmentId>();
  const nextBackgroundModeEnvironmentIds = new Set<EnvironmentId>();
  const nextSnoozeUntilSettledEnvironmentIds = new Set<EnvironmentId>();
  const nextReorderableEnvironmentIds = new Set<EnvironmentId>();
  const nextSnoozePresetsByEnvironmentId = new Map<
    EnvironmentId,
    ListEnvironment["snoozePresets"]
  >();
  for (const [
    id,
    {
      providers,
      machineKind,
      threadAutoSettleOptOut,
      threadNotificationMuting,
      threadBackgroundMode,
      threadSnoozeUntilSettled,
      isConnected,
      snoozePresets,
    },
  ] of environments) {
    nextProvidersByEnvironmentId.set(id, providers);
    nextSnoozePresetsByEnvironmentId.set(id, snoozePresets);
    nextMachineByEnvironmentId.set(id, machineKind);
    nextLoadedEnvironmentIds.add(id);
    if (threadAutoSettleOptOut) nextAutoSettleOptOutEnvironmentIds.add(id);
    if (threadNotificationMuting) nextNotificationMutingEnvironmentIds.add(id);
    if (threadBackgroundMode) nextBackgroundModeEnvironmentIds.add(id);
    if (threadSnoozeUntilSettled) nextSnoozeUntilSettledEnvironmentIds.add(id);
    if (isConnected) nextReorderableEnvironmentIds.add(id);
  }
  const providersByEnvironmentId =
    previous !== undefined &&
    sameMap(previous.providersByEnvironmentId, nextProvidersByEnvironmentId)
      ? previous.providersByEnvironmentId
      : nextProvidersByEnvironmentId;
  const machineByEnvironmentId =
    previous !== undefined && sameMap(previous.machineByEnvironmentId, nextMachineByEnvironmentId)
      ? previous.machineByEnvironmentId
      : nextMachineByEnvironmentId;
  const loadedEnvironmentIds =
    previous !== undefined && sameSet(previous.settlementEnvironmentIds, nextLoadedEnvironmentIds)
      ? previous.settlementEnvironmentIds
      : nextLoadedEnvironmentIds;
  const autoSettleOptOutEnvironmentIds =
    previous !== undefined &&
    sameSet(previous.autoSettleOptOutEnvironmentIds, nextAutoSettleOptOutEnvironmentIds)
      ? previous.autoSettleOptOutEnvironmentIds
      : nextAutoSettleOptOutEnvironmentIds;
  const notificationMutingEnvironmentIds =
    previous !== undefined &&
    sameSet(previous.notificationMutingEnvironmentIds, nextNotificationMutingEnvironmentIds)
      ? previous.notificationMutingEnvironmentIds
      : nextNotificationMutingEnvironmentIds;
  const backgroundModeEnvironmentIds =
    previous !== undefined &&
    sameSet(previous.backgroundModeEnvironmentIds, nextBackgroundModeEnvironmentIds)
      ? previous.backgroundModeEnvironmentIds
      : nextBackgroundModeEnvironmentIds;
  const snoozeUntilSettledEnvironmentIds =
    previous !== undefined &&
    sameSet(previous.snoozeUntilSettledEnvironmentIds, nextSnoozeUntilSettledEnvironmentIds)
      ? previous.snoozeUntilSettledEnvironmentIds
      : nextSnoozeUntilSettledEnvironmentIds;
  const reorderableEnvironmentIds =
    previous !== undefined &&
    sameSet(previous.pinReorderEnvironmentIds, nextReorderableEnvironmentIds)
      ? previous.pinReorderEnvironmentIds
      : nextReorderableEnvironmentIds;
  const snoozePresetsByEnvironmentId =
    previous !== undefined &&
    sameMap(previous.snoozePresetsByEnvironmentId, nextSnoozePresetsByEnvironmentId)
      ? previous.snoozePresetsByEnvironmentId
      : nextSnoozePresetsByEnvironmentId;
  if (
    previous !== undefined &&
    providersByEnvironmentId === previous.providersByEnvironmentId &&
    machineByEnvironmentId === previous.machineByEnvironmentId &&
    loadedEnvironmentIds === previous.settlementEnvironmentIds &&
    autoSettleOptOutEnvironmentIds === previous.autoSettleOptOutEnvironmentIds &&
    notificationMutingEnvironmentIds === previous.notificationMutingEnvironmentIds &&
    backgroundModeEnvironmentIds === previous.backgroundModeEnvironmentIds &&
    snoozeUntilSettledEnvironmentIds === previous.snoozeUntilSettledEnvironmentIds &&
    reorderableEnvironmentIds === previous.pinReorderEnvironmentIds &&
    snoozePresetsByEnvironmentId === previous.snoozePresetsByEnvironmentId
  ) {
    return previous;
  }
  return {
    providersByEnvironmentId,
    machineByEnvironmentId,
    settlementEnvironmentIds: loadedEnvironmentIds,
    snoozeEnvironmentIds: loadedEnvironmentIds,
    pinningEnvironmentIds: loadedEnvironmentIds,
    autoSettleOptOutEnvironmentIds,
    notificationMutingEnvironmentIds,
    backgroundModeEnvironmentIds,
    snoozeUntilSettledEnvironmentIds,
    pinReorderEnvironmentIds: reorderableEnvironmentIds,
    activeReorderEnvironmentIds: reorderableEnvironmentIds,
    titleRegenerationEnvironmentIds: loadedEnvironmentIds,
    snoozePresetsByEnvironmentId,
  };
}

export function createThreadListEnvironmentsAtom(
  configsAtom: Atom.Atom<ReadonlyMap<EnvironmentId, ServerConfig>>,
  connectedEnvironmentIdsAtom: Atom.Atom<ReadonlyArray<EnvironmentId>>,
) {
  let previous = new Map<EnvironmentId, ListEnvironment>();
  let result = collectEnvironments(previous);
  return Atom.make((get) => {
    const configs = get(configsAtom);
    const connectedEnvironmentIds = new Set(get(connectedEnvironmentIdsAtom));
    const next = new Map<EnvironmentId, ListEnvironment>();
    let changed = configs.size !== previous.size;
    for (const [id, config] of configs) {
      const prior = previous.get(id);
      const selected = selectEnvironment(config, connectedEnvironmentIds.has(id), prior);
      const unchanged =
        prior !== undefined &&
        prior.providers === selected.providers &&
        prior.machineKind === selected.machineKind &&
        prior.isConnected === selected.isConnected &&
        prior.snoozePresets === selected.snoozePresets &&
        prior.threadAutoSettleOptOut === selected.threadAutoSettleOptOut &&
        prior.threadNotificationMuting === selected.threadNotificationMuting &&
        prior.threadBackgroundMode === selected.threadBackgroundMode &&
        prior.threadSnoozeUntilSettled === selected.threadSnoozeUntilSettled;
      next.set(id, selected);
      if (!unchanged) changed = true;
    }
    previous = next;
    if (changed) {
      result = collectEnvironments(next, result);
    }
    return result;
  }).pipe(Atom.withLabel("thread-list-environments"));
}
