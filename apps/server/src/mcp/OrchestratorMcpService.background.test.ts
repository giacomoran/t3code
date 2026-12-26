import { expect, it } from "@effect/vitest";
import { CommandId, EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import * as McpToolkitSupport from "../../testkit/McpToolkitSupport.ts";
import * as ThreadManagement from "../orchestration-v2/ThreadManagementService.ts";
import { descriptorOf } from "../peer/PeerLinks.testkit.ts";
import * as ProjectService from "../project/ProjectService.ts";
import * as Schedules from "../scheduledTasks/ScheduledTaskService.ts";
import type { McpInvocationScope } from "./McpInvocationContext.ts";
import * as Mcp from "./OrchestratorMcpService.ts";

const environment = descriptorOf("background-test", "Background test");

const layerCore = McpToolkitSupport.makeMcpTestBaseLayer({
  prefix: "t3-mcp-background-test-",
  name: "mcp-background-test",
  environmentDescriptor: environment,
});
const layerWithMcp = Layer.provideMerge(Mcp.layer, layerCore);

const client: McpInvocationScope = {
  environmentId: EnvironmentId.make("background-test"),
  requestNamespace: "client",
  thread: undefined,
  client: { sessionId: "client", label: "Test", access: "full-access" },
  capabilities: new Set(["orchestration"]),
  issuedAt: 1,
};

it.effect("wires gateScript and background through schedule_task and list_scheduled_tasks", () =>
  Effect.gen(function* () {
    const projects = yield* ProjectService.ProjectService;
    const project = yield* projects.create({
      commandId: CommandId.make("cmd-create-project"),
      projectId: ProjectId.make("project"),
      workspaceRoot: process.cwd(),
      title: "Test Project",
      defaultModelSelection: { instanceId: ProviderInstanceId.make("codex"), model: "test" },
    });
    const mcp = yield* Mcp.OrchestratorMcpService;
    const created = yield* mcp.scheduleTask(client, {
      projectId: project.id,
      title: "Nightly check",
      prompt: "Check nightly CI",
      schedule: { type: "interval", everyMs: 60_000 },
      gateScript: "test -f /tmp/flag",
      background: true,
    });
    expect(created.gateScript).toBe("test -f /tmp/flag");
    expect(created.background).toBe(true);

    const listed = yield* mcp.listScheduledTasks(client, {
      projectId: project.id,
    });
    expect(listed.tasks).toHaveLength(1);
    expect(listed.tasks[0]?.gateScript).toBe("test -f /tmp/flag");
    expect(listed.tasks[0]?.background).toBe(true);

    const updated = yield* mcp.updateScheduledTask(client, {
      scheduledTaskId: created.scheduledTaskId,
      gateScript: null,
      background: false,
    });
    expect(updated.gateScript).toBeUndefined();
    expect(updated.background).toBeUndefined();

    const relisted = yield* mcp.listScheduledTasks(client, {
      scheduledTaskId: created.scheduledTaskId,
    });
    expect(relisted.tasks[0]?.gateScript).toBeUndefined();
    expect(relisted.tasks[0]?.background).toBeUndefined();
  }).pipe(Effect.provide(layerWithMcp)),
);

it.effect(
  "marks background threads on create, surfaces on attention request, and re-hides on settle",
  () =>
    Effect.gen(function* () {
      const threads = yield* ThreadManagement.ThreadManagementService;
      const schedules = yield* Schedules.ScheduledTaskService;
      const threadId = ThreadId.make("thread-bg-lifecycle");

      yield* threads.dispatch({
        type: "thread.create",
        commandId: CommandId.make("cmd-create-bg"),
        threadId,
        projectId: ProjectId.make("project"),
        title: "Autonomous fix",
        modelSelection: { instanceId: ProviderInstanceId.make("codex"), model: "test" },
        runtimeMode: "full-access",
        interactionMode: "default",
        branch: null,
        worktreePath: null,
        background: true,
        createdBy: "agent",
        creationSource: "mcp",
      });

      const createdShell = yield* threads.getThreadShell(threadId);
      expect(createdShell?.background).toBe(true);
      expect(createdShell?.backgroundHiddenAt).not.toBeNull();
      expect(createdShell?.attentionRequestedAt ?? null).toBeNull();

      yield* threads.dispatch({
        type: "thread.metadata.update",
        commandId: CommandId.make("cmd-request-attention"),
        threadId,
        attentionRequested: true,
      });
      const surfacedShell = yield* threads.getThreadShell(threadId);
      expect(surfacedShell?.background).toBe(true);
      expect(surfacedShell?.attentionRequestedAt).not.toBeNull();

      yield* threads.closeThread({
        action: "settle",
        commandId: CommandId.make("cmd-settle-bg"),
        threadId,
        byOwnAgent: false,
      });
      const resettledShell = yield* threads.getThreadShell(threadId);
      expect(resettledShell?.background).toBe(true);
      expect(resettledShell?.attentionRequestedAt ?? null).toBeNull();
      expect(resettledShell?.backgroundHiddenAt).not.toBeNull();

      // Binding a background scheduled task to a normal thread marks it background.
      const boundThreadId = ThreadId.make("thread-bg-bound");
      yield* threads.dispatch({
        type: "thread.create",
        commandId: CommandId.make("cmd-create-normal"),
        threadId: boundThreadId,
        projectId: ProjectId.make("project"),
        title: "Normal thread",
        modelSelection: { instanceId: ProviderInstanceId.make("codex"), model: "test" },
        runtimeMode: "full-access",
        interactionMode: "default",
        branch: null,
        worktreePath: null,
        createdBy: "user",
        creationSource: "web",
      });
      yield* schedules.upsert({
        title: "Background bound task",
        prompt: "Check status",
        projectId: ProjectId.make("project"),
        threadId: boundThreadId,
        schedule: { type: "interval", everyMs: 60_000 },
        enabled: true,
        background: true,
        workspaceStrategy: { type: "root" },
        modelSelection: { instanceId: ProviderInstanceId.make("codex"), model: "test" },
        runtimeMode: "full-access",
        interactionMode: "default",
      });
      const boundShell = yield* threads.getThreadShell(boundThreadId);
      expect(boundShell?.background).toBe(true);
      expect(boundShell?.backgroundHiddenAt).not.toBeNull();
    }).pipe(Effect.provide(layerCore)),
);
