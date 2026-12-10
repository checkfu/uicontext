import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Button } from "../Button.ts"
import { CopyButton } from "../CopyButton.ts"
import { Dialog, DialogBody } from "../Dialog.ts"
import { relativeTime } from "../domain/Time.ts"
import { Switch } from "../Switch.ts"
import { sx, liveRegion } from "../Sx.ts"
import { color, corner, font, leading, space, stroke, density, weight, family } from "../tokens.stylex.ts"
import { countLabel, labels, localeSource } from "../Locale.ts"
import { shareConversationLabels } from "../locale/en/shareConversation.ts"
import { SharedLink } from "../Conversation.core.ts"

export { SharedLink }

const { t } = labels(shareConversationLabels)

// Share Conversation: a read-only link to a chat as it is now. The link is a snapshot: messages sent
// after it stay private until the person updates it, and the dialog says how many that is. Copy the
// link, update it, or delete it so it stops working. The app makes and stores the snapshot; every
// change arrives as a request, and the link comes back through `link`.
//
//   ShareConversation(h, { props: { open: model.sharing, title: chat.title, messages: chat.messages.length, link: chat.link, now },
//     onEmit: { RequestedClose: () => Msg.ClosedShare(), RequestedLink: ({ showName }) => Msg.CreatedLink({ showName }), ... } })

export const ShareConversationEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	RequestedClose: {},
	/** make a link to the chat as it is now */
	RequestedLink: { showName: Schema.Boolean },
	/** take the snapshot again, with the messages sent since */
	RequestedUpdate: { showName: Schema.Boolean },
	/** the link stops working */
	RequestedDelete: {},
})

const ShareConversationMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	ClickedClose: {},
	ToggledShowName: { checked: Schema.Boolean },
	ClickedCreate: {},
	ClickedUpdate: {},
	ClickedDelete: {},
})

