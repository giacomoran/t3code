import { ProjectId, RuntimeRequestId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import * as DateTime from "effect/DateTime";
import { describe, expect, it } from "vite-plus/test";

import type { AgentAwarenessThread } from "../orchestration-v2/ProjectionStore.ts";
import {
  hasAttentionRequestSinceStart,
  isAgentAwarenessThreadBackgroundHidden,
} from "./backgroundSuppression.ts";

function makeAwarenessThread(overrides: Partial<AgentAwarenessThread> = {}): AgentAwarenessThread {
  const createdAt = DateTime.makeUnsafe("2026-04-10T10:00:00.000Z");
  return {
    id: ThreadId.make("thread-bg"),
    projectId: ProjectId.make("project-a"),
    creationSource: "mcp",
    archivedAt: null,
    snoozedUntil: null,
    snoozedAt: null,
    pendingGuestMessageCount: 0,
    notificationsMuted: false,
    background: true,
    backgroundHiddenAt: createdAt,
    attentionRequestedAt: null,
    activeRunId: null,
    latestRunId: null,
    hasActionableProposedPlan: false,
    title: "Nightly check",
    lineage: {
      parentThreadId: null,
      relationshipToParent: null,
      rootThreadId: ThreadId.make("thread-bg"),
    },
    modelSelection: {
      instanceId: ProviderInstanceId.make("codex"),
      model: "gpt-5.4",
    },
    settledOverride: null,
    updatedAt: createdAt,
    status: "running",
    activityRunStatus: "running",
    latestRunCompletedAt: null,
    latestRunStopRequested: false,
    latestRunBackgroundWake: false,
    latestRunQuiet: false,
    pendingRuntimeRequest: null,
    pendingBackgroundTasks: [],
    ...overrides,
  };
}

describe("backgroundSuppression", () => {
  it("suppresses starting, running, and routine completed background runs", () => {
    expect(
      isAgentAwarenessThreadBackgroundHidden(makeAwarenessThread({ status: "starting" }), null),
    ).toBe(true);
    expect(
      isAgentAwarenessThreadBackgroundHidden(makeAwarenessThread({ status: "running" }), null),
    ).toBe(true);
    expect(
      isAgentAwarenessThreadBackgroundHidden(
        makeAwarenessThread({
          status: "completed",
          latestRunCompletedAt: DateTime.makeUnsafe("2026-04-10T10:05:00.000Z"),
        }),
        null,
      ),
    ).toBe(true);
  });

  it("releases suppression on attention request, fresh failure, approval, fresh question, or subagent wait", () => {
    const hiddenAt = DateTime.makeUnsafe("2026-04-10T10:05:00.000Z");

    const requested = makeAwarenessThread({
      backgroundHiddenAt: hiddenAt,
      attentionRequestedAt: DateTime.makeUnsafe("2026-04-10T10:06:00.000Z"),
    });
    expect(isAgentAwarenessThreadBackgroundHidden(requested, null)).toBe(false);
    expect(
      hasAttentionRequestSinceStart(
        requested,
        DateTime.toEpochMillis(DateTime.makeUnsafe("2026-04-10T10:00:00.000Z")),
      ),
    ).toBe(true);

    expect(
      isAgentAwarenessThreadBackgroundHidden(
        makeAwarenessThread({
          backgroundHiddenAt: hiddenAt,
          status: "failed",
          latestRunCompletedAt: DateTime.makeUnsafe("2026-04-10T10:04:00.000Z"),
        }),
        null,
      ),
    ).toBe(true);

    expect(
      isAgentAwarenessThreadBackgroundHidden(
        makeAwarenessThread({
          backgroundHiddenAt: hiddenAt,
          status: "failed",
          latestRunCompletedAt: DateTime.makeUnsafe("2026-04-10T10:06:00.000Z"),
        }),
        null,
      ),
    ).toBe(false);

    expect(
      isAgentAwarenessThreadBackgroundHidden(
        makeAwarenessThread({
          backgroundHiddenAt: hiddenAt,
          pendingRuntimeRequest: {
            id: RuntimeRequestId.make("req-approval"),
            kind: "command",
            createdAt: DateTime.makeUnsafe("2026-04-10T10:01:00.000Z"),
          },
        }),
        null,
      ),
    ).toBe(false);

    expect(
      isAgentAwarenessThreadBackgroundHidden(
        makeAwarenessThread({
          backgroundHiddenAt: hiddenAt,
          pendingRuntimeRequest: {
            id: RuntimeRequestId.make("req-q-old"),
            kind: "user_input",
            createdAt: DateTime.makeUnsafe("2026-04-10T10:01:00.000Z"),
          },
        }),
        null,
      ),
    ).toBe(true);

    expect(
      isAgentAwarenessThreadBackgroundHidden(
        makeAwarenessThread({
          backgroundHiddenAt: hiddenAt,
          pendingRuntimeRequest: {
            id: RuntimeRequestId.make("req-q-new"),
            kind: "user_input",
            createdAt: DateTime.makeUnsafe("2026-04-10T10:06:00.000Z"),
          },
        }),
        null,
      ),
    ).toBe(false);

    expect(
      isAgentAwarenessThreadBackgroundHidden(
        makeAwarenessThread({ backgroundHiddenAt: hiddenAt }),
        {
          requestId: "sub-1",
          updatedAt: DateTime.makeUnsafe("2026-04-10T10:06:00.000Z"),
        },
      ),
    ).toBe(false);
  });
});
