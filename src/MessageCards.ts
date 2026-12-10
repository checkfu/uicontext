import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { touchArea } from "./touch.stylex.ts"
import { formatBytes } from "./domain/Upload.ts"
import { sx } from "./Sx.ts"
import { color, corner, density, elevation, font, leading, motion, space, stroke, tracking, weight, typography } from "./tokens.stylex.ts"
import type { MessageAttachment } from "./Conversation.ts"
import { labels, localeSource } from "./Locale.ts"
import { messageCardsLabels } from "./locale/en/messageCards.ts"
import { LinkPreview, AppCardTone, AppCard, linkHost } from "./domain/MessageCard.ts"
import { shimmer } from "./Motion.ts"

export { LinkPreview, AppCardTone, AppCard }

const { t } = labels(messageCardsLabels)

// Message cards: what sits under a message's text in a channel. Files as cards (an image as a
// thumbnail), a pasted link's preview, and an app's card: a build that passed or failed, a standup
// to answer, with its fields and buttons. Each is a view function; the app decides what a card's
// button does.

const styles = stylex.create({
	list: { display: "flex", flexWrap: "wrap", gap: space.sm, margin: 0, padding: 0, listStyle: "none", minWidth: 0 },
	file: {
		boxSizing: "border-box",
		display: "flex",
		alignItems: "center",
		gap: space.md,
		inlineSize: "min(100%, 20rem)",
		minWidth: 0,
		padding: space.md,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: { default: color.line, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.lineStrong } },
		borderRadius: corner.card,
		backgroundColor: color.panel,
		color: color.fg,
		textDecoration: "none",
		transitionProperty: "border-color",
		transitionDuration: motion.fast,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	tile: {
		display: "grid",
		placeItems: "center",
		flexShrink: 0,
		inlineSize: 36,
		blockSize: 36,
		borderRadius: `calc(${corner.card} - 4px)`,
		backgroundColor: color.raised,
		boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.line}`,
		color: color.muted,
		fontSize: font.xxs,
		fontWeight: weight.bold,
		letterSpacing: tracking.label,
	},
	pdf: { color: color.danger },
	doc: { color: color.info },
	sheet: { color: color.success },
	text: { display: "grid", minWidth: 0, lineHeight: leading.label },
	// a long file name keeps its start and its extension: "quarterly-report-…-final.pdf"
	name: { display: "flex", minWidth: 0, fontSize: font.sm, fontWeight: weight.medium },
	nameHead: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	nameTail: { flexShrink: 0, whiteSpace: "pre" },
	meta: { fontSize: font.xs, color: color.faint, fontVariantNumeric: "tabular-nums" },
	image: {
		display: "block",
		overflow: "hidden",
		maxInlineSize: "min(100%, 22rem)",
		borderRadius: corner.card,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.raised,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	img: { display: "block", inlineSize: "100%", blockSize: "auto", maxBlockSize: 260, objectFit: "cover", aspectRatio: "16 / 10" },
	// a picture or video of known size keeps its own shape, at most 260 tall: its space is there before it loads
	sized: (ratio: string, inline: string) => ({ aspectRatio: ratio, inlineSize: inline, maxBlockSize: "none" }),
	frame: (inline: string) => ({ inlineSize: inline, minWidth: 0 }),
	video: { display: "block", inlineSize: "100%", blockSize: "auto", backgroundColor: "black", aspectRatio: "16 / 9" },
	caption: { display: "block", paddingInline: space.md, paddingBlock: space.sm, fontSize: font.xs, color: color.muted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	// a link's preview: a rule on the start edge, the site, the title as a link, and a line of text
	link: {
		display: "grid",
		gridTemplateColumns: "minmax(0, 1fr) auto",
		gap: space.md,
		maxInlineSize: "34rem",
		paddingInlineStart: space.lg,
		paddingBlock: space.xxs,
		borderInlineStartWidth: 3,
		borderInlineStartStyle: "solid",
		borderInlineStartColor: color.lineStrong,
		// on a touch screen the whole preview opens the link
		position: { default: null, "@media (pointer: coarse)": "relative" },
	},
	linkText: { display: "grid", gap: space.xxs, minWidth: 0 },
	// one bar the height of a title line, so the card doesn't jump when the preview lands
	bar: { display: "block", blockSize: "0.875rem", inlineSize: "min(16rem, 60vw)", borderRadius: corner.pill, marginBlock: "0.3rem" },
	site: { display: "flex", alignItems: "center", gap: space.sm, minWidth: 0, fontSize: font.xs, fontWeight: weight.semibold, color: color.muted },
	state: { paddingInline: space.sm, borderRadius: corner.pill, backgroundColor: color.selected, color: color.fg, fontWeight: weight.medium, whiteSpace: "nowrap" },
	title: {
		fontSize: font.sm,
		fontWeight: weight.semibold,
		color: color.info,
		textDecoration: { default: "none", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": "underline" } },
		overflowWrap: "anywhere",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		borderRadius: corner.tag,
		"::after": { content: touchArea.content, position: "absolute", inset: 0 },
	},
	description: { margin: 0, fontSize: font.sm, lineHeight: leading.body, color: color.muted, display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" },
	thumb: { inlineSize: 72, blockSize: 72, borderRadius: `calc(${corner.card} - 4px)`, objectFit: "cover", backgroundColor: color.raised },
	card: {
		display: "grid",
		gap: space.md,
		maxInlineSize: "34rem",
		padding: space.lg,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderInlineStartWidth: 3,
		borderRadius: corner.card,
		backgroundColor: color.panel,
		boxShadow: elevation.card,
	},
	neutral: { borderInlineStartColor: color.lineStrong },
	success: { borderInlineStartColor: color.success },
	danger: { borderInlineStartColor: color.danger },
	warning: { borderInlineStartColor: color.warning },
	info: { borderInlineStartColor: color.info },
	cardHead: { display: "flex", alignItems: "center", gap: space.sm, minWidth: 0 },
	cardTitle: { margin: 0, fontSize: font.sm, fontFamily: typography.cardTitleFamily, fontWeight: typography.cardTitleWeight, letterSpacing: typography.cardTitleTracking, color: color.fg, overflowWrap: "anywhere" },
	cardText: { margin: 0, fontSize: font.sm, lineHeight: leading.body, color: color.muted },
	fields: { display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(9rem, 1fr))", gap: space.md, margin: 0 },
	field: { display: "grid", gap: space.xxs, minWidth: 0 },
	fieldLabel: { fontSize: font.xs, color: color.faint },
	fieldValue: { margin: 0, fontSize: font.sm, fontWeight: weight.medium, color: color.fg, overflowWrap: "anywhere", fontVariantNumeric: "tabular-nums" },
	actions: { display: "flex", flexWrap: "wrap", gap: space.sm },
	action: {
		minBlockSize: { default: `calc(${density.control} - 2px)`, "@media (pointer: coarse)": density.control },
		minInlineSize: { default: null, "@media (pointer: coarse)": density.control },
		paddingInline: space.lg,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.lineStrong,
		borderRadius: corner.control,
		backgroundColor: { default: color.panel, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.sm,
		fontWeight: weight.medium,
		cursor: "pointer",
		transform: { default: "none", ":active": `scale(${motion.press})` },
		transitionProperty: "background-color, transform",
		transitionDuration: motion.fast,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	primary: { borderColor: color.accent, backgroundColor: { default: color.accent, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.accent } }, color: color.accentFg },
	footer: { fontSize: font.xs, color: color.faint },
	dot: { inlineSize: 8, blockSize: 8, flexShrink: 0, borderRadius: corner.pill, backgroundColor: color.neutral },
	dotSuccess: { backgroundColor: color.success },
	dotDanger: { backgroundColor: color.danger },
	dotWarning: { backgroundColor: color.warning },
	dotInfo: { backgroundColor: color.info },
})

/** "1.4 MB", "820 KB", "12 B". */
/** A file's size as people read it: "46 MB", "1.2 GB". */
export const fileSize = (bytes: number) => formatBytes(bytes)

const extension = (name: string) => {
	const dot = name.lastIndexOf(".")
	return dot <= 0 ? "" : name.slice(dot + 1).toLowerCase()
}

/** A file name split so its end survives truncation: the head ellipsizes, the last 8 characters stay. */
const MiddleName = <M>(h: Html.H<M>, name: string) => {
	const keep = Math.min(name.length, 8)
	return h.span.attrs({ title: name, ...sx(styles.name) }).children(
		h.span.attrs(sx(styles.nameHead)).children(name.slice(0, name.length - keep)),
		h.span.attrs(sx(styles.nameTail)).children(name.slice(name.length - keep)),
	)
}

const isImage = (a: MessageAttachment) => a.type?.startsWith("image/") === true && a.href !== undefined
const isVideo = (a: MessageAttachment) => a.type?.startsWith("video/") === true && a.href !== undefined

/** The tallest a picture or video shows in a message. */
const MEDIA_HEIGHT = 260

/** A picture or video's shape and width from its known size: as wide as fits, at most MEDIA_HEIGHT tall. */
const shapeOf = (a: MessageAttachment) =>
	a.width === undefined || a.height === undefined || a.width <= 0 || a.height <= 0
		? null
		: { ratio: `${a.width} / ${a.height}`, inline: `min(100%, ${Math.round((MEDIA_HEIGHT * a.width) / a.height)}px)` }

/** Files sent with a message: an image as a picture, a video as a player, anything else as a card with its kind and size. */
export const AttachmentCards = <M>(h: Html.H<M>, attachments: ReadonlyArray<MessageAttachment>) =>
	attachments.length > 0 && h.ul.attrs({ "aria-label": t(h, "messageCards.files"), ...sx(styles.list) }).children(
		...attachments.map((a) => {
			const shape = shapeOf(a)
			if (isImage(a)) {
				return h.li.key(a.id).attrs(sx(shape !== null && styles.frame(shape.inline))).children(h.a.attrs({ href: a.href, target: "_blank", rel: "noreferrer", "aria-label": t(h, "messageCards.nameImage", { name: a.name }), ...sx(styles.image) }).children(
					h.img.attrs({
						src: a.href,
						alt: "",
						loading: "lazy",
						...(shape === null ? {} : { width: String(a.width), height: String(a.height) }),
						...sx(styles.img, shape !== null && styles.sized(shape.ratio, "100%")),
					}),
					h.span.attrs(sx(styles.caption)).children(a.name),
				))
			}
			// a video plays in place: its poster, or its first frame, until it's played
			if (isVideo(a)) {
				return h.li.key(a.id).attrs(sx(shape !== null && styles.frame(shape.inline))).children(h.div.attrs(sx(styles.image)).children(
					h.video.attrs({
						src: a.href,
						controls: "",
						playsinline: "",
						preload: a.preview === undefined ? "metadata" : "none",
						"aria-label": a.name,
						...(a.preview === undefined ? {} : { poster: a.preview }),
						...(shape === null ? {} : { width: String(a.width), height: String(a.height) }),
						...sx(styles.video, shape !== null && styles.sized(shape.ratio, "100%")),
					}),
					h.span.attrs(sx(styles.caption)).children(a.name),
				))
			}
			const ext = extension(a.name)
			const tone = ext === "pdf" ? styles.pdf : ["doc", "docx", "md", "txt"].includes(ext) ? styles.doc : ["csv", "xls", "xlsx"].includes(ext) ? styles.sheet : null
			const body = [
				h.span.attrs({ "aria-hidden": "true", ...sx(styles.tile, tone) }).children((ext === "" ? "file" : ext).slice(0, 4).toUpperCase()),
				h.span.attrs(sx(styles.text)).children(
					MiddleName(h, a.name),
					h.span.attrs(sx(styles.meta)).children([ext === "" ? "File" : ext.toUpperCase(), a.size === undefined ? null : fileSize(a.size)].filter((p) => p !== null).join(" · ")),
				),
			]
			return h.li.key(a.id).children(a.href === undefined
				? h.span.attrs(sx(styles.file)).children(...body)
				: h.a.attrs({ href: a.href, download: a.name, ...sx(styles.file) }).children(...body))
		}),
	)

/** A pasted link's preview: the site, the title as a link, a line of description and a thumbnail. */
export const LinkCard = <M>(h: Html.H<M>, link: LinkPreview) =>
	h.div.attrs(sx(styles.link)).children(
		h.div.attrs(sx(styles.linkText)).children(
			h.span.attrs(sx(styles.site)).children(link.site, link.state !== undefined && h.span.attrs(sx(styles.state)).children(link.state)),
			h.a.attrs({ href: link.url, target: "_blank", rel: "noreferrer", ...sx(styles.title) }).children(link.title),
			link.description !== undefined && h.p.attrs(sx(styles.description)).children(link.description),
		),
		link.image !== undefined && h.img.attrs({ src: link.image, alt: "", width: "72", height: "72", loading: "lazy", ...sx(styles.thumb) }),
	)

/** A link's preview on its way: its site, and a bar where the title will be. */
export const PendingLinkCard = <M>(h: Html.H<M>, url: string) =>
	h.div.attrs({ role: "status", "aria-busy": "true", "aria-label": t(h, "messageCards.loadingPreview", { site: linkHost(url) }), ...sx(styles.link) }).children(
		h.div.attrs({ "aria-hidden": "true", ...sx(styles.linkText) }).children(
			h.span.attrs(sx(styles.site)).children(linkHost(url)),
			h.span.attrs(sx(shimmer, styles.bar)),
		),
	)

type ButtonBuilder<M> = Html.Element<M, never, Html.Events, HTMLButtonElement, "button">

/** An app's card. `action` binds each button's press: it gets the button and the action's id. */
export const AppCardView = <M>(h: Html.H<M>, card: AppCard, action: (button: ButtonBuilder<M>, id: string) => ButtonBuilder<M>) => {
	const tone = card.tone ?? "neutral"
	return h.section.attrs({ "aria-label": card.title, ...sx(styles.card, styles[tone]) }).children(
		h.div.attrs(sx(styles.cardHead)).children(
			h.span.attrs({ "aria-hidden": "true", ...sx(styles.dot, tone === "success" && styles.dotSuccess, tone === "danger" && styles.dotDanger,
				tone === "warning" && styles.dotWarning, tone === "info" && styles.dotInfo) }),
			h.h4.attrs(sx(styles.cardTitle)).children(card.title),
		),
		card.text !== undefined && h.p.attrs(sx(styles.cardText)).children(card.text),
		(card.fields ?? []).length > 0 && h.dl.attrs(sx(styles.fields)).children(
			...(card.fields ?? []).map((f) => h.div.key(f.label).attrs(sx(styles.field)).children(
				h.dt.attrs(sx(styles.fieldLabel)).children(f.label),
				h.dd.attrs(sx(styles.fieldValue)).children(f.value),
			)),
		),
		(card.actions ?? []).length > 0 && h.div.attrs(sx(styles.actions)).children(
			...(card.actions ?? []).map((a) => action(h.button.key(a.id).attrs({ type: "button", ...sx(styles.action, a.primary && styles.primary) }), a.id).children(a.label)),
		),
		card.footer !== undefined && h.span.attrs(sx(styles.footer)).children(card.footer),
	)
}
