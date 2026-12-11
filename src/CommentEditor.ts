import { Component, Mount } from "effect/ui"
import { Html } from "effect/ui/html"
import { Effect, Schema } from "effect"
import * as stylex from "@stylexjs/stylex"
import { CommentEditorLogic, CommentEditorMessage, commentBlockTypes, mentionOptionsOf } from "./CommentEditor.core.ts"
import { Editor } from "./Editor.ts"
import { editor } from "./editor.stylex.ts"
import { only } from "./Emit.ts"
import { sx } from "./Sx.ts"
import { color, corner, density, leading, motion, space, stroke } from "./tokens.stylex.ts"

// The box a comment is written in, in a browser: the kit's Editor, compact, inside a field's frame.
// Mod+Enter posts. Comments loads this module with its first box (Component.lazy), so a page with
// comments doesn't wait for the editor; ./CommentEditor.core.ts has the rules.

export { CommentEditorEvents, CommentEditorProps } from "./CommentEditor.core.ts"

const styles = stylex.create({
	// the plain box's frame (Comments' textarea), so nothing moves when this one takes its place
	field: {
		boxSizing: "border-box",
		width: "100%",
		minHeight: density.field,
		maxHeight: 320,
		overflowY: "auto",
		overscrollBehavior: "contain",
		paddingBlock: space.sm,
		paddingInline: space.md,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: { default: color.controlLine, ":has(:focus-visible)": color.focusRing },
		borderRadius: corner.control,
		backgroundColor: color.panel,
		color: color.fg,
		lineHeight: leading.body,
		cursor: "text",
		outline: { default: "none", ":has(:focus-visible)": `${stroke.focus} solid ${color.focusRing}` },
		// over the hairline: one ring
		outlineOffset: `calc(-1 * ${stroke.hairline})`,
		transitionProperty: "border-color",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
	},
	bare: {
		minHeight: "4lh",
		maxHeight: "40dvh",
		paddingBlock: 0,
		paddingInline: 0,
		borderWidth: 0,
		backgroundColor: "transparent",
		lineHeight: leading.body,
		outline: { default: "none", ":has(:focus-visible)": "none" },
	},
})

/**
 * Focus in the editor, the caret after its last word, once it's live (until then a static copy
 * shows and the editable root is hidden): someone was typing in the plain box it replaced.
 */
const TakeFocus = /* @__PURE__ */ Mount.make("CommentEditor.TakeFocus", { args: { take: Schema.Boolean } }, (node: HTMLElement, { take }) =>
	Effect.callback<typeof Component.noop>((resume) => {
		// only if focus fell to the page when the plain box went: never away from something else
		const lost = () => document.activeElement === null || document.activeElement === document.body
		if (!take || !lost()) return resume(Effect.succeed(Component.noop))
		const focusWhenLive = () => {
			const editable = node.querySelector<HTMLElement>("[data-editor]")
			if (editable === null || editable.offsetParent === null) return false
			if (!lost()) return true
			editable.focus()
			const range = document.createRange()
			range.selectNodeContents(editable)
			range.collapse(false)
			document.getSelection()?.removeAllRanges()
			document.getSelection()?.addRange(range)
			return true
		}
		if (focusWhenLive()) return resume(Effect.succeed(Component.noop))
		const watch = new MutationObserver(() => {
			if (!focusWhenLive()) return
			watch.disconnect()
			resume(Effect.succeed(Component.noop))
		})
		watch.observe(node, { subtree: true, childList: true, attributes: true, attributeFilter: ["class"] })
		return Effect.sync(() => watch.disconnect())
	}),
)

// bare, the text reads at the body size a description has, not a comment's smaller one
const proseText = /* @__PURE__ */ stylex.createTheme(editor, { body: "16px", bodyCompact: "15px", lineHeight: "1.5", h1: "1.875em", h2: "1.5em", h3: "1.25em", indent: "1.625em", gap: "2px", marker: "1.625em" })

export const CommentEditor = /* @__PURE__ */ Html.component(CommentEditorLogic).make({
	view: (h, model) =>
		h.div
			.attrs(sx(styles.field, h.props.bare === true && styles.bare, h.props.bare === true && proseText))
			.onMount(TakeFocus({ take: h.props.focus === true }))
			.on("keydown", ({ key, ctrl, meta, composing }) => (!composing && key === "Enter" && (ctrl || meta) ? CommentEditorMessage.PressedPost() : undefined), {
				preventDefault: true,
			})
			.children(
				Editor(h, {
					key: "editor",
					props: {
						id: h.props.id,
						label: h.props.label,
						blocks: model.blocks,
						density: "compact",
						blockTypes: [...commentBlockTypes],
						mentions: true,
						mentionOptions: [...mentionOptionsOf(h.props.mentionables ?? [])],
						...(h.props.placeholder === undefined ? {} : { placeholder: h.props.placeholder, emptyPlaceholder: h.props.placeholder }),
					},
					onEmit: only({ RequestedChange: ({ blocks }) => CommentEditorMessage.EditedBlocks({ blocks }) }),
				}),
			),
})
