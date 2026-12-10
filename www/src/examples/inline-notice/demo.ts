import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { InlineNotice } from "../../../../src/InlineNotice.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, corner, density, font, motion, space, stroke } from "../../../../src/tokens.stylex.ts"

const styles = stylex.create({
	form: { display: "grid", gap: space.sm, inlineSize: "min(100%, 24rem)" },
	label: { fontSize: font.sm, fontWeight: 500 },
	input: {
		minBlockSize: density.control,
		paddingInline: space.md,
		borderWidth: stroke.control,
		borderStyle: "solid",
		borderColor: color.controlLine,
		borderRadius: corner.control,
		backgroundColor: color.panel,
		color: color.fg,
		fontFamily: "inherit",
		fontSize: { default: font.sm, "@media (pointer: coarse)": "1rem" },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	actions: { display: "flex", flexWrap: "wrap", gap: space.sm },
	button: {
		minBlockSize: density.control,
		paddingInline: space.md,
		borderWidth: stroke.control,
		borderStyle: "solid",
		borderColor: color.controlLine,
		borderRadius: corner.control,
		backgroundColor: { default: color.panel, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.sm,
		fontWeight: 500,
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
		transform: { default: "none", ":active": `scale(${motion.press})` },
		transitionProperty: "background-color, transform",
		transitionDuration: motion.fast,
	},
})

const Message = UiSchema.TaggedEnum({ Saved: {}, Failed: {} })

// a settings field: the notice under it says how the last save went, and a screen reader hears it
export const WorkspaceName = Html.component({
	name: "WorkspaceName",
	model: Schema.Struct({ result: Schema.Literals(["none", "saved", "failed"]) }),
	message: Message,
}).make({
	init: () => ({ result: "none" as const }),
	update: { Saved: ($) => $.evolve({ result: () => "saved" as const }), Failed: ($) => $.evolve({ result: () => "failed" as const }) },
	view: (h, model) =>
		h.div.attrs(sx(styles.form)).children(
			h.label.attrs({ for: "workspace-name", ...sx(styles.label) }).children("Workspace name"),
			h.input.attrs({ id: "workspace-name", value: "Harborview Support", "aria-describedby": "workspace-name-notice", ...sx(styles.input) }),
			InlineNotice(h, {
				id: "workspace-name-notice",
				tone: model.result === "failed" ? "danger" : "success",
				text: model.result === "saved" ? "Saved. Everyone sees the new name." : model.result === "failed" ? "Couldn't save. Check your connection and try again." : "",
			}),
			h.div.attrs(sx(styles.actions)).children(
				h.button.attrs({ type: "button", ...sx(styles.button) }).on("click", Message.Saved()).children("Save"),
				h.button.attrs({ type: "button", ...sx(styles.button) }).on("click", Message.Failed()).children("Save while offline"),
			),
		),
})

export const example = { title: "Under a field" }
