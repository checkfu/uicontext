import { Pressable } from "@effect/ui-native/kit/Pressable"
import type * as Native from "@effect/ui-native/Native"
import { type Citation, citationName, sourceHost, splitCitations } from "../Conversation.core.ts"
import { labels } from "../locale/labels.ts"
import { citeLabels } from "../locale/en/cite.ts"
import { themed, themeOf, pressFeedback, lineOf } from "./Theme.ts"
import { TextLink } from "./TextLink.ts"

const { t } = labels(citeLabels)

// Citations on a phone. In text, each `[n]` marker that names a citation becomes a small tinted
// number a finger can press to open the source; there's no hover, so the full sources go in a list
// the reader opens, as a sheet beside the answer does.
//
//   CitedText(h, { text: "Revenue grew 12% [1].", citations, onOpen: (id) => Msg.OpenedSource({ id }) })
//   SourceList(h, { citations, onOpen: (id) => Msg.OpenedSource({ id }) })

const styles = themed((t) => ({
	text: { ...t.type.body, fontSize: t.font.lg, lineHeight: lineOf(t, "prose", t.font.lg), color: t.color.fg },
	marker: { ...t.type.meta, fontSize: t.font.meta, fontWeight: t.weight.semibold, color: t.color.accent, backgroundColor: t.color.selected, fontVariant: ["tabular-nums"] },
	gone: { color: t.color.faint, textDecorationLine: "line-through" },
	list: { gap: t.space.xxs },
	item: { flexDirection: "row", gap: t.space.md, paddingVertical: t.space.md, paddingHorizontal: t.space.md, borderRadius: t.corner.control },
	pressed: { backgroundColor: t.color.hover },
	faded: { opacity: 0.6 },
	number: { ...t.type.meta, width: 20, textAlign: "right", color: t.color.faint, fontWeight: t.weight.semibold, fontVariant: ["tabular-nums"] },
	body: { flex: 1, minWidth: 0, gap: t.space.xxs },
	host: { flexDirection: "row", alignItems: "center", gap: t.space.sm },
	mark: { width: 16, height: 16, borderRadius: t.corner.pill, alignItems: "center", justifyContent: "center", backgroundColor: t.color.selected },
	markText: { fontSize: t.font.xxs, fontWeight: t.weight.bold, color: t.color.fg, textTransform: "uppercase" },
	hostName: { ...t.type.meta, color: t.color.muted, flexShrink: 1 },
	title: { ...t.type.body, fontWeight: t.weight.semibold, color: t.color.fg },
	snippet: { ...t.type.body, color: t.color.muted },
} as const))

export interface CitedTextOptions<M> {
	/** the text, with `[n]` markers where n is a citation's label */
	readonly text: string
	readonly citations: ReadonlyArray<Citation>
	/** opens a source when its marker is pressed; without it the markers only show */
	readonly onOpen?: ((id: string) => M) | undefined
}

/** A paragraph with its `[n]` markers drawn as pressable numbers. Markers that name no citation stay as text. */
export const CitedText = <M>(h: Native.H<M>, options: CitedTextOptions<M>) => {
	const s = styles(themeOf(h))
	return h.text.style(s.text).children(
		...splitCitations(options.text, options.citations).map((part, i) => {
			if (typeof part === "string") return part
			const marker = h.text
				.key(`${part.id}:${i}`)
				.style({ ...s.marker, ...(part.unavailable === true ? s.gone : {}) })
				.prop("accessibilityLabel", citationName(part))
				.children(` ${part.label} `)
			return options.onOpen === undefined || part.unavailable === true ? marker : TextLink(h, marker, options.onOpen(part.id))
		}),
	)
}

export interface SourceListOptions<M> {
	readonly citations: ReadonlyArray<Citation>
	/** the list's accessible name; "Sources" by default */
	readonly label?: string | undefined
	/** opens a source; one that's no longer available doesn't open */
	readonly onOpen?: ((id: string) => M) | undefined
}

/** An answer's sources in full: each one's number, where it lives, its title and the passage used. */
export const SourceList = <M>(h: Native.H<M>, options: SourceListOptions<M>) => {
	const s = styles(themeOf(h))
	return h.view.style(s.list).prop("role", "list").prop("accessibilityLabel", options.label ?? t(h, "cite.sources")).children(
		...options.citations.map((c) => {
			const host = sourceHost(c)
			const gone = c.unavailable === true
			const opens = options.onOpen !== undefined && !gone
			return Pressable(h, opens ? { onPress: options.onOpen!(c.id), props: { ...pressFeedback(s.pressed) } } : {})
				.key(c.id)
				.style({ ...s.item, ...(gone ? s.faded : {}) })
				.prop("role", opens ? "link" : undefined)
				.prop("accessible", true)
				// what the row shows, in its order: the number, the site, the title and the quote
				.prop("accessibilityLabel", [[c.label, gone ? t(h, "cite.hostNoLongerAvailable", { host: host ?? "" }) : host, c.title].filter((x) => x !== undefined && x !== "").join(", "), c.snippet].filter((x) => x !== undefined).join(". "))
				.children(
					h.text.style(s.number).children(c.label),
					h.view.style(s.body).children(
						h.view.style(s.host).children(
							h.view.style(s.mark).prop("importantForAccessibility", "no-hide-descendants").prop("accessibilityElementsHidden", true).children(h.text.style(s.markText).children((host ?? c.title).slice(0, 1))),
							h.text.style(s.hostName).prop("numberOfLines", 1).children(gone ? t(h, "cite.hostNoLongerAvailable", { host: host ?? "" }) : (host ?? "")),
						),
						h.text.style(s.title).prop("numberOfLines", 2).children(c.title),
						c.snippet !== undefined && h.text.style(s.snippet).prop("numberOfLines", 3).children(c.snippet),
					),
				)
		}),
	)
}
