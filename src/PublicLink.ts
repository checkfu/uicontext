import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { FrameIcon } from "./AppFrame.ts"
import { Button, ButtonLabel } from "./Button.ts"
import { CopyButton } from "./CopyButton.ts"
import { labels } from "./Locale.ts"
import { publicLinkLabels } from "./locale/en/publicLink.ts"
import { changeable, PublicLinkEvents, PublicLinkLogic, PublicLinkMessage, PublicLinkProps } from "./PublicLink.core.ts"
import { liveRegion, sx } from "./Sx.ts"
import { Switch } from "./Switch.ts"
import { color, corner, family, font, space, stroke, weight } from "./tokens.stylex.ts"

const { t } = labels(publicLinkLabels)

// Public Link: share one thing by its address, with no sign-in, as a card. Off, it says only you
// can see it and offers Make a link. On, it shows the address with Copy, says what a reader gets,
// and offers Turn off link, which asks first: a new link is a new address. A page on the open web
// adds `indexing` (may search engines list it) and, while it has no link of its own, `via`.
//
//   PublicLink(h, { key: page.id, props: { id: page.id, url: page.shareUrl, can: ["share"], pending },
//     onEmit: { RequestedLink: () => Msg.SharedPage(), RequestedStop: () => Msg.UnsharedPage() } })

export { PublicLinkEvents, PublicLinkMessage, PublicLinkProps }

const styles = stylex.create({
	card: {
		display: "flex", flexDirection: "column", gap: space.md, minWidth: 0, padding: space.lg,
		borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.card, backgroundColor: color.panel,
	},
	head: { display: "flex", alignItems: "flex-start", gap: space.md, minWidth: 0 },
	mark: { display: "grid", placeItems: "center", flexShrink: 0, inlineSize: 32, blockSize: 32, borderRadius: corner.control, backgroundColor: color.raised, color: color.muted },
	on: { color: color.accent },
	text: { display: "flex", flexDirection: "column", gap: space.xxs, minWidth: 0, flexGrow: 1 },
	title: { margin: 0, fontSize: font.sm, fontWeight: weight.semibold, color: color.fg },
	line: { margin: 0, fontSize: font.sm, color: color.muted },
	row: { display: "flex", alignItems: "center", gap: space.sm, flexWrap: "wrap", minWidth: 0 },
	url: {
		flexGrow: 1, flexBasis: "14rem", minWidth: 0, margin: 0, paddingBlock: space.xs, paddingInline: space.sm, borderRadius: corner.control,
		backgroundColor: color.raised, fontFamily: family.mono, fontSize: font.xs, color: color.fg, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
	},
	confirm: { display: "flex", flexDirection: "column", gap: space.sm, padding: space.md, borderRadius: corner.control, backgroundColor: color.raised },
	refusal: { margin: 0, fontSize: font.sm, color: color.danger },
})

export const PublicLink = /* @__PURE__ */ Html.component(PublicLinkLogic).make({
	view: (h, model) => {
		const props = h.props
		const pending = props.pending ?? null
		const on = props.url !== null
		const may = props.can.includes("share")
		return h.section.attrs({ "aria-label": props.title ?? t(h, "publicLink.title"), ...sx(styles.card) }).children(
			h.div.attrs(sx(styles.head)).children(
				h.span.attrs({ "aria-hidden": "true", ...sx(styles.mark, on && styles.on) }).children(FrameIcon(h, "globe", 16)),
				h.div.attrs(sx(styles.text)).children(
					h.p.attrs(sx(styles.title)).children(props.title ?? t(h, "publicLink.title")),
					h.p.attrs({ role: "status", ...sx(styles.line) }).children(on ? (props.scope ?? t(h, "publicLink.anyone"))
						: (props.via ?? null) !== null ? t(h, "publicLink.via", { name: props.via ?? "" }) : t(h, "publicLink.private")),
				),
			),
			props.url !== null && h.div.attrs(sx(styles.row)).children(
				h.p.attrs({ title: props.url, "aria-label": t(h, "publicLink.link"), ...sx(styles.url) }).children(props.url),
				CopyButton(h, { key: `copy:${props.id}`, props: { value: props.url, label: t(h, "publicLink.copy") } }),
			),
			on && props.indexing !== undefined && Switch(h, {
				key: `indexing:${props.id}`, checked: props.indexing, size: "sm", label: t(h, "publicLink.indexing"),
				disabled: !may || !changeable(props), onToggle: (indexing) => PublicLinkMessage.ToggledIndexing({ indexing }),
			}),
			may && !model.confirming && h.div.attrs(sx(styles.row)).children(
				on
					? Button(h, { size: "sm", emphasis: "ghost", tone: "danger" }).disabled(!changeable(props)).on("click", PublicLinkMessage.PressedStop())
						.children(ButtonLabel(h, pending === "stop", t(h, "publicLink.stop"), t(h, "publicLink.stopping")))
					: Button(h, { size: "sm", tone: "primary" }).disabled(!changeable(props)).on("click", PublicLinkMessage.PressedMake())
						.children(ButtonLabel(h, pending === "make", t(h, "publicLink.make"), t(h, "publicLink.making"))),
			),
			model.confirming && h.div.attrs({ role: "alertdialog", "aria-label": t(h, "publicLink.stop"), ...sx(styles.confirm) }).children(
				h.p.attrs(sx(styles.line)).children(t(h, "publicLink.confirmStop")),
				h.div.attrs(sx(styles.row)).children(
					Button(h, { size: "sm", tone: "danger" }).on("click", PublicLinkMessage.ConfirmedStop()).children(t(h, "publicLink.stop")),
					Button(h, { size: "sm", emphasis: "ghost" }).on("click", PublicLinkMessage.CancelledStop()).children(t(h, "publicLink.keep")),
				),
			),
			h.p.attrs({ role: "alert", ...sx(liveRegion.quiet, styles.refusal) }).children(props.refusal ?? null),
		)
	},
})
