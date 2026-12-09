import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { EventTriggers } from "../../../../src/EventTriggers.ts"
import { sx } from "../../../../src/Sx.ts"
import { space } from "../../../../src/tokens.stylex.ts"
import { longTitle } from "../_shared/worst-data.ts"

const styles = stylex.create({ stack: { display: "grid", gap: space.xl, inlineSize: "min(100%, 30rem)", containerType: "inline-size" } })

const now = "2026-11-30T13:45:00.000Z"

// a name with nowhere to break, a long address and filter, a failing poll, no connections, and a refusal
export const EventTriggersWorstCase = <M>(h: Html.H<M>) =>
	h.div.attrs(sx(styles.stack)).children(EventTriggers(h, {
		key: "worst",
		props: {
			now, apps: [{ id: "any", name: "Any service", events: "*" }], sources: [],
			events: Array.from({ length: 6 }, (_, i) => ({ id: `e${i}`, trigger: "t-long", kind: `record.updated.field_${"x".repeat(30)}`, stage: i % 3 === 0 ? "failed" as const : "taken" as const, at: "2026-11-30T13:40:00Z", preview: longTitle })),
			outcome: { _tag: "Refused", request: "t-long", reason: "Only the person who added a trigger can remove it. Ask Christopher Alexander Montgomery III." },
			triggers: [
				{ id: "t-long", label: `Trigger_${"x".repeat(60)}`, source: "hook", app: longTitle, events: Array.from({ length: 8 }, (_, i) => `event.kind_${i}`).join(", "), stage: "listening", address: `https://example.com/hooks/${"a".repeat(80)}` },
				{ id: "t-fail", label: "Nightly export", source: "poll", app: "Warehouse", events: "*", stage: "failing", tool: "recent_rows", every: 60, reason: longTitle },
			],
		},
	}))

export const example = { title: "Worst case" }
