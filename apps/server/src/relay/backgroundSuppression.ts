import type { SubagentRequestAwareness } from "@t3tools/shared/agentAwareness";
import * as DateTime from "effect/DateTime";

import type { AgentAwarenessThread } from "../orchestration-v2/ProjectionStore.ts";

/**
 * Mirrors client-runtime's `effectiveBackground`: a background thread stays
 * silent on mobile push and Live Activity unless it raises its hand.
 */
export function isAgentAwarenessThreadBackgroundHidden(
  thread: AgentAwarenessThread,
  pendingSubagentRequest: SubagentRequestAwareness | null,
): boolean {
  if (thread.background !== true) return false;
  if (thread.attentionRequestedAt != null) return false;
  const hiddenAtMs =
    thread.backgroundHiddenAt == null ? null : DateTime.toEpochMillis(thread.backgroundHiddenAt);
  const request = thread.pendingRuntimeRequest;
  if (request !== null) {
    if (request.kind === "user_input") {
      if (hiddenAtMs === null || DateTime.toEpochMillis(request.createdAt) > hiddenAtMs) {
        return false;
      }
    } else if (request.kind !== "auth_refresh") {
      return false;
    }
  }
  if (pendingSubagentRequest !== null) return false;
  if ((thread.pendingGuestMessageCount ?? 0) > 0) return false;
  if (thread.status === "failed") {
    const failedAt = thread.latestRunCompletedAt ?? thread.updatedAt;
    if (hiddenAtMs === null || DateTime.toEpochMillis(failedAt) > hiddenAtMs) {
      return false;
    }
  }
  return true;
}

export function hasAttentionRequestSinceStart(
  thread: AgentAwarenessThread,
  startedAt: number,
): boolean {
  return (
    thread.attentionRequestedAt != null &&
    DateTime.toEpochMillis(thread.attentionRequestedAt) > startedAt
  );
}
