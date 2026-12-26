import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { create } from "zustand";

import type { SnoozeChoice } from "./Sidebar.snooze";

export type SnoozeUntilSettledInput = {
  readonly environmentId: EnvironmentId;
  /** The threads being snoozed; they cannot wait on themselves. */
  readonly excludeThreadIds: ReadonlyArray<ThreadId>;
};
type Request = SnoozeUntilSettledInput & {
  /** Remounts the picker for a new request, so it starts empty. */
  readonly id: number;
  readonly resolve: (choice: SnoozeChoice | null) => void;
};
export const useSnoozeUntilSettledRequest = create<{ request: Request | null }>(() => ({
  request: null,
}));
let nextRequestId = 0;

/** Asks which threads to wait on; resolves with a snooze that carries them and its cap. */
export function requestSnoozeUntilSettled(
  input: SnoozeUntilSettledInput,
): Promise<SnoozeChoice | null> {
  useSnoozeUntilSettledRequest.getState().request?.resolve(null);
  nextRequestId += 1;
  const id = nextRequestId;
  return new Promise((resolve) =>
    useSnoozeUntilSettledRequest.setState({ request: { ...input, id, resolve } }),
  );
}

export function finishSnoozeUntilSettled(choice: SnoozeChoice | null) {
  const request = useSnoozeUntilSettledRequest.getState().request;
  useSnoozeUntilSettledRequest.setState({ request: null });
  request?.resolve(choice);
}
