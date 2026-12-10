import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { ArtifactTabs, type MadeArtifact } from "../../../../src/ArtifactTabs.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, corner, space, stroke } from "../../../../src/tokens.stylex.ts"
import { germanLabel, longTitle } from "../_shared/worst-data.ts"

export const example = {
	title: "Worst case",
	description: "Twelve open tabs with long names, every status, a German title, and a chat that made nothing yet.",
}

const statuses = ["ready", "draft", "failed", "blocked", "deleted", "unavailable", "generating"] as const
const made: ReadonlyArray<MadeArtifact> = [
	{ id: "long", title: longTitle, kind: "document", detail: `${germanLabel} · version 14` },
	...Array.from({ length: 11 }, (_, i) => ({ id: `t${i}`, title: `${germanLabel} ${i + 1}`, kind: ["page", "chart", "pull-request", "code"][i % 4] ?? "file" })),
	...statuses.map((status) => ({ id: `s-${status}`, title: `A ${status} one`, kind: "report", status })),
]

const Message = UiSchema.TaggedEnum({ Did: {} })

const styles = stylex.create({
	rows: { display: "grid", gap: space.md, minWidth: 0 },
	frame: { display: "flex", inlineSize: "100%", blockSize: 280, minWidth: 0, overflow: "hidden", borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.card },
})

export const Worst = Html.component({ name: "ArtifactTabsWorst", model: Schema.Struct({}), message: Message }).make({
	init: () => ({}),
	update: { Did: ($) => $.model },
	view: (h) => h.div.attrs(sx(styles.rows)).children(
		h.div.attrs(sx(styles.frame)).children(ArtifactTabs(h, {
			key: "busy", made, state: { open: ["long", ...made.slice(1, 12).map((a) => a.id)], current: "made-here" },
			onOpen: () => Message.Did(), onShow: () => Message.Did(), onClose: () => Message.Did(), body: (a) => h.p.children(a.title),
		})),
		h.div.attrs(sx(styles.frame)).children(ArtifactTabs(h, {
			key: "none", made: [], state: { open: [], current: "made-here" },
			onOpen: () => Message.Did(), onShow: () => Message.Did(), onClose: () => Message.Did(), body: (a) => h.p.children(a.title),
		})),
	),
})
