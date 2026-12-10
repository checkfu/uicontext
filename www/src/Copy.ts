import { Command, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Effect, Schema } from "effect"
import { Icon } from "./icons.ts"
import * as stylex from "@stylexjs/stylex"
import { sx, visuallyHidden } from "../../src/Sx.ts"
import { color, family, leading, motion, weight } from "../../src/tokens.stylex.ts"
import { tone } from "./site.stylex.ts"

// The docs' copy button: an icon that turns into a check once the text is on the clipboard. With
// `page`, it copies the page's Markdown twin (the head's `rel="alternate"` link) instead of a fixed
// value: as it is, or with a line asking an AI chat to use it.

const Page = Schema.Literals(["markdown", "chat"])

const Message = UiSchema.TaggedEnum({
	ClickedCopy: {},
	CompletedCopy: { attempt: Schema.Number, copied: Schema.Boolean },
	CompletedFeedbackDelay: { attempt: Schema.Number },
})

/** The address of the page's Markdown twin, from the head. */
export const twinHref = (): string | undefined =>
	document.querySelector<HTMLLinkElement>('link[rel="alternate"][type="text/markdown"]')?.href

/** The page's Markdown; for a chat, after a line that says what it is and where it came from. */
const pageText = async (page: typeof Page.Type): Promise<string> => {
	const href = twinHref()
	if (href === undefined) throw new Error("This page has no Markdown.")
	const response = await fetch(href)
	if (!response.ok) throw new Error(`${href} answered ${response.status}.`)
	const markdown = await response.text()
	return page === "markdown"
		? markdown
		: `Here is a page from the UiContext docs (${location.origin}${location.pathname}), components and app templates for Effect UI and Effect UI Native, styled with StyleX. Use it to answer my questions.\n\n${markdown}`
}

/**
 * Writes text that is still loading. Safari allows the write only during the click, so it takes the
 * pending text as a ClipboardItem; a browser without one waits for the text, then writes it.
 */
const writeLater = (text: Promise<string>): Promise<void> =>
	typeof ClipboardItem === "function"
		? navigator.clipboard.write([new ClipboardItem({ "text/plain": text.then((value) => new Blob([value], { type: "text/plain" })) })])
		: text.then((value) => navigator.clipboard.writeText(value))

const WriteClipboard = Command.make(
	"Site.WriteClipboard",
	{ args: { value: Schema.String, page: Schema.optional(Page), attempt: Schema.Number }, mode: "switch" },
	({ value, page, attempt }) =>
		Effect.tryPromise({
			try: () => (page === undefined ? navigator.clipboard.writeText(value) : writeLater(pageText(page))),
			catch: () => "ClipboardUnavailable" as const,
		}).pipe(
			Effect.match({
				onSuccess: () => Message.CompletedCopy({ attempt, copied: true }),
				onFailure: () => Message.CompletedCopy({ attempt, copied: false }),
			}),
		),
)

const WaitForFeedback = Command.make(
	"Site.WaitForCopyFeedback",
	{ args: { attempt: Schema.Number }, mode: "switch" },
	({ attempt }) => Effect.sleep(1600).pipe(Effect.as(Message.CompletedFeedbackDelay({ attempt }))),
)

const HOVER = "@media (hover: hover) and (pointer: fine)"
const COARSE = "@media (pointer: coarse)"

