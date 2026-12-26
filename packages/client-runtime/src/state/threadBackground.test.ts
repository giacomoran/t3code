import { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { describe, expect, it } from "vite-plus/test";

import type { EnvironmentThreadShell } from "./models.ts";
import { effectiveBackground, threadRaisedHandWhileBackground } from "./threadBackground.ts";
import { deriveThreadListShelves, partitionThreadList } from "./threadList.ts";
import { hasUnseenCompletion } from "./threadStatus.ts";

function makeThread(
  id: string,
  overrides: Partial<EnvironmentThreadShell> = {},
): EnvironmentThreadShell {
  const thread: Partial<EnvironmentThreadShell> = {
    id: ThreadId.make(id),
    environmentId: EnvironmentId.make("env-a"),
    projectId: ProjectId.make("project-a"),
    title: id,
    createdAt: "2026-04-10T00:00:00.000Z",
    updatedAt: "2026-04-10T00:00:00.000Z",
    archivedAt: null,
    settledOverride: null,
    settledAt: null,
    unsettledAt: null,
    snoozedUntil: null,
    snoozedAt: null,
    pinnedAt: null,
    pinOrderKey: null,
    activeOrderKey: null,
    hasPendingApprovals: false,
    hasPendingUserInput: false,
    pendingUserInputAt: null,
    pendingSubagentRequest: null,
    pendingGuestMessageCount: 0,
    hasActionableProposedPlan: false,
    latestUserMessageAt: null,
    latestRun: null,
    runtime: null,
    lineage: { parentThreadId: null, relationshipToParent: null, rootThreadId: ThreadId.make(id) },
    ...overrides,
  };
  return thread as EnvironmentThreadShell;
}

describe("threadBackground", () => {
  it("hides background threads until they raise their hand", () => {
    const hidden = makeThread("bg-idle", {
      background: true,
      backgroundHiddenAt: "2026-04-10T10:00:00.000Z",
    });
    expect(effectiveBackground(hidden)).toBe(true);
    expect(threadRaisedHandWhileBackground(hidden)).toBe(false);

    const completed = makeThread("bg-done", {
      background: true,
      backgroundHiddenAt: "2026-04-10T10:00:00.000Z",
      latestRun: {
        runId: "run-1" as never,
        assistantMessageId: null,
        status: "completed",
        requestedAt: "2026-04-10T10:01:00.000Z",
        startedAt: "2026-04-10T10:01:01.000Z",
        completedAt: "2026-04-10T10:02:00.000Z",
      },
    });
    expect(effectiveBackground(completed)).toBe(true);

    const surfacedByAttention = makeThread("bg-attn", {
      background: true,
      backgroundHiddenAt: "2026-04-10T10:00:00.000Z",
      attentionRequestedAt: "2026-04-10T10:05:00.000Z",
    });
    expect(effectiveBackground(surfacedByAttention)).toBe(false);

    const staleFailure = makeThread("bg-stale-fail", {
      background: true,
      backgroundHiddenAt: "2026-04-10T10:05:00.000Z",
      latestRun: {
        runId: "run-1" as never,
        assistantMessageId: null,
        status: "failed",
        requestedAt: "2026-04-10T10:00:00.000Z",
        startedAt: "2026-04-10T10:00:01.000Z",
        completedAt: "2026-04-10T10:02:00.000Z",
      },
      runtime: {
        status: "failed",
        updatedAt: "2026-04-10T10:02:00.000Z",
      } as EnvironmentThreadShell["runtime"],
    });
    expect(effectiveBackground(staleFailure)).toBe(true);

    const freshFailure = makeThread("bg-fresh-fail", {
      background: true,
      backgroundHiddenAt: "2026-04-10T10:00:00.000Z",
      latestRun: {
        runId: "run-2" as never,
        assistantMessageId: null,
        status: "failed",
        requestedAt: "2026-04-10T10:01:00.000Z",
        startedAt: "2026-04-10T10:01:01.000Z",
        completedAt: "2026-04-10T10:02:00.000Z",
      },
      runtime: {
        status: "failed",
        updatedAt: "2026-04-10T10:02:00.000Z",
      } as EnvironmentThreadShell["runtime"],
    });
    expect(effectiveBackground(freshFailure)).toBe(false);

    const pendingApproval = makeThread("bg-approval", {
      background: true,
      backgroundHiddenAt: "2026-04-10T10:00:00.000Z",
      hasPendingApprovals: true,
    });
    expect(effectiveBackground(pendingApproval)).toBe(false);

    const staleQuestion = makeThread("bg-stale-q", {
      background: true,
      backgroundHiddenAt: "2026-04-10T10:05:00.000Z",
      hasPendingUserInput: true,
      pendingUserInputAt: "2026-04-10T10:01:00.000Z",
    });
    expect(effectiveBackground(staleQuestion)).toBe(true);

    const freshQuestion = makeThread("bg-fresh-q", {
      background: true,
      backgroundHiddenAt: "2026-04-10T10:00:00.000Z",
      hasPendingUserInput: true,
      pendingUserInputAt: "2026-04-10T10:02:00.000Z",
    });
    expect(effectiveBackground(freshQuestion)).toBe(false);

    const subagentRequest = makeThread("bg-subagent", {
      background: true,
      backgroundHiddenAt: "2026-04-10T10:00:00.000Z",
      pendingSubagentRequest: "approval",
    });
    expect(effectiveBackground(subagentRequest)).toBe(false);

    const guestMessage = makeThread("bg-guest", {
      background: true,
      backgroundHiddenAt: "2026-04-10T10:00:00.000Z",
      pendingGuestMessageCount: 1,
    });
    expect(effectiveBackground(guestMessage)).toBe(false);
  });

  it("partitions hidden background threads into the background shelf and keeps them out of other shelves", () => {
    const hiddenWorking = makeThread("bg-working", {
      background: true,
      backgroundHiddenAt: "2026-04-10T10:00:00.000Z",
      runtime: { status: "running", updatedAt: "2026-04-10T10:01:00.000Z" } as never,
    });
    const hiddenSettled = makeThread("bg-settled", {
      background: true,
      backgroundHiddenAt: "2026-04-10T10:00:00.000Z",
      settledOverride: "settled",
      settledAt: "2026-04-10T10:00:00.000Z",
    });
    const surfaced = makeThread("bg-surfaced", {
      background: true,
      backgroundHiddenAt: "2026-04-10T10:00:00.000Z",
      attentionRequestedAt: "2026-04-10T10:05:00.000Z",
    });
    const normal = makeThread("normal");

    const partition = partitionThreadList({
      threads: [hiddenWorking, hiddenSettled, surfaced, normal],
      now: "2026-04-10T10:10:00.000Z",
      workingShelfEnabled: true,
    });

    expect(partition.backgroundThreads.map((t) => t.id).sort()).toEqual([
      "bg-settled",
      "bg-working",
    ]);
    expect(partition.activeThreads.map((t) => t.id)).toContain("bg-surfaced");
    expect(partition.activeThreads.map((t) => t.id)).toContain("normal");
    expect(partition.workingThreads).toEqual([]);
    expect(partition.snoozedThreads).toEqual([]);
    expect(partition.settledThreads).toEqual([]);

    const collapsed = deriveThreadListShelves({
      workingThreads: partition.workingThreads,
      snoozedThreads: partition.snoozedThreads,
      settledThreads: partition.settledThreads,
      backgroundThreads: partition.backgroundThreads,
      workingShelfExpanded: false,
      snoozedShelfExpanded: false,
      settledShelfExpanded: false,
      backgroundShelfExpanded: false,
      workingRouteThreadKey: null,
      parkedRouteThreadKey: "env-a:bg-settled",
      settledLimit: 10,
    });
    expect(collapsed.backgroundCount).toBe(2);
    expect(collapsed.visibleBackgroundThreads.map((t) => t.id)).toEqual(["bg-settled"]);
  });

  it("marks unseen attentionRequestedAt as unread until visited", () => {
    expect(
      hasUnseenCompletion({
        latestRun: null,
        lastVisitedAt: null,
        attentionRequestedAt: "2026-04-10T10:05:00.000Z",
      }),
    ).toBe(true);
    expect(
      hasUnseenCompletion({
        latestRun: null,
        lastVisitedAt: "2026-04-10T10:06:00.000Z",
        attentionRequestedAt: "2026-04-10T10:05:00.000Z",
      }),
    ).toBe(false);
  });
});
