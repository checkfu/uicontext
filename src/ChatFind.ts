import { Component, Mount } from "effect/ui"
import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Queue, Schema, Stream } from "effect"
import { buttonStyle } from "./Button.ts"
import { FIND_ATTR } from "./ChatFind.core.ts"
import { labels } from "./Locale.ts"
import { chatFindLabels } from "./locale/en/chatFind.ts"
import { sx } from "./Sx.ts"
import { tint } from "./tints.stylex.ts"
import { color, corner, density, font, space, stroke } from "./tokens.stylex.ts"

export * from "./ChatFind.core.ts"

const { t } = labels(chatFindLabels)

// Find in Chat: a strip over a conversation that finds words in it. A field, "3 of 12", Previous and
// Next, Close. Enter goes to the previous (older) match, Shift+Enter to the next, Escape closes. The app
// keeps the query and the match shown; `FindHighlights` on the element that holds the chat marks every
// match and brings the one shown into view. Each searchable part carries `FIND_ATTR` with its id.
//
//   FindBar(h, { query, index, total: matches.length, edited: (query) => Msg.EditedFind({ query }),
//     stepped: (by) => Msg.SteppedFind({ by }), closed: () => Msg.ClosedFind() })
//   h.div.onMount(FindHighlights({ query, part: match?.part ?? "", nth: match?.nth ?? 0, token }))

export interface FindBarOptions<M> {
	readonly query: string
	/** the match shown, in reading order from 0 */
	readonly index: number
	readonly total: number
	readonly edited: (query: string) => M
	/** -1 goes to the previous (older) match, 1 to the next */
	readonly stepped: (by: 1 | -1) => M
	readonly closed: () => M
}