const styles = stylex.create({
	button: {
		position: "relative",
		display: "inline-flex",
		alignItems: "center",
		justifyContent: "center",
		gap: "0.4rem",
		minWidth: "2rem",
		height: "2rem",
		padding: 0,
		borderWidth: 0,
		borderRadius: "0.5rem",
		backgroundColor: { default: "transparent", [HOVER]: { default: "transparent", ":hover": color.hover } },
		color: { default: color.muted, ":is([data-state=copied])": color.fg, [HOVER]: { default: color.muted, ":is([data-state=copied])": color.fg, ":hover": color.fg } },
		fontFamily: family.sans,
		fontSize: "0.8125rem",
		fontWeight: weight.medium,
		lineHeight: leading.solid,
		cursor: "pointer",
		scale: { default: null, ":active": motion.press },
		transitionProperty: "background-color, color, scale",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
	},
	// with words, it's a full touch target
	text: {
		height: { default: "2rem", [COARSE]: "2.75rem" },
		paddingInline: "0.625rem",
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: { default: color.line, [HOVER]: { default: color.line, ":hover": color.lineStrong } },
		backgroundColor: { default: color.panel, [HOVER]: { default: color.panel, ":hover": color.hover } },
		color: { default: tone.text, ":is([data-state=copied])": color.fg, [HOVER]: { default: tone.text, ":is([data-state=copied])": color.fg, ":hover": color.fg } },
	},
	// round, beside a command in a pill; a fingertip gets 44px
	round: { flexShrink: 0, borderRadius: "999px", minWidth: { default: "2rem", [COARSE]: "2.75rem" }, height: { default: "2rem", [COARSE]: "2.75rem" } },
	glyphs: { position: "relative", display: "grid", width: 15, height: 15 },
	// the copy icon turns into a check
	glyph: {
		gridRow: "1",
		gridColumn: "1",
		transitionProperty: "opacity, scale",
		transitionDuration: `${motion.base}, ${motion.enter}`,
		transitionTimingFunction: motion.easeOut,
	},
	check: { strokeWidth: 2.2 },
	gone: { opacity: 0, scale: 0.6 },
})

export const CopyIcon = Html.component({
	name: "CopyIcon",
	props: Schema.Struct({
		value: Schema.String,
		/** the button's accessible name: "Copy the install command" */
		label: Schema.String,
		/** a visible label beside the icon: "Copy page" */
		text: Schema.optional(Schema.String),
		/** copy the page's Markdown instead of `value`: as it is, or for an AI chat */
		page: Schema.optional(Page),
		/** round, for a command in a pill */
		round: Schema.optional(Schema.Boolean),
	}),
	model: Schema.Struct({ attempt: Schema.Number, feedback: Schema.Literals(["idle", "copied", "failed"]) }),
	message: Message,
	restore: false,
}).make({
	init: () => ({ attempt: 0, feedback: "idle" }),
	update: {
		ClickedCopy: ($) => {
			const attempt = $.model.attempt + 1
			return $.evolve({ attempt, feedback: "idle" })
				.run(WriteClipboard.make({ value: $.props.value, page: $.props.page, attempt }))
		},
		CompletedCopy: ($, { attempt, copied }) =>
			attempt !== $.model.attempt ? $.model
				: $.evolve({ feedback: copied ? "copied" : "failed" }).run(WaitForFeedback.make({ attempt })),
		CompletedFeedbackDelay: ($, { attempt }) => (attempt === $.model.attempt ? $.evolve({ feedback: "idle" }) : $.model),
	},
	view: (h, { feedback }) => {
		const { label, text, round = false } = h.props
		const copied = feedback === "copied"
		return h.button
			.attrs({
				type: "button",
				...sx(styles.button, text !== undefined && styles.text, round && styles.round),
				"aria-label": text === undefined ? label : undefined,
				title: text === undefined ? label : undefined,
				"data-state": feedback,
				"data-copy-skip": "",
			})
			.on("click", Message.ClickedCopy())
			.children(
				h.span.attrs({ "aria-hidden": "true", ...sx(styles.glyphs) }).children(
					Icon(h, "copy", 15, [styles.glyph, copied && styles.gone]),
					Icon(h, "check", 15, [styles.glyph, styles.check, !copied && styles.gone]),
				),
				text === undefined ? null : h.span.children(text),
				h.span.attrs({ role: "status", ...sx(visuallyHidden) }).children(
					feedback === "copied" ? "Copied" : feedback === "failed" ? "Couldn’t copy. Select the text instead." : "",
				),
			)
	},
})
