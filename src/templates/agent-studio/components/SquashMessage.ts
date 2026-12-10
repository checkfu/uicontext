import { Component, Mount } from "effect/ui"
import type { Html } from "effect/ui/html"
import { Effect } from "effect"
import * as stylex from "@stylexjs/stylex"
import { buttonStyle } from "../../../Button.ts"
import { liveRegion, sx } from "../../../Sx.ts"
import { color, corner, density, family, font, leading, space, stroke, weight } from "../../../tokens.stylex.ts"
import type { CommitMessage } from "../domain/Workspace.ts"

// The message the pull request's squash commit will carry. The agent writes it from the change and
// rewrites it after each push; once the person edits it, it's theirs and the agent leaves it alone.

const styles = stylex.create({
	box: { display: "flex", flexDirection: "column", gap: space.xs, padding: space.md, borderRadius: corner.control, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, minWidth: 0 },
	head: { display: "flex", alignItems: "center", gap: space.sm, minBlockSize: density.control },
	title: { margin: 0, flexGrow: 1, fontSize: font.sm, fontWeight: weight.semibold },
	by: { fontSize: font.xs, color: color.muted },
	text: { margin: 0, whiteSpace: "pre-wrap", overflowWrap: "anywhere", fontFamily: family.mono, fontSize: font.xs, lineHeight: leading.prose, color: color.fg },
	summary: { fontWeight: weight.semibold },
	writing: { margin: 0, fontSize: font.sm, color: color.muted },
	failed: { margin: 0, fontSize: font.sm, color: color.danger },
	form: { display: "flex", flexDirection: "column", gap: space.sm },
	field: {
		inlineSize: "100%", boxSizing: "border-box", minBlockSize: 120, resize: "vertical", paddingInline: space.md, paddingBlock: space.sm,
		borderRadius: corner.control, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.lineStrong, backgroundColor: color.app, color: color.fg,
		fontFamily: family.mono, fontSize: { default: font.xs, "@media (pointer: coarse)": "1rem" }, lineHeight: leading.prose,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	actions: { display: "flex", gap: space.xs, justifyContent: "flex-end" },
})

/** The field takes focus with the caret at the end, so the person adds to the agent's text. */
const FocusAtEnd = Mount.make("AgentStudio.SquashMessageFocus", { args: {} }, (node: HTMLTextAreaElement) =>
	Effect.sync(() => {
		node.focus({ preventScroll: true })
		node.setSelectionRange(node.value.length, node.value.length)
		return Component.noop
	}))

const BY = { writing: "Writing…", written: "Written by the agent", edited: "Yours", failed: "" } as const

export interface SquashMessageOptions<M> {
	readonly message: CommitMessage
	/** the text while the person edits it; null when not editing */
	readonly draft: string | null
	readonly canEdit: boolean
	readonly saving: boolean
	readonly onEdit: M
	readonly onInput: (text: string) => M
	readonly onSave: M
	readonly onCancel: M
}

export const SquashMessage = <M>(h: Html.H<M>, o: SquashMessageOptions<M>) =>
	o.draft !== null
		? h.form.key("squash-edit").attrs({ "aria-label": "Edit the squash commit message", ...sx(styles.form) }).on("submit", o.onSave, { preventDefault: true }).children(
			h.textarea.attrs({ "aria-label": "Squash commit message", rows: "6", placeholder: "A summary line, a blank line, then the why", ...sx(styles.field) })
				.value(o.draft).onMount(FocusAtEnd({})).on("input", ({ value }) => o.onInput(value)),
			h.div.attrs(sx(styles.actions)).children(
				h.button.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" })) }).on("click", o.onCancel).children("Cancel"),
				h.button.attrs({ type: "submit", "aria-disabled": o.saving ? "true" : undefined, ...sx(...buttonStyle({ size: "sm", tone: "primary" })) }).children(o.saving ? "Saving…" : "Save"),
			),
		)
		: h.section.key("squash").attrs({ "aria-label": "Squash commit message", "data-commit-message": o.message.state, ...sx(styles.box) }).children(
			h.div.attrs(sx(styles.head)).children(
				h.h3.attrs(sx(styles.title)).children("Squash commit message"),
				BY[o.message.state] !== "" && h.span.attrs(sx(styles.by)).children(BY[o.message.state]),
				o.canEdit && o.message.state !== "writing" && h.button.attrs({ type: "button", "aria-label": "Edit the squash commit message", ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" })) })
					.on("click", o.onEdit).children(o.message.state === "failed" ? "Write one" : "Edit"),
			),
			h.p.attrs({ role: "status", ...sx(liveRegion.quiet, styles.writing) }).children(o.message.state === "writing" ? "The agent is writing it from the change." : null),
			o.message.state === "writing"
				? null
				: o.message.state === "failed"
					? h.p.attrs(sx(styles.failed)).children(`The agent couldn’t write one${o.message.reason === undefined ? "" : `: ${o.message.reason}`}. Merging uses the host’s own message unless you write one.`)
					: h.p.attrs(sx(styles.text)).children(
						h.strong.attrs(sx(styles.summary)).children(o.message.text.split("\n")[0] ?? ""),
						o.message.text.includes("\n") ? o.message.text.slice(o.message.text.indexOf("\n")) : null,
					),
		)
