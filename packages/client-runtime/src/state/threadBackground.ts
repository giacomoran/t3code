import * as DateTime from "effect/DateTime";

import type { EnvironmentThreadShell, PendingSubagentRequest } from "./models.ts";

interface BackgroundRunLike {
  readonly status?: string;
  readonly requestedAt?: string | null;
  readonly startedAt?: string | null;
  readonly completedAt?: string | null;
}

interface BackgroundRuntimeLike {
  readonly status: string;
  readonly updatedAt?: string;
}

export interface ThreadBackgroundShell {
  readonly source?: Pick<EnvironmentThreadShell["source"], "pendingRuntimeRequest">;
  readonly background?: boolean;
  readonly backgroundHiddenAt?: string | null;
  readonly attentionRequestedAt?: string | null;
  readonly hasPendingApprovals: boolean;
  readonly hasPendingUserInput: boolean;
  readonly pendingUserInputAt?: string | null;
  readonly pendingSubagentRequest?: PendingSubagentRequest | null;
  readonly pendingGuestMessageCount?: number;
  readonly latestRun?: BackgroundRunLike | null;
  readonly runtime?: BackgroundRuntimeLike | null;
}

function pendingQuestionAt(shell: ThreadBackgroundShell): string | null {
  const request = shell.source?.pendingRuntimeRequest;
  return (
    shell.pendingUserInputAt ??
    (request?.kind === "user_input" ? DateTime.formatIso(request.createdAt) : null)
  );
}

function backgroundFailureEdgeAt(shell: ThreadBackgroundShell): string | null | undefined {
  const latestRun = shell.latestRun ?? null;
  if (latestRun?.status === "failed") {
    return latestRun.completedAt ?? latestRun.startedAt ?? latestRun.requestedAt ?? null;
  }
  const runtime = shell.runtime ?? null;
  if (runtime?.status === "error" || runtime?.status === "failed") {
    return runtime.updatedAt ?? null;
  }
  return undefined;
}

/**
 * A background thread stays hidden and silent unless it explicitly requests
 * attention, fails after it was hidden, or waits on human input/approval.
 */
export function threadRaisedHandWhileBackground(shell: ThreadBackgroundShell): boolean {
  if (shell.attentionRequestedAt != null) return true;
  const request = shell.source?.pendingRuntimeRequest;
  if (
    shell.hasPendingApprovals ||
    (request != null && request.kind !== "user_input" && request.kind !== "auth_refresh")
  ) {
    return true;
  }
  const questionAt = pendingQuestionAt(shell);
  if (
    (shell.hasPendingUserInput || request?.kind === "user_input") &&
    (shell.backgroundHiddenAt == null ||
      questionAt == null ||
      !(Date.parse(questionAt) <= Date.parse(shell.backgroundHiddenAt)))
  ) {
    return true;
  }
  if (shell.pendingSubagentRequest != null) return true;
  if ((shell.pendingGuestMessageCount ?? 0) > 0) return true;
  const failedAt = backgroundFailureEdgeAt(shell);
  return (
    failedAt !== undefined &&
    (shell.backgroundHiddenAt == null ||
      (failedAt != null && Date.parse(failedAt) > Date.parse(shell.backgroundHiddenAt)))
  );
}

export function effectiveBackground(shell: ThreadBackgroundShell): boolean {
  if (shell.background !== true) return false;
  return !threadRaisedHandWhileBackground(shell);
}
