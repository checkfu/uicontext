import * as Native from "@effect/ui-native/Native"
import { changedPaths, ReplayInputLogic, ReplayInputMessage, valueOf } from "../ReplayInput.core.ts"
import { Button } from "./Button.ts"
import { TextField } from "./TextField.ts"
import { themed, themeOf } from "./Theme.ts"
import { labels } from "../locale/labels.ts"
import { replayInputLabels } from "../locale/en/replayInput.ts"

export { ReplayInputEvents, ReplayInputProps } from "../ReplayInput.core.ts"

const { t } = labels(replayInputLabels)

// Replay with changes on a phone: the browser's form (../ReplayInput.core.ts) as text fields, an
// edited one saying so in its hint, with Reset and Replay under them.
//
//   ReplayInput(h, { key: run.id, props: { label: "Run of Nov 30", fields },
//     onEmit: { RequestedReplay: ({ values }) => Msg.ReplayedWith({ values }) } })

const styles = themed((t) => ({
	root: { gap: t.space.md, alignSelf: "stretch" },
	title: { ...t.type.control, color: t.color.fg },
	hint: { ...t.type.meta, color: t.color.muted },
	row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "flex-end", gap: t.space.sm },
	count: { ...t.type.meta, color: t.color.muted, flexGrow: 1 },
} as const))

const keyboardOf = (type: string | undefined) => (type === "email" ? "email-address" : type === "number" ? "decimal-pad" : "default")

export const ReplayInput = /* @__PURE__ */ Native.component(ReplayInputLogic).make({
	view: (h, model) => {
		const props = h.props
		const s = styles(themeOf(h))
		const changed = changedPaths(props, model)
		const busy = props.busy === true
		return h.view.style(s.root).prop("testID", "replay-input").prop("accessibilityLabel", props.label).children(
			h.text.style(s.title).prop("role", "heading").children(t(h, "replayInput.title")),
			h.text.style(s.hint).children(props.fields.length === 0 ? t(h, "replayInput.noFields") : t(h, "replayInput.hint")),
			...props.fields.map((f) =>
				TextField(h, {
					key: f.path,
					label: f.label,
					value: valueOf(f, model),
					keyboard: keyboardOf(f.type),
					autoCapitalize: "none",
					// a value that arrived over several lines keeps them, as in the browser's textarea
					multiline: f.value.includes("\n"),
					...(changed.includes(f.path) ? { hint: t(h, "replayInput.changed") } : {}),
					onChange: (value) => ReplayInputMessage.ChangedValue({ path: f.path, value }),
					testID: `replay-input-${f.path}`,
				})),
			props.fields.length > 0 && h.view.style(s.row).children(
				h.text.style(s.count).prop("accessibilityLiveRegion", "polite").children(
					changed.length === 0 ? "" : changed.length === 1 ? t(h, "replayInput.changedOne") : t(h, "replayInput.changedMany", { n: changed.length }),
				),
				changed.length > 0 && Button(h, { label: t(h, "replayInput.reset"), size: "sm", onPress: ReplayInputMessage.ClickedReset(), testID: "replay-input-reset" }),
				Button(h, { label: busy ? t(h, "replayInput.replaying") : t(h, "replayInput.replay"), size: "sm", tone: "primary", disabled: busy, onPress: ReplayInputMessage.ClickedReplay(), testID: "replay-input-replay" }),
			),
		)
	},
})
