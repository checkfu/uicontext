import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { type BackgroundTask, BackgroundTasks } from "../../../../src/BackgroundTasks.ts"
import { refused } from "../../../../src/domain/Outcome.ts"
import { sx } from "../../../../src/Sx.ts"
import { space } from "../../../../src/tokens.stylex.ts"
import { germanLabel, longUrl } from "../_shared/worst-data.ts"

export const example = {
	title: "Worst case",
	description: "A narrow column: a command with no place to break, German, Arabic, a task that failed, one that ran for hours, a refused Stop, and no tasks at all.",
}

const styles = stylex.create({ frame: { display: "grid", gap: space.xl, inlineSize: "min(100%, 300px)" } })

const now = "2026-12-08T23:59:00.000Z"
const tasks: ReadonlyArray<BackgroundTask> = [
	{ id: "url", kind: "command", title: `curl --retry 5 ${longUrl}`, state: "running", startedAt: "2026-12-08T20:11:00.000Z", endedAt: null, output: "" },
	{ id: "de", kind: "subagent", title: germanLabel, state: "failed", startedAt: "2026-12-08T23:50:00.000Z", endedAt: "2026-12-08T23:51:07.000Z", output: "Error: ENOENT: no such file or directory, open 'src/einstellungen/Übersicht.tsx'" },
	{ id: "ar", kind: "subagent", title: "ابحث عن كل لون مكتوب يدويًا في الإعدادات", state: "stopped", startedAt: "2026-12-08T23:58:00.000Z", endedAt: "2026-12-08T23:58:00.000Z", output: "" },
]

export const BackgroundTasksWorstCase = <M>(h: Html.H<M>) =>
	h.div.attrs(sx(styles.frame)).children(
		BackgroundTasks(h, { key: "refused", props: { id: "w1", tasks, now, can: ["stop"], outcome: refused("stop", "The agent already finished; nothing is running.") } }),
		BackgroundTasks(h, { key: "pane", props: { id: "w1", tasks, now, layout: "pane", selected: "de", can: [] } }),
		BackgroundTasks(h, { key: "empty", props: { id: "w2", tasks: [], now, layout: "pane", can: ["stop"] } }),
	)
