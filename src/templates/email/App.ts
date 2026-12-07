import { Command, Component, Mount, Router, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Layer, Option, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import * as Agent from "../../agent/Agent.ts"
import { Button } from "../../Button.ts"
import { Kbd } from "../../Kbd.ts"
import { fromMarkdown } from "../../Blocks.ts"
import { EmptyState } from "../../States.ts"
import { sx } from "../../Sx.ts"
import { Toaster } from "../../Toast.ts"
import { color, corner, elevation, space } from "../../tokens.stylex.ts"
import { clock, sampleNow } from "../shared/clock.ts"
import { AppFrame, frame, PageBar } from "../../AppFrame.ts"
import { followLinks } from "../shared/links.ts"
import { TrackWidth } from "../shared/width.ts"
import { ComposeMode, ComposeWindow } from "./components/Compose.ts"
import { newDraft } from "./components/drafts.ts"
import { Notice, Notices } from "./components/Notices.ts"
import { laterTime } from "./components/format.ts"
import { Address, Draft, inBox, MailTag, me, Outgoing, parseAddresses, SystemBox, systemBoxes } from "./domain/Mail.ts"
import { MailPage } from "./pages/MailPage.ts"
import { SettingsPage, SettingsTab } from "./pages/settings/SettingsPage.ts"
import { GetSettings } from "./queries/GetSettings.ts"
import { ListContacts } from "./queries/ListContacts.ts"
import { ListDrafts } from "./queries/ListDrafts.ts"
import { ListLabels } from "./queries/ListLabels.ts"
import { ListOutbox } from "./queries/ListOutbox.ts"
import { ListThreads } from "./queries/ListThreads.ts"
import { boxRoute, href, MailRoute, SIDEBAR, threadRoute } from "./routes.ts"
import { Mail, MailFixture, MailLive, UNDO_SEND_MS } from "./services/Mail.ts"
import { pageKeys } from "../../PageKeys.ts"
import { localeOf, localeSource } from "../../Locale.ts"

// The mail client's root: it holds the route and the clock, draws the frame (Compose, the
// mailboxes with their counts, the labels, Settings) and picks the page. It owns the `Mail`
// service's lifetime, so every page shares one mailbox, and it holds the compose windows and the
// toasts, so a draft and an Undo outlive a page change. `EmailApp` reads the route from the Router
// you provide (main.ts provides the browser's); `EmailTemplate` brings its own in-memory Router.

export const EmailMessage = UiSchema.TaggedEnum({
	ChangedRoute: { route: MailRoute },
	Ticked: { now: Schema.String },
	FollowedLink: { href: Schema.String },
	Resized: { narrow: Schema.Boolean },
	PressedCompose: {},
	ClickedCompose: {},
	RequestedComposeDraft: { draft: Draft, focus: Schema.Literals(["to", "body"]) },
	ChangedWindowMode: { id: Schema.String, mode: ComposeMode },
	ClosedWindow: { draft: Draft, empty: Schema.Boolean },
	DiscardedWindow: { draft: Draft },
	SentWindow: { draft: Draft, at: Schema.NullOr(Schema.String) },
	SucceededSend: { outgoing: Outgoing, now: Schema.Boolean },
	FailedSend: { draft: Draft, reason: Schema.String },
	CompletedSend: { id: Schema.String },
	/** a toast's Undo */
	UndidChange: { receipt: Schema.String },
	UndidSend: { id: Schema.String },
	RestoredDraft: { id: Schema.String },
	SucceededUndoChange: {},
	FailedUndoChange: { reason: Schema.String },
	SucceededCancelSend: { draft: Draft },
	FailedCancelSend: { reason: Schema.String },
	ClickedViewSent: { id: Schema.String },
	/** an agent opens a mailbox */
	RequestedOpenBox: { box: Schema.String },
	/** an agent opens a conversation */
	RequestedOpenThread: { id: Schema.String },
	/** an agent starts a message for a person to check and send */
	RequestedDraft: { to: Schema.String, subject: Schema.String, body: Schema.String },
})
type EmailMessage = typeof EmailMessage.Type

// --- Commands -------------------------------------------------------------------------------------

export class UndoChange extends Command.Service<UndoChange>()("email/UndoChange", {
	args: { receipt: Schema.String },
	success: EmailMessage,
	invalidates: () => [MailTag],
}) {
	static readonly layer = this.toLayer(Mail.useSync((mail) => ({ receipt }) =>
		mail.undo(receipt).pipe(Effect.match({ onSuccess: () => EmailMessage.SucceededUndoChange(), onFailure: (e) => EmailMessage.FailedUndoChange({ reason: e.reason }) }))))
}

/** Queues the message: it goes after the undo window, or at its scheduled time. */
export class SendDraft extends Command.Service<SendDraft>()("email/SendDraft", {
	args: { draft: Draft, at: Schema.NullOr(Schema.String) },
	success: EmailMessage,
	invalidates: () => [MailTag],
}) {
	static readonly layer = this.toLayer(Mail.useSync((mail) => ({ draft, at }) =>
		mail.send(draft, at).pipe(Effect.match({
			onSuccess: (outgoing) => EmailMessage.SucceededSend({ outgoing, now: at === null }),
			onFailure: (e) => EmailMessage.FailedSend({ draft, reason: e.reason }),
		}))))
}

/** Waits out the undo window, then refreshes, so the message shows in Sent and its conversation. */
export class AwaitSend extends Command.Service<AwaitSend>()("email/AwaitSend", {
	args: { id: Schema.String },
	success: EmailMessage,
	invalidates: () => [MailTag],
}) {
	static readonly layer = this.toLayer(Effect.succeed(({ id }: { readonly id: string }) =>
		Effect.as(Effect.sleep(UNDO_SEND_MS + 300), EmailMessage.CompletedSend({ id }))))
}

export class CancelSend extends Command.Service<CancelSend>()("email/CancelSend", {
	args: { id: Schema.String },
	success: EmailMessage,
	invalidates: () => [MailTag],
}) {
	static readonly layer = this.toLayer(Mail.useSync((mail) => ({ id }) =>
		mail.cancelSend(id).pipe(Effect.match({ onSuccess: (draft) => EmailMessage.SucceededCancelSend({ draft }), onFailure: (e) => EmailMessage.FailedCancelSend({ reason: e.reason }) }))))
}

/** Keeps a closed window's draft, or drops an empty one. */
export class KeepDraft extends Command.Service<KeepDraft>()("email/KeepDraft", {
	args: { draft: Draft, keep: Schema.Boolean },
	invalidates: () => [MailTag],
}) {
	static readonly layer = this.toLayer(Mail.useSync((mail) => ({ draft, keep }) => (keep ? Effect.asVoid(mail.saveDraft(draft)) : mail.deleteDraft(draft.id))))
}

// --- the root ---------------------------------------------------------------------------------------

const ComposeWindowState = Schema.Struct({ draft: Draft, mode: ComposeMode, focus: Schema.Literals(["to", "body"]), sending: Schema.Boolean })

const EmailModel = Schema.Struct({
	route: MailRoute,
	now: Schema.String,
	narrow: Schema.Boolean,
	windows: Schema.Array(ComposeWindowState),
	/** discarded drafts, kept until their Undo goes */
	discarded: Schema.Array(Draft),
	/** what the toasts should say next */
	notices: Schema.Array(Notice),
	seq: Schema.Number,
})
type EmailModel = typeof EmailModel.Type

const FollowLinks = followLinks("Email/FollowLinks", MailRoute, (link) => EmailMessage.FollowedLink({ href: link }))
const push = (route: MailRoute) => Router.push(MailRoute, route).pipe(Command.asNoop)

const EmailAgent = Agent.contract({
	component: "Email",
	message: EmailMessage,
	id: () => "email",
	label: () => "Mail",
	snapshot: {
		schema: Schema.Struct({ page: Schema.String, path: Schema.String, drafts: Schema.Array(Schema.String) }),
		from: (model: EmailModel) => ({ page: model.route._tag, path: MailRoute.print(model.route), drafts: model.windows.map((w) => w.draft.id) }),
	},
	actions: {
		RequestedOpenBox: { description: "Open a mailbox: inbox, starred, snoozed, sent, scheduled, drafts, all, spam, trash, or label:<id>" },
		RequestedOpenThread: { description: "Open a conversation by its id, such as t1" },
		RequestedDraft: { description: "Start a message in a compose window for the person to check and send: to (comma-separated addresses), subject and body (Markdown)" },
	},
})

/** The mailbox a route shows, and the open conversation. */
const placeOf = (route: MailRoute): { readonly box: string; readonly open: string | null; readonly query: string | null } | null => {
	switch (route._tag) {
		case "Inbox": return { box: "inbox", open: null, query: null }
		case "Box": return Schema.is(SystemBox)(route.params.box) ? { box: route.params.box, open: null, query: null } : null
		case "Thread": return Schema.is(SystemBox)(route.params.box) ? { box: route.params.box, open: route.params.id, query: null } : null
		case "Label": return { box: `label:${route.params.label}`, open: null, query: null }
		case "LabelThread": return { box: `label:${route.params.label}`, open: route.params.id, query: null }
		case "Search": return { box: "inbox", open: null, query: route.search.q ?? "" }
		case "SearchThread": return { box: "inbox", open: route.params.id, query: route.search.q ?? "" }
		default: return null
	}
}

const styles = stylex.create({
	// the app is the frame for its fixed layers (a full-screen draft, a phone's compose), so they stay inside it when it's embedded in a page
	app: { position: "relative", height: "100%", minHeight: 0, containerName: "email-app", containerType: "size", contain: "layout" },
	dock: { position: "absolute", insetInlineEnd: space.xl, bottom: 0, zIndex: 20, display: "flex", flexDirection: "row-reverse", alignItems: "end", gap: space.md,
		maxWidth: `calc(100% - ${space.xl} * 2)`, pointerEvents: "none" },
	dockNarrow: { insetInline: 0, flexDirection: "column-reverse", alignItems: "stretch", gap: 0, maxWidth: "100%" },
	compose: { width: "100%", justifyContent: "start", gap: space.sm },
	// on a phone the sidebar is a drawer, so Compose floats over the list
	// above the minimized drafts' bars
	fabRaised: { position: "absolute", insetInlineEnd: space.xl, bottom: `calc(${space.xl} + ${space.xxl} * 2)`, zIndex: 10, height: 48, paddingInline: space.xl, borderRadius: corner.pill, boxShadow: elevation.menu },
	fab: { position: "absolute", insetInlineEnd: space.xl, bottom: space.xl, zIndex: 10, height: 48, paddingInline: space.xl, borderRadius: corner.pill, boxShadow: elevation.menu },
	kbd: { marginInlineStart: "auto" },
})

/** Opens a window for `draft`, or brings its window back if it's already open. */
const opened = (model: EmailModel, draft: Draft, focus: "to" | "body"): EmailModel["windows"] => {
	const existing = model.windows.find((w) => w.draft.id === draft.id)
	// one window open at a time on a phone; two side by side on a wider screen
	const room = model.narrow ? 0 : 1
	const others = model.windows.filter((w) => w.draft.id !== draft.id)
	let open = 0
	const rest = [...others].reverse().map((w) => {
		if (w.mode === "minimized" || w.sending) return w
		open++
		return open > room || w.mode === "expanded" ? { ...w, mode: "minimized" as const } : w
	}).reverse()
	return [...rest, existing === undefined ? { draft, mode: "open" as const, focus, sending: false } : { ...existing, mode: "open" as const }]
}

const EmailDef = Html.component({
	name: "Email",
	props: Schema.Struct({
		route: Schema.optional(MailRoute),
		account: Schema.optional(Schema.Struct({ name: Schema.String, meta: Schema.String })),
		fixture: Schema.optional(Schema.Literals(["sample", "worst", "empty"])),
	}),
	model: EmailModel,
	message: EmailMessage,
	reads: { locale: localeSource },
	queries: {
		threads: { query: ListThreads, args: () => ({}) },
		labels: { query: ListLabels, args: () => ({}) },
		drafts: { query: ListDrafts, args: () => ({}) },
		outbox: { query: ListOutbox, args: () => ({}) },
		settings: { query: GetSettings, args: () => ({}) },
		contacts: { query: ListContacts, args: () => ({}) },
	},
	restore: (model) => ({ ...model, windows: model.windows.filter((w) => !w.sending), notices: [] }),
})

/** Adds a toast for the Notices child to post. */
const say = (model: EmailModel, notice: Omit<Notice, "key">): EmailModel["notices"] => [...model.notices.slice(-4), { ...notice, key: `${notice.id}#${model.seq}` }]

/** A new, empty message in a window of its own. */
const compose = EmailDef.update(($) => {
	const signature = AsyncResult.getOrElse($.queries.settings, () => null)?.defaultSignature ?? null
	const draft = newDraft(`draft-${Date.parse($.model.now).toString(36)}-n${$.model.seq}`, $.model.now, signature)
	return $.evolve({ seq: (n) => n + 1, windows: opened($.model, draft, "to") })
})

export const EmailNoDeps = EmailDef.make({
	init: ($) => ({ route: $.props.route ?? MailRoute.Inbox(), now: sampleNow, narrow: false, windows: [], discarded: [], notices: [], seq: 0 }),
	subscriptions: ($) => [
		Router.subscription(MailRoute, $.model.route, (route) => EmailMessage.ChangedRoute({ route })),
		clock((now) => EmailMessage.Ticked({ now })),
		EmailAgent($),
		pageKeys("Email", [{ key: "c", message: EmailMessage.PressedCompose() }]),
	],
	update: {
		ChangedRoute: ($, { route }) => $.evolve({ route }),
		Ticked: ($, { now }) => $.evolve({ now }),
		FollowedLink: ($, { href: link }) => Option.match(MailRoute.parse(link), { onNone: () => $.model, onSome: (route) => $.run(push(route)) }),
		Resized: ($, { narrow }) => $.evolve({ narrow }),
		PressedCompose: ($) => $.combine(compose),
		ClickedCompose: ($) => $.combine(compose),
		RequestedComposeDraft: ($, { draft, focus }) => $.evolve({ windows: opened($.model, draft, focus) }),
		ChangedWindowMode: ($, { id, mode }) => {
			const target = $.model.windows.find((w) => w.draft.id === id)
			if (target === undefined) return $.model
			return mode === "minimized" ? $.evolve({ windows: (ws) => ws.map((w) => (w.draft.id === id ? { ...w, mode } : w)) })
				: $.evolve({ windows: opened($.model, target.draft, target.focus).map((w) => (w.draft.id === id ? { ...w, mode } : w)) })
		},
		ClosedWindow: ($, { draft, empty }) => $.evolve({ windows: (ws) => ws.filter((w) => w.draft.id !== draft.id) }).run(KeepDraft.make({ draft, keep: !empty })),
		DiscardedWindow: ($, { draft }) => $.evolve({ windows: (ws) => ws.filter((w) => w.draft.id !== draft.id), discarded: (d) => [...d.filter((x) => x.id !== draft.id), draft].slice(-10) })
			.evolve({ notices: say($.model, { id: `discarded:${draft.id}`, title: "Draft discarded" }), seq: (n) => n + 1 })
			.run(KeepDraft.make({ draft, keep: false })),
		RestoredDraft: ($, { id }) => {
			const draft = $.model.discarded.find((d) => d.id === id)
			if (draft === undefined) return $.model
			return $.evolve({ discarded: (d) => d.filter((x) => x.id !== id), windows: opened($.model, draft, "body") }).run(KeepDraft.make({ draft, keep: true }))
		},
		SentWindow: ($, { draft, at }) => $.evolve({ windows: (ws) => ws.map((w) => (w.draft.id === draft.id ? { ...w, draft, sending: true } : w)) })
			.run(SendDraft.make({ draft, at })),
		SucceededSend: ($, { outgoing, now }) => {
			const closed = $.evolve({ windows: (ws) => ws.filter((w) => w.draft.id !== outgoing.id) })
			return now
				? closed.evolve({ notices: say($.model, { id: `sending:${outgoing.id}`, title: "Sending…", timeout: UNDO_SEND_MS }), seq: (n) => n + 1 }).run(AwaitSend.make({ id: outgoing.id }))
				: closed.evolve({ notices: say($.model, { id: `scheduled:${outgoing.id}`, title: `Scheduled for ${laterTime(outgoing.at, $.model.now, localeOf($, undefined) ?? "en-US")}`, description: "It waits in Scheduled until then." }), seq: (n) => n + 1 })
		},
		FailedSend: ($, { draft, reason }) => $.evolve({ windows: (ws) => ws.map((w) => (w.draft.id === draft.id ? { ...w, sending: false, mode: "open" as const } : w)), seq: (n) => n + 1,
			notices: say($.model, { id: `send-failed:${$.model.seq}`, title: "Not sent", description: reason, variant: "danger" }) }),
		CompletedSend: ($, { id }) => {
			// it's sent unless Undo took it back in time
			const back = $.model.windows.some((w) => w.draft.id === id)
			return back ? $.model : $.evolve({ notices: say($.model, { id: `sent:${id}`, title: "Message sent", variant: "success" }), seq: (n) => n + 1 })
		},
		UndidChange: ($, { receipt }) => $.run(UndoChange.make({ receipt })),
		SucceededUndoChange: ($) => $.evolve({ seq: (n) => n + 1, notices: say($.model, { id: `undone:${$.model.seq}`, title: "Undone" }) }),
		FailedUndoChange: ($, { reason }) => $.evolve({ seq: (n) => n + 1, notices: say($.model, { id: `undo-failed:${$.model.seq}`, title: "Couldn’t undo", description: reason, variant: "danger" }) }),
		UndidSend: ($, { id }) => $.run(CancelSend.make({ id })),
		SucceededCancelSend: ($, { draft }) => $.evolve({ windows: opened($.model, draft, "body"), seq: (n) => n + 1,
			notices: say($.model, { id: `unsent:${$.model.seq}`, title: "Sending undone", description: "It’s back in the window, as you left it.", close: `sending:${draft.id}` }) }),
		FailedCancelSend: ($, { reason }) => $.evolve({ seq: (n) => n + 1, notices: say($.model, { id: `cancel-failed:${$.model.seq}`, title: "Couldn’t undo", description: reason, variant: "danger" }) }),
		ClickedViewSent: ($, { id }) => {
			const thread = AsyncResult.getOrElse($.queries.threads, () => []).find((t) => t.last.id === `${id}-sent`)
			return thread === undefined ? $.run(push(boxRoute("sent"))) : $.run(push(threadRoute("sent", thread.id, null)))
		},
		RequestedOpenBox: ($, { box }) => $.run(push(boxRoute(box))),
		RequestedOpenThread: ($, { id }) => {
			const t = AsyncResult.getOrElse($.queries.threads, () => []).find((x) => x.id === id)
			const box = t === undefined ? "all" : inBox(t, "inbox", $.model.now) ? "inbox" : t.trash ? "trash" : t.spam ? "spam" : "all"
			return $.run(push(threadRoute(box, id, null)))
		},
		RequestedDraft: ($, { to, subject, body }) => {
			const signature = AsyncResult.getOrElse($.queries.settings, () => null)?.defaultSignature ?? null
			const draft: Draft = { ...newDraft(`draft-agent-${$.model.seq}`, $.model.now, signature), to: parseAddresses(to) as ReadonlyArray<Address>, subject, body: fromMarkdown(body, (() => {
				let n = 0
				return () => `agent-${$.model.seq}-${n++}`
			})()) }
			return $.evolve({ seq: (n) => n + 1, windows: opened($.model, draft, "body") })
		},
	},
	view: (h, model) => {
		const { route, now } = model
		const place = placeOf(route)
		const threads = AsyncResult.getOrElse(h.queries.threads, () => [])
		const labels = AsyncResult.getOrElse(h.queries.labels, () => [])
		const settings = AsyncResult.getOrElse(h.queries.settings, () => null)
		const contacts = AsyncResult.getOrElse(h.queries.contacts, () => [])
		const loaded = AsyncResult.isSuccess(h.queries.threads)
		const unread = (box: string) => (loaded ? threads.filter((t) => t.unread && inBox(t, box, now)).length : undefined)
		const counts: Partial<Record<SystemBox, number | undefined>> = {
			inbox: unread("inbox"),
			snoozed: loaded ? threads.filter((t) => inBox(t, "snoozed", now)).length : undefined,
			drafts: AsyncResult.isSuccess(h.queries.drafts) ? h.queries.drafts.value.length : undefined,
			scheduled: AsyncResult.isSuccess(h.queries.outbox) ? h.queries.outbox.value.filter((o) => o.at > now).length : undefined,
			spam: unread("spam"),
		}
		const icons: Record<SystemBox, Parameters<typeof AppFrame>[1]["sections"][number]["items"][number]["icon"]> = {
			inbox: "inbox", starred: "star", snoozed: "clock", sent: "send", scheduled: "calendar", drafts: "doc", all: "archive", spam: "alert", trash: "trash",
		}
		const current = route._tag === "Settings" || route._tag === "SettingsTab" ? "settings" : place?.query !== null && place !== null ? undefined : place?.box
		const home = href(MailRoute.Inbox())
		const main = place !== null
			? MailPage(h, { key: "mail", props: { box: place.box, open: place.open, query: place.query, now, signature: settings?.defaultSignature ?? null }, onEmit: {
				RequestedCompose: ({ draft, focus }) => EmailMessage.RequestedComposeDraft({ draft, focus }),
			} })
			: route._tag === "Settings" || (route._tag === "SettingsTab" && Schema.is(SettingsTab)(route.params.tab))
				? SettingsPage(h, { key: "settings", props: { tab: route._tag === "SettingsTab" ? route.params.tab as SettingsTab : "signatures", now } })
				: h.div.attrs(sx(frame.page)).children(PageBar(h, { sidebarId: SIDEBAR, trail: [{ label: "Not found" }] }), EmptyState(h, {
					headingLevel: 2, title: "Page not found", hint: "This link doesn’t match a mailbox or a conversation.",
					actions: [h.a.attrs({ href: home }).children("Go to the inbox")],
				}))
		const windows = model.windows.filter((w) => !w.sending)
		return h.div.attrs(sx(frame.root, styles.app)).onMount(FollowLinks()).children(Toaster(h, {
			style: frame.root,
			action: (toast) => {
				const [kind, ...rest] = toast.id.split(":")
				const id = rest.join(":")
				if (kind === "change") return { label: "Undo", message: EmailMessage.UndidChange({ receipt: id }) }
				if (kind === "sending" || kind === "scheduled") return { label: "Undo", message: EmailMessage.UndidSend({ id }) }
				if (kind === "discarded") return { label: "Undo", message: EmailMessage.RestoredDraft({ id }) }
				if (kind === "sent") return { label: "View", message: EmailMessage.ClickedViewSent({ id }) }
				return undefined
			},
			children: [
				Notices(h, { props: { notices: model.notices } }),
				h.div.attrs(sx(frame.root)).onMount(TrackWidth({ at: 640 }).pipe(Mount.map((wide) => EmailMessage.Resized({ narrow: !wide })))).children(AppFrame(h, {
					sidebarId: SIDEBAR,
					app: { name: "Inkwell", mark: "I", href: home },
					agentId: "email-shell",
					account: h.props.account ?? { name: me.name, meta: me.email },
					current,
					sidebarTop: Button(h, { tone: "primary", style: styles.compose }).attrs({ "aria-keyshortcuts": "c" }).on("click", EmailMessage.ClickedCompose())
						.children(TemplateIconPencil(h), "Compose", h.span.attrs({ "aria-hidden": "true", ...sx(styles.kbd) }).children(Kbd(h, "c"))),
					sections: [
						{ items: systemBoxes.filter((b) => b.id !== "spam" && b.id !== "trash" && b.id !== "all").map((b) => ({ id: b.id, label: b.label, href: href(boxRoute(b.id)), icon: icons[b.id], count: counts[b.id] === 0 ? undefined : counts[b.id] })) },
						{ label: "More", items: systemBoxes.filter((b) => b.id === "spam" || b.id === "trash" || b.id === "all").map((b) => ({ id: b.id, label: b.label, href: href(boxRoute(b.id)), icon: icons[b.id], count: counts[b.id] === 0 ? undefined : counts[b.id] })) },
						...(labels.length === 0 ? [] : [{ label: "Labels", items: labels.map((l) => ({ id: `label:${l.id}`, label: l.name, href: href(boxRoute(`label:${l.id}`)), dot: l.color, count: (() => {
							const n = unread(`label:${l.id}`)
							return n === 0 ? undefined : n
						})() })) }]),
						{ items: [{ id: "settings", label: "Settings", href: href(MailRoute.SettingsTab({ params: { tab: "signatures" } })), icon: "settings" }] },
					],
					main,
				})),
				model.narrow && place !== null && place.open === null && !windows.some((w) => w.mode !== "minimized")
					&& Button(h, { tone: "primary", style: windows.length > 0 ? styles.fabRaised : styles.fab }).attrs({ "aria-label": "Compose" }).on("click", EmailMessage.ClickedCompose()).children(TemplateIconPencil(h), "Compose"),
				windows.length > 0 && h.div.attrs({ "aria-label": "Drafts being written", role: "region", ...sx(styles.dock, model.narrow && styles.dockNarrow) }).children(windows.map((w, index) =>
					ComposeWindow(h, {
						key: w.draft.id,
						props: { initial: w.draft, mode: w.mode, now, contacts, signatures: settings?.signatures ?? [], focus: w.focus, index },
						onEmit: {
							RequestedMode: ({ mode }) => EmailMessage.ChangedWindowMode({ id: w.draft.id, mode }),
							RequestedClose: ({ draft, empty }) => EmailMessage.ClosedWindow({ draft, empty }),
							RequestedSend: ({ draft, at }) => EmailMessage.SentWindow({ draft, at }),
							RequestedDiscard: ({ draft }) => EmailMessage.DiscardedWindow({ draft }),
						},
					}))),
			],
		}))
	},
})

const pencil = "M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"
const TemplateIconPencil = (h: Html.H<EmailMessage>) => h.svg.attrs({ width: "15", height: "15", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "1.75",
	"stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" }).children(h.path.attr("d", pencil))

/** The root for a browser entry: the route comes from the Router the entry provides. */
export const EmailApp = EmailNoDeps.pipe(Component.provide(
	Layer.mergeAll(ListThreads.layer, ListLabels.layer, ListDrafts.layer, ListOutbox.layer, GetSettings.layer, ListContacts.layer, UndoChange.layer, SendDraft.layer, AwaitSend.layer, CancelSend.layer, KeepDraft.layer)
		.pipe(Layer.provideMerge(MailLive)),
))

/** The whole app on its own in-memory Router, starting at `route` (the inbox by default), from the `fixture` sample. */
export const EmailTemplate = EmailApp.pipe(Component.provide((props: { readonly route?: MailRoute | undefined; readonly fixture?: "sample" | "worst" | "empty" | undefined }) =>
	props.fixture === undefined
		? Router.memory({ routes: MailRoute, url: MailRoute.print(props.route ?? MailRoute.Inbox()) })
		: Layer.mergeAll(Router.memory({ routes: MailRoute, url: MailRoute.print(props.route ?? MailRoute.Inbox()) }), Layer.succeed(MailFixture, props.fixture))))
