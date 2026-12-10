import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Button } from "../../../Button.ts"
import { sx } from "../../../Sx.ts"
import { color, corner, density, font, leading, motion, space, stroke, weight, family } from "../../../tokens.stylex.ts"
import { chrome } from "./chrome.ts"
import { sceneToSvg, svgDataUrl } from "../../../canvas/Export.ts"
import { Icon } from "./icons.ts"
import { type LibraryItem, type LibrarySet } from "./library.ts"

// The side panels: the Library of reusable shapes, and the Assistant that drafts a diagram from a
// description or makes a sketched frame real. The Assistant never changes the board on its own: it
// shows what it would add, and people accept or reject it.

const styles = stylex.create({
	head: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: space.sm, minWidth: 0 },
	title: { margin: 0, fontSize: font.sm, fontWeight: weight.semibold, color: color.fg },
	set: { display: "grid", gap: space.xs },
	grid: { display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: space.xs },
	item: {
		display: "grid",
		gridTemplateRows: "64px auto",
		gap: space.xxs,
		minWidth: 0,
		padding: space.xs,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.control,
		backgroundColor: { default: color.panel, "@media (hover: hover) and (pointer: fine)": { default: color.panel, ":hover": color.hover } },
		color: color.fg,
		fontFamily: "inherit",
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		scale: { default: 1, ":active": motion.press },
		transitionProperty: "scale",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.easeOut,
	},
	thumb: { width: "100%", height: 64, objectFit: "contain" },
	itemName: { minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: font.xs, color: color.muted },
	prompt: {
		width: "100%",
		minHeight: 112,
		boxSizing: "border-box",
		padding: space.sm,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.controlLine,
		borderRadius: corner.control,
		backgroundColor: color.panel,
		color: color.fg,
		fontFamily: family.mono,
		fontSize: { default: font.xs, "@media (pointer: coarse)": "1rem" },
		lineHeight: leading.body,
		resize: "vertical",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	chips: { display: "flex", flexWrap: "wrap", gap: space.xxs },
	chip: {
		paddingInline: space.sm,
		minHeight: { default: density.chip, "@media (pointer: coarse)": density.control },
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.pill,
		backgroundColor: { default: "transparent", "@media (hover: hover) and (pointer: fine)": { default: "transparent", ":hover": color.hover } },
		color: color.muted,
		fontFamily: "inherit",
		fontSize: font.xs,
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	section: { display: "grid", gap: space.sm, paddingTop: space.md, borderTopWidth: stroke.hairline, borderTopStyle: "solid", borderTopColor: color.line },
	card: { display: "grid", gap: space.sm, padding: space.sm, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: `calc(${corner.card} - 4px)`, backgroundColor: color.panel },
	cardHead: { display: "flex", alignItems: "center", gap: space.xs, minWidth: 0, fontSize: font.sm, fontWeight: weight.medium },
	// content color: an exported drawing is previewed on the white it exports on
	preview: { width: "100%", maxHeight: 220, objectFit: "contain", borderRadius: corner.tag, backgroundColor: "#FFFFFF" },
	actions: { display: "flex", justifyContent: "flex-end", gap: space.xs },
	thinking: { display: "flex", alignItems: "center", gap: space.sm, color: color.muted, fontSize: font.sm },
	pulse: {
		width: 8,
		height: 8,
		borderRadius: corner.pill,
		backgroundColor: color.agent,
		animationName: stylex.keyframes({ "0%": { opacity: 0.35 }, "50%": { opacity: 1 }, "100%": { opacity: 0.35 } }),
		animationDuration: { default: motion.pulse, "@media (prefers-reduced-motion: reduce)": "0s" },
		animationIterationCount: "infinite",
	},
	meta: { color: color.faint, fontSize: font.xs },
})

const PanelHead = <M>(h: Html.H<M>, title: string, onClose: M) =>
	h.div.attrs(sx(styles.head)).children(
		h.h2.attrs(sx(styles.title)).children(title),
		h.button.attrs({ type: "button", "aria-label": `Close ${title.toLowerCase()}`, ...sx(chrome.icon) }).on("click", onClose).children(Icon(h, "close", 18)),
	)

const thumbnail = (item: LibraryItem, sketch: boolean) => {
	const svg = sceneToSvg(item.shapes, { sketch, background: null, padding: 8 })
	return svg === null ? "" : svgDataUrl(svg.svg)
}

export const LibraryPanel = <M>(h: Html.H<M>, options: {
	readonly sets: ReadonlyArray<LibrarySet>
	readonly mine: ReadonlyArray<LibraryItem>
	readonly sketch: boolean
	readonly canSave: boolean
	readonly onInsert: (set: string, item: string) => M
	readonly onSave: M
	readonly onClose: M
}) => {
	const items = (set: string, list: ReadonlyArray<LibraryItem>) =>
		h.div.attrs({ role: "list", ...sx(styles.grid) }).children(list.map((item) => h.div.key(item.id).attrs({ role: "listitem" }).children(
			h.button.attrs({ type: "button", "aria-label": `Add ${item.name}`, title: item.name, ...sx(styles.item) }).on("click", options.onInsert(set, item.id)).children(
				h.img.attrs({ src: thumbnail(item, options.sketch), alt: "", draggable: "false", ...sx(styles.thumb) }),
				h.span.attrs(sx(styles.itemName)).children(item.name),
			),
		)))
	return h.section.attrs({ "aria-label": "Library", ...sx(chrome.panel) }).children(
		PanelHead(h, "Library", options.onClose),
		h.div.key("mine").attrs(sx(styles.set)).children(
			h.h3.attrs(sx(chrome.heading)).children("Your library"),
			options.mine.length === 0
				? h.p.attrs(sx(chrome.text)).children("Select shapes and add them here to use them again on any board.")
				: items("mine", options.mine),
			Button(h, { size: "sm", emphasis: "outline" }).disabled(!options.canSave).on("click", options.onSave).children("Add selection"),
		),
		options.sets.map((set) => h.div.key(set.id).attrs(sx(styles.set, styles.section)).children(
			h.h3.attrs(sx(chrome.heading)).children(set.name),
			items(set.id, set.items),
		)),
	)
}

export type AssistantStatus = "idle" | "thinking" | "preview"

export const AssistantPanel = <M>(h: Html.H<M>, options: {
	readonly prompt: string
	readonly examples: ReadonlyArray<{ readonly label: string; readonly text: string }>
	readonly status: AssistantStatus
	/** what's being made: a diagram from the prompt, or a frame made real */
	readonly kind: "diagram" | "real"
	readonly proposal: { readonly title: string; readonly summary: string; readonly image: string } | null
	/** the selected frame, when one is */
	readonly frame: string | null
	readonly onPrompt: (text: string) => M
	readonly onDraw: M
	readonly onReal: M
	readonly onAccept: M
	readonly onReject: M
	readonly onClose: M
}) => {
	const busy = options.status !== "idle"
	return h.section.attrs({ "aria-label": "Assistant", ...sx(chrome.panel) }).children(
		PanelHead(h, "Assistant", options.onClose),
		h.div.key("diagram").attrs(sx(styles.set)).children(
			h.label.attrs({ for: "wb-prompt", ...sx(chrome.heading) }).children("Make this a diagram"),
			h.textarea.attrs({
				id: "wb-prompt",
				placeholder: "Steps joined by arrows, one chain per line:\nSign up -> Verify email -> Done",
				spellcheck: "false",
				...sx(styles.prompt),
			}).value(options.prompt).disabled(busy).on("input", ({ value }) => options.onPrompt(value)),
			h.div.attrs({ role: "group", "aria-label": "Examples", ...sx(styles.chips) }).children(options.examples.map((e) =>
				h.button.key(e.label).attrs({ type: "button", ...sx(styles.chip) }).disabled(busy).on("click", options.onPrompt(e.text)).children(e.label))),
			h.p.attrs(sx(styles.meta)).children("A step ending in ? is a decision. Write yes: or no: before a step to label the arrow into it."),
			h.div.attrs(sx(styles.actions)).children(
				Button(h, { size: "sm", tone: "primary" }).disabled(busy || options.prompt.trim() === "").on("click", options.onDraw).children("Draw diagram"),
			),
		),
		h.div.key("real").attrs(sx(styles.set, styles.section)).children(
			h.h3.attrs(sx(chrome.heading)).children("Make it real"),
			h.p.attrs(sx(chrome.text)).children(options.frame === null
				? "Select a frame with a sketched screen in it. Notes with an arrow into the frame are read as instructions."
				: `Turns “${options.frame}” into a working screen beside it.`),
			h.div.attrs(sx(styles.actions)).children(
				Button(h, { size: "sm", emphasis: "outline" }).disabled(busy || options.frame === null).on("click", options.onReal).children("Make it real"),
			),
		),
		h.div.key("result").attrs({ role: "status", "aria-live": "polite", ...sx(styles.set) }).children(
			options.status === "thinking" && h.div.attrs(sx(styles.thinking)).children(
				h.span.attrs({ "aria-hidden": "true", ...sx(styles.pulse) }),
				options.kind === "diagram" ? "Drawing the diagram…" : "Building the screen…",
			),
			options.status === "preview" && options.proposal !== null && h.div.attrs(sx(styles.card)).children(
				h.div.attrs(sx(styles.cardHead)).children(Icon(h, "sparkle", 16), options.proposal.title),
				h.img.attrs({ src: options.proposal.image, alt: `Preview: ${options.proposal.summary}`, ...sx(styles.preview) }),
				h.p.attrs(sx(styles.meta)).children(options.proposal.summary),
				h.div.attrs(sx(styles.actions)).children(
					Button(h, { size: "sm", emphasis: "ghost" }).on("click", options.onReject).children("Reject"),
					Button(h, { size: "sm", tone: "primary" }).on("click", options.onAccept).children("Accept"),
				),
			),
		),
	)
}