const styles = stylex.create({
	body: { display: "grid", gap: space.lg },
	preview: {
		display: "grid",
		gap: space.xxs,
		padding: space.lg,
		borderRadius: corner.card,
		backgroundColor: color.raised,
		boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.line}`,
	},
	previewTitle: { margin: 0, fontSize: font.base, fontWeight: weight.semibold, overflowWrap: "anywhere" },
	previewMeta: { margin: 0, color: color.muted, fontSize: font.sm, fontVariantNumeric: "tabular-nums" },
	linkRow: { display: "flex", alignItems: "center", gap: space.sm, minWidth: 0 },
	url: {
		boxSizing: "border-box",
		flexGrow: 1,
		minWidth: 0,
		height: { default: 32, "@media (pointer: coarse)": density.control },
		paddingInline: space.md,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.lineStrong,
		borderRadius: corner.control,
		backgroundColor: color.panel,
		color: color.fg,
		fontFamily: family.mono,
		fontSize: { default: font.sm, "@media (pointer: coarse)": "1rem" },
		textOverflow: "ellipsis",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	stale: {
		display: "flex",
		flexWrap: "wrap",
		alignItems: "center",
		justifyContent: "space-between",
		gap: space.md,
		margin: 0,
		paddingBlock: space.md,
		paddingInline: space.lg,
		borderRadius: corner.control,
		backgroundColor: `color-mix(in srgb, ${color.caution} 10%, ${color.panel})`,
		color: color.fg,
		fontSize: font.sm,
	},
	note: { margin: 0, color: color.muted, fontSize: font.sm, lineHeight: leading.body },
	spacer: { flexGrow: 1 },
	busy: { color: color.muted, fontSize: font.sm },
})

export const ShareConversation = /* @__PURE__ */ Html.component({
	name: "ShareConversation",
	props: Schema.Struct({
		open: Schema.Boolean,
		/** the chat's title, for the preview */
		title: Schema.String,
		/** how many messages the chat has now */
		messages: Schema.Number,
		/** the live link, or null before there is one */
		link: Schema.NullOr(SharedLink),
		/** the present, ISO, for "created 2 hours ago" */
		now: Schema.String,
		/** a request is on its way: the buttons wait */
		busy: Schema.optional(Schema.Boolean),
	}),
	model: Schema.Struct({ showName: Schema.Boolean }),
	message: ShareConversationMessage,
	events: ShareConversationEvents,
	reads: { locale: localeSource },
}).make({
	init: () => ({ showName: false }),
	update: {
		ClickedClose: ($) => $.emit(ShareConversationEvents.RequestedClose()),
		ToggledShowName: ($, { checked }) => $.evolve({ showName: checked }),
		ClickedCreate: ($) => ($.props.busy === true ? $.model : $.emit(ShareConversationEvents.RequestedLink({ showName: $.model.showName }))),
		ClickedUpdate: ($) => ($.props.busy === true ? $.model : $.emit(ShareConversationEvents.RequestedUpdate({ showName: $.props.link?.showName ?? $.model.showName }))),
		ClickedDelete: ($) => ($.props.busy === true ? $.model : $.emit(ShareConversationEvents.RequestedDelete())),
	},
	view: (h, model) => {
		const { open, title, messages, link, now } = h.props
		const busy = h.props.busy === true
		const since = link === null ? 0 : Math.max(0, messages - link.messages)
		return Dialog(h, {
			open,
			onOpenChange: () => ShareConversationMessage.ClickedClose(),
			title: t(h, "shareConversation.shareChat"),
			description: "Anyone with the link can read this chat as it is now. Messages you send later stay private.",
			size: "sm",
			children: [
				DialogBody(h, [h.div.attrs(sx(styles.body)).children(
					h.div.attrs(sx(styles.preview)).children(
						h.p.attrs(sx(styles.previewTitle)).children(title),
						h.p.attrs(sx(styles.previewMeta)).children(
							link === null ? countLabel(h, messages, "message") : t(h, "shareConversation.sharedFormatcountRelativetime", { formatCount: countLabel(h, link.messages, "message"), relativeTime: relativeTime(link.createdAt, now) }),
						),
					),
					link === null
						? Switch(h, { checked: model.showName, label: t(h, "shareConversation.showMyNameOn"), onToggle: (checked) => ShareConversationMessage.ToggledShowName({ checked }) })
						: [
							h.div.key("link").attrs(sx(styles.linkRow)).children(
								h.input.attrs({ type: "text", readonly: "", value: link.url, "aria-label": t(h, "shareConversation.linkToTheChat"), ...sx(styles.url) }),
								CopyButton(h, { key: link.url, props: { value: link.url, label: t(h, "shareConversation.copyLink") } }),
							),
							h.p.key("stale").attrs({ role: "status", ...sx(liveRegion.quiet, styles.stale) }).children(
								since > 0 ? [t(h, since === 1 ? "shareConversation.oneSinceShared" : "shareConversation.manySinceShared", { messages: countLabel(h, since, "message") }),
								Button(h, { size: "sm" }).disabled(busy).on("click", ShareConversationMessage.ClickedUpdate()).children(t(h, "shareConversation.updateLink"))] : null,
							),
							h.p.key("note").attrs(sx(styles.note)).children(link.showName ? t(h, "shareConversation.theSharedChatShows") : t(h, "shareConversation.theSharedChatDoesn")),
						],
				)]),
			],
			footer: [
				link !== null && Button(h, { emphasis: "ghost", tone: "danger" }).disabled(busy).on("click", ShareConversationMessage.ClickedDelete()).children(t(h, "shareConversation.deleteLink")),
				h.span.attrs(sx(styles.spacer)),
				h.span.attrs({ role: "status", ...sx(liveRegion.quiet, styles.busy) }).children(busy ? t(h, "shareConversation.saving") : null),
				link === null
					? Button(h, { tone: "primary" }).disabled(busy).on("click", ShareConversationMessage.ClickedCreate()).children(t(h, "shareConversation.createLink"))
					: Button(h, {}).on("click", ShareConversationMessage.ClickedClose()).children(t(h, "shareConversation.done")),
			],
		})
	},
})
