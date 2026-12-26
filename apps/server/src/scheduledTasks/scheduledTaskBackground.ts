import { ScheduledTaskError, type ScheduledTask } from "@t3tools/contracts/scheduledTask";
import type { ScheduledTaskId } from "@t3tools/contracts/baseSchemas";
import * as NodeSqliteClient from "@t3tools/shared/nodeSqliteClient";
import * as Effect from "effect/Effect";
import type * as SqlClient from "effect/sql/SqlClient";

/**
 * Fork-local storage for scheduled task options (like `background`) so `zxtra`
 * avoids touching upstream numbered SQLite migrations or `scheduled_tasks` columns.
 */
export const ensureScheduledTaskBackgroundTable = (sql: SqlClient.SqlClient) =>
  sql`
    CREATE TABLE IF NOT EXISTS zxtra_scheduled_task_options (
      task_id TEXT PRIMARY KEY REFERENCES scheduled_tasks(task_id) ON DELETE CASCADE,
      background INTEGER NOT NULL DEFAULT 0
    )
  `.pipe(
    Effect.asVoid,
    Effect.mapError(
      (cause) =>
        new ScheduledTaskError({
          message: "Could not initialize scheduled task background options table.",
          cause,
        }),
    ),
  );

export const readScheduledTaskBackgroundMap = (sql: SqlClient.SqlClient) =>
  sql<{ readonly task_id: string; readonly background: number }>`
    SELECT task_id, background FROM zxtra_scheduled_task_options WHERE background = 1
  `.pipe(
    NodeSqliteClient.readOnly,
    Effect.map((rows) => new Set(rows.map((row) => row.task_id))),
    Effect.orElseSucceed(() => new Set<string>()),
  );

export const readScheduledTaskBackground = (sql: SqlClient.SqlClient, taskId: ScheduledTaskId) =>
  sql<{ readonly background: number }>`
    SELECT background FROM zxtra_scheduled_task_options WHERE task_id = ${taskId}
  `.pipe(
    NodeSqliteClient.readOnly,
    Effect.map((rows) => rows[0]?.background === 1),
    Effect.orElseSucceed(() => false),
  );

export const writeScheduledTaskBackground = (
  sql: SqlClient.SqlClient,
  taskId: ScheduledTaskId,
  background: boolean,
) =>
  (background
    ? sql`
        INSERT INTO zxtra_scheduled_task_options (task_id, background)
        VALUES (${taskId}, 1)
        ON CONFLICT (task_id) DO UPDATE SET background = 1
      `
    : sql`DELETE FROM zxtra_scheduled_task_options WHERE task_id = ${taskId}`
  ).pipe(
    Effect.asVoid,
    Effect.mapError(
      (cause) =>
        new ScheduledTaskError({
          message: "Could not save scheduled task background option.",
          taskId,
          cause,
        }),
    ),
  );

export function withScheduledTaskBackground(
  task: ScheduledTask,
  background: boolean,
): ScheduledTask {
  return background ? { ...task, background: true } : task;
}
