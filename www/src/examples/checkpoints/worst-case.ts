import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { type Checkpoint, Checkpoints } from "../../../../src/Checkpoints.ts"
import { refused } from "../../../../src/domain/Outcome.ts"
import { sx } from "../../../../src/Sx.ts"
import { space } from "../../../../src/tokens.stylex.ts"
import { germanLabel, longUrl } from "../_shared/worst-data.ts"

export const example = {
	title: "Worst case",
	description: "A narrow column: a prompt with no place to break, German, Arabic, 1,284 files, a turn that didn't settle, a refused restore, one blocked and one empty list.",
}

const styles = stylex.create({ frame: { display: "grid", gap: space.xl, inlineSize: "min(100%, 300px)" } })

const checkpoints: ReadonlyArray<Checkpoint> = [
	{ id: "c0", turn: 0, files: 0 },
	{ id: "c1", turn: 1, prompt: longUrl, files: 1, at: "2026-12-07T09:06:00.000Z" },
	{ id: "c2", turn: 2, prompt: germanLabel, files: 1284, at: "2026-12-07T09:11:00.000Z" },
	{ id: "c3", turn: 3, prompt: "أعد المحاولة عند انتهاء مهلة التخزين، ثلاث مرات على الأكثر", files: 3, at: "2026-12-07T09:15:00.000Z" },
	{ id: "c47", turn: 47, prompt: "🎉", files: 12, at: "2026-12-08T23:59:00.000Z" },
]

export const CheckpointsWorstCase = <M>(h: Html.H<M>) =>
	h.div.attrs(sx(styles.frame)).children(
		Checkpoints(h, {
			key: "dirty",
			props: { id: "w1", checkpoints, current: "c47", dirty: true, can: ["restore", "fork"], outcome: refused("restore:c2", "The branch moved on the server. Pull it first."), timeZone: "UTC" },
		}),
		Checkpoints(h, { key: "blocked", props: { id: "w2", checkpoints: checkpoints.slice(0, 2), current: "c1", blocked: "The agent is working. Stop it to restore or fork.", can: ["restore", "fork"] } }),
		Checkpoints(h, { key: "empty", props: { id: "w3", checkpoints: [], can: ["restore"] } }),
	)
