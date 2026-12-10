import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { type LinkPreview, linkHost } from "../domain/MessageCard.ts"
import { labels } from "../locale/labels.ts"
import { messageCardsLabels } from "../locale/en/messageCards.ts"
import { a11yState } from "./AccessibilityState.ts"
import { themed, themeOf, pressFeedback } from "./Theme.ts"

const { t } = labels(messageCardsLabels)

// What a message carries besides its text, on a phone, as in the browser's MessageCards.ts: a link's
// preview with its site, where the linked thing stands, its title and a line of text, and a placeholder
// while one loads. The whole card opens the link.
//
//   ...links.map((link) => LinkCard(h, { link, onPress: Msg.PressedLink({ url: link.url }) }))

// a link's picture: the platform's image view, clipped by its frame
const picture = /* @__PURE__ */ Native.defineView(() => new Native.Element<any, never, {}, "linkCardPicture">("linkCardPicture"), {
	viewName: "RCTImageView",
	defaults: { resizeMode: "cover", overflow: "hidden" },
})

const styles = themed((t) => ({
	link: { flexDirection: "row", gap: t.space.md, padding: t.space.md, borderStartWidth: 3, borderColor: t.color.line, backgroundColor: t.color.raised, borderRadius: t.corner.control },
	pressed: { opacity: t.state.pressed },
	body: { flex: 1, minWidth: 0, gap: t.space.xxs },
	head: { flexDirection: "row", alignItems: "center", gap: t.space.sm },
	site: { ...t.type.meta, flexShrink: 1, color: t.color.muted },
	state: { ...t.type.meta, paddingHorizontal: t.space.sm, borderRadius: t.corner.pill, backgroundColor: t.color.selected, color: t.color.fg, overflow: "hidden" },
	title: { ...t.type.control, fontSize: t.font.base, color: t.color.info },
	text: { ...t.type.meta, color: t.color.muted },
	picture: { width: 56, height: 56, borderRadius: t.corner.control, backgroundColor: t.color.line },
	bar: { height: 10, width: "70%", borderRadius: t.corner.pill, backgroundColor: t.color.line, marginVertical: 3 },
} as const))

export interface LinkCardOptions<M> {
	readonly link: LinkPreview
	/** pressing the card: open the link */
	readonly onPress: M
}

/** A link's preview: the site and where the thing stands, the title, a line of text and a picture. */
export const LinkCard = <M>(h: Native.H<M>, o: LinkCardOptions<M>) => {
	const s = styles(themeOf(h))
	const l = o.link
	return Pressable(h, { onPress: o.onPress, props: { ...pressFeedback(s.pressed) } })
		.key(l.url).style(s.link).prop("role", "link")
		.prop("accessibilityLabel", [l.title, l.site, l.state].filter((x) => x !== undefined).join(", "))
		.children(
			h.view.style(s.body).children(
				h.view.style(s.head).children(
					h.text.style(s.site).prop("numberOfLines", 1).children(l.site),
					l.state !== undefined && h.text.style(s.state).prop("numberOfLines", 1).children(l.state),
				),
				h.text.style(s.title).prop("numberOfLines", 2).children(l.title),
				l.description !== undefined && h.text.style(s.text).prop("numberOfLines", 2).children(l.description),
			),
			l.image !== undefined && (picture as Native.Element<M, never, {}, "linkCardPicture">).style(s.picture).prop("source", [{ uri: l.image }]),
		)
}

/** A link's preview on its way: its site, and a quiet bar where the title will be. */
export const PendingLinkCard = <M>(h: Native.H<M>, url: string) => {
	const s = styles(themeOf(h))
	return h.view.key(`pending:${url}`).style(s.link).prop("accessible", true).prop("accessibilityLabel", t(h, "messageCards.loadingPreview", { site: linkHost(url) }))
		.prop("accessibilityState", a11yState({ busy: true })).prop("testID", "link-pending").children(
			h.view.style(s.body).children(
				h.text.style(s.text).prop("numberOfLines", 1).children(linkHost(url)),
				h.view.style(s.bar),
			),
		)
}