const styles = stylex.create({
	bar: {
		display: "flex",
		alignItems: "center",
		gap: space.xs,
		flexShrink: 0,
		paddingInline: space.lg,
		paddingBlock: space.xs,
		borderBottomWidth: stroke.hairline,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
		backgroundColor: color.panel,
	},
	field: {
		flexGrow: 1,
		minWidth: 0,
		minBlockSize: { default: `calc(${density.control} - 2px)`, "@media (pointer: coarse)": 44 },
		paddingInline: space.md,
		borderRadius: corner.control,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.app,
		color: color.fg,
		fontFamily: "inherit",
		// 16px on a touch screen, so the phone doesn't zoom in on focus
		fontSize: { default: font.sm, "@media (pointer: coarse)": "1rem" },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	count: { flexShrink: 0, minInlineSize: 64, textAlign: "end", color: color.muted, fontSize: font.xs, fontVariantNumeric: "tabular-nums" },
	none: { color: color.faint },
})

const arrow = <M>(h: Html.H<M>, direction: "up" | "down") =>
	h.svg.attrs({ width: "14", height: "14", viewBox: "0 0 16 16", fill: "none", "aria-hidden": "true" }).children(
		h.path.attrs({ d: direction === "up" ? "m4 10 4-4 4 4" : "m4 6 4 4 4-4", stroke: "currentColor", "stroke-width": "1.5", "stroke-linecap": "round", "stroke-linejoin": "round" }),
	)

const FocusField = /* @__PURE__ */ Mount.make("ChatFind.FocusField", { args: {} }, (node: HTMLInputElement) =>
	Effect.sync(() => {
		node.focus({ preventScroll: true })
		node.select()
	}).pipe(Effect.as(Component.noop)),
)

/** The strip that finds words in a chat. */
export const FindBar = <M>(h: Html.H<M>, o: FindBarOptions<M>) => {
	const searching = o.query.trim() !== ""
	const icon = (direction: "up" | "down", by: 1 | -1, label: string) =>
		h.button.attrs({
			type: "button",
			"aria-label": label,
			title: label,
			"aria-disabled": o.total === 0 ? "true" : undefined,
			...sx(...buttonStyle({ size: "sm", emphasis: "ghost", iconOnly: true })),
		}).on("click", o.stepped(by)).children(arrow(h, direction))
	return h.div.attrs({ role: "search", "aria-label": t(h, "chatFind.label"), ...sx(styles.bar) }).children(
		h.input.attrs({ type: "search", "aria-label": t(h, "chatFind.label"), placeholder: t(h, "chatFind.label"), autocomplete: "off", spellcheck: "false", ...sx(styles.field) })
			.value(o.query)
			.onMount(FocusField({}))
			.on("input", ({ value }) => o.edited(value))
			.on("keydown", (event) => (event.key === "Escape" ? o.closed() : event.key === "Enter" ? o.stepped(event.shift ? 1 : -1) : undefined), { preventDefault: true }),
		h.span.attrs({ role: "status", "aria-live": "polite", ...sx(styles.count, o.total === 0 && styles.none) }).children(
			!searching ? null : o.total === 0 ? t(h, "chatFind.none") : t(h, "chatFind.count", { index: String(o.index + 1), total: String(o.total) }),
		),
		icon("up", -1, t(h, "chatFind.previous")),
		icon("down", 1, t(h, "chatFind.next")),
		h.button.attrs({ type: "button", "aria-label": t(h, "chatFind.close"), title: t(h, "chatFind.close"), ...sx(...buttonStyle({ size: "sm", emphasis: "ghost", iconOnly: true })) })
			.on("click", o.closed())
			.children(h.svg.attrs({ width: "14", height: "14", viewBox: "0 0 16 16", fill: "none", "aria-hidden": "true" }).children(
				h.path.attrs({ d: "M4.5 4.5l7 7m0-7-7 7", stroke: "currentColor", "stroke-width": "1.5", "stroke-linecap": "round" }),
			)),
	)
}

// --- highlights

/** Every occurrence of `needle` (lower case, none overlapping) in the text under `el`, as ranges. */
const rangesIn = (el: Element, needle: string): ReadonlyArray<Range> => {
	const doc = el.ownerDocument
	const walker = doc.createTreeWalker(el, NodeFilter.SHOW_TEXT)
	const nodes: Array<{ readonly node: Text; readonly start: number }> = []
	let text = ""
	for (let n = walker.nextNode(); n !== null; n = walker.nextNode()) {
		nodes.push({ node: n as Text, start: text.length })
		text += n.textContent ?? ""
	}
	const hay = text.toLocaleLowerCase()
	const locate = (offset: number) => {
		for (let i = nodes.length - 1; i >= 0; i--) {
			const at = nodes[i]!
			if (offset >= at.start) return { node: at.node, offset: offset - at.start }
		}
		return null
	}
	const out: Array<Range> = []
	for (let at = hay.indexOf(needle); at >= 0; at = hay.indexOf(needle, at + needle.length)) {
		const from = locate(at)
		const to = locate(at + needle.length - 1)
		if (from === null || to === null) continue
		const range = doc.createRange()
		range.setStart(from.node, from.offset)
		range.setEnd(to.node, Math.min(to.node.length, to.offset + 1))
		out.push(range)
	}
	return out
}

type Highlights = { readonly set: (name: string, ranges: ReadonlyArray<Range>) => void; readonly clear: () => void }

// The page's highlight registry, and the one style rule that paints it: a highlight has no element to style
const highlights = (doc: Document): Highlights => {
	const api = (globalThis as { CSS?: { highlights?: Map<string, unknown> } }).CSS?.highlights
	const Made = (globalThis as { Highlight?: new (...ranges: Array<Range>) => unknown }).Highlight
	if (api === undefined || Made === undefined) return { set: () => undefined, clear: () => undefined }
	if (doc.getElementById("chat-find-paint") === null) {
		const style = doc.createElement("style")
		style.id = "chat-find-paint"
		style.textContent = `::highlight(chat-find){background-color:${tint.warningSoft};color:inherit}::highlight(chat-find-active){background-color:${color.warning};color:${color.app}}`
		doc.head.append(style)
	}
	return {
		set: (name, ranges) => (ranges.length === 0 ? api.delete(name) : api.set(name, new Made(...ranges))),
		clear: () => {
			api.delete("chat-find")
			api.delete("chat-find-active")
		},
	}
}

/**
 * Marks every match under the element it hangs on, and brings the match shown into view. `part` and `nth`
 * name it; a new `token` scrolls to it again, as after a step.
 */
export const FindHighlights = /* @__PURE__ */ Mount.makeStream(
	"ChatFind.Highlights",
	{ args: { query: Schema.String, part: Schema.String, nth: Schema.Number, token: Schema.Number } },
	(root: HTMLElement, first, changes) => {
		const marks = highlights(root.ownerDocument)
		let args = first
		let scrolled = -1
		let frame = 0
		const paint = () => {
			frame = 0
			const needle = args.query.trim().toLocaleLowerCase()
			if (needle === "") return marks.clear()
			const all: Array<Range> = []
			let active: Range | undefined
			for (const el of root.querySelectorAll(`[${FIND_ATTR}]`)) {
				const found = rangesIn(el, needle)
				all.push(...found)
				if (el.getAttribute(FIND_ATTR) === args.part) active = found[args.nth] ?? found.at(-1)
			}
			marks.set("chat-find", all)
			marks.set("chat-find-active", active === undefined ? [] : [active])
			if (active !== undefined && scrolled !== args.token) {
				scrolled = args.token
				active.startContainer.parentElement?.scrollIntoView({ block: "center", behavior: "instant" })
			}
		}
		const schedule = () => {
			if (frame === 0) frame = requestAnimationFrame(paint)
		}
		return Stream.merge(
			Stream.callback<never>(() =>
				Effect.acquireRelease(
					Effect.sync(() => {
						const watch = new MutationObserver(schedule)
						watch.observe(root, { childList: true, subtree: true, characterData: true })
						return () => {
							watch.disconnect()
							if (frame !== 0) cancelAnimationFrame(frame)
							marks.clear()
						}
					}),
					(cleanup) => Effect.sync(cleanup),
				),
			),
			Stream.concat(Stream.make(first), changes).pipe(
				Stream.tap((next) => Effect.sync(() => {
					args = next
					schedule()
				})),
				Stream.drain,
			),
		)
	},
)

const isMac = () => /mac|iphone|ipad/iu.test(globalThis.navigator?.platform ?? "")

/**
 * Answers Mod+F while focus is on the page or inside the element it hangs on: the chat's own find opens
 * instead of the browser's. Focus elsewhere (a file pane, a dialog) leaves the browser's find alone.
 *
 *   h.div.onMount(FindShortcut({}).pipe(Mount.map(() => Msg.OpenedFind())))
 */
export const FindShortcut = /* @__PURE__ */ Mount.makeStream("ChatFind.Shortcut", { args: {} }, (root: HTMLElement) =>
	Stream.callback<void>((queue) =>
		Effect.acquireRelease(
			Effect.sync(() => {
				const doc = root.ownerDocument
				const key = (event: KeyboardEvent) => {
					const mod = isMac() ? event.metaKey : event.ctrlKey
					if (!mod || event.altKey || event.shiftKey || event.key.toLowerCase() !== "f") return
					const target = event.target
					if (target instanceof Node && target !== doc.body && !root.contains(target)) return
					event.preventDefault()
					Queue.offerUnsafe(queue, undefined)
				}
				doc.addEventListener("keydown", key)
				return () => doc.removeEventListener("keydown", key)
			}),
			(cleanup) => Effect.sync(cleanup),
		),
	),
)
