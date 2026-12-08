import { Subscription, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema, Stream } from "effect"
import { closeToast, showToast, ToastProvider, ToastVariant } from "../../../Toast.ts"
import { localeSource } from "../../../Locale.ts"

// The root renders the Toaster, so it sits above the toasts' provider and can't post to it. It
// writes what to say as `notices` instead, and this child, inside the Toaster, posts each one once.
// A notice's `key` is unique; its `id` is the toast's, so a later notice with the same id replaces
// the toast, and `close` takes one away first.

export const Notice = Schema.Struct({
	key: Schema.String,
	id: Schema.String,
	title: Schema.String,
	description: Schema.optional(Schema.String),
	variant: Schema.optional(ToastVariant),
	timeout: Schema.optional(Schema.Number),
	/** a toast to close first, by id */
	close: Schema.optional(Schema.String),
})
export type Notice = typeof Notice.Type

const NoticesMessage = UiSchema.TaggedEnum({ ReceivedNotice: { notice: Notice } })

export const Notices = Html.component({
	name: "Notices",
	props: Schema.Struct({ notices: Schema.Array(Notice) }),
	model: Schema.Struct({ posted: Schema.Array(Schema.String) }),
	message: NoticesMessage,
	reads: { locale: localeSource, toast: { provider: ToastProvider, optional: true } },
}).make({
	init: () => ({ posted: [] }),
	subscriptions: ($) => $.props.notices.length === 0 ? [] : [
		Subscription.make("notices", $.props.notices.map((n) => n.key).join("|"), () => Stream.fromIterable($.props.notices.map((notice) => NoticesMessage.ReceivedNotice({ notice })))),
	],
	update: {
		ReceivedNotice: ($, { notice: n }) => {
			if ($.model.posted.includes(n.key)) return $.model
			const toast = showToast({
				id: n.id, title: n.title,
				...(n.description === undefined ? {} : { description: n.description }),
				...(n.variant === undefined ? {} : { variant: n.variant }),
				...(n.timeout === undefined ? {} : { timeout: n.timeout }),
			})
			const posted = $.evolve({ posted: (p) => [...p, n.key].slice(-40) })
			return n.close === undefined ? posted.send(ToastProvider, toast) : posted.send(ToastProvider, closeToast(n.close)).send(ToastProvider, toast)
		},
	},
	view: (h) => h.span.attrs({ hidden: "" }),
})
