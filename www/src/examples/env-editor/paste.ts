import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Button } from "../../../../src/Button.ts"
import { EnvEditor, EnvVar } from "../../../../src/EnvEditor.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, corner, font, leading, space, family } from "../../../../src/tokens.stylex.ts"

const styles = stylex.create({
	wrap: { display: "grid", gap: space.lg, inlineSize: "min(100%, 44rem)" },
	file: { margin: 0, padding: space.md, borderRadius: corner.control, backgroundColor: color.app, fontFamily: family.mono, fontSize: font.xs, lineHeight: leading.prose, whiteSpace: "pre-wrap", overflowWrap: "anywhere", color: color.fg },
	foot: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.md },
	note: { margin: 0, fontSize: font.sm, color: color.muted },
})

// copy this, then paste it into the empty name field below
const dotenv = `# an MCP server's settings
export GITHUB_TOKEN="ghp_exampleOnly000"
SEARCH_INDEX=issues-v2   # the index to query
MAX_RESULTS=25
ALLOWED-ORIGINS=*`

const Message = UiSchema.TaggedEnum({ Edited: { vars: Schema.Array(EnvVar), valid: Schema.Boolean }, ClickedSave: {} })

export const ToolSettings = Html.component({
	name: "ToolSettings",
	model: Schema.Struct({ vars: Schema.Array(EnvVar), valid: Schema.Boolean, saved: Schema.Boolean }),
	message: Message,
}).make({
	init: () => ({ vars: [], valid: true, saved: false }),
	update: {
		Edited: ($, { vars, valid }) => $.evolve({ vars, valid, saved: false }),
		ClickedSave: ($) => ($.model.valid ? $.evolve({ saved: true }) : $.model),
	},
	view: (h, model) =>
		h.div.attrs(sx(styles.wrap)).children(
			h.pre.attrs({ "aria-label": "A .env file to paste", tabindex: "0", ...sx(styles.file) }).children(dotenv),
			EnvEditor(h, {
				key: "tool",
				props: { id: "tool", label: "Tool settings", value: model.vars },
				onEmit: { RequestedChange: ({ value, valid }) => Message.Edited({ vars: value, valid }) },
			}),
			h.div.attrs(sx(styles.foot)).children(
				Button(h, { tone: "primary" }).disabled(!model.valid).on("click", Message.ClickedSave()).children("Save settings"),
				h.p.attrs({ role: "status", ...sx(styles.note) }).children(model.saved ? "Saved. The tool restarts with them." : model.valid ? "" : "Fix the marked rows to save."),
			),
		),
})

export const example = { uses: "button", title: "Pasting a .env file", description: "Copy the file and paste it into the name field. The dash in ALLOWED-ORIGINS is marked, and Save waits until it's fixed.", order: 1 }
