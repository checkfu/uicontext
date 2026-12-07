import { Query } from "effect/ui"
import { Schema } from "effect"
import { Block } from "../../../Blocks.ts"
import { formatNumber, pluralOf } from "../../../domain/Format.ts"

// The mail client's nouns. A conversation (a thread) holds messages; where it lives (the inbox,
// archived, spam, trash, snoozed) is state on the thread, and so are its star and labels, so a
// change to a conversation is one small, reversible edit. Drafts, scheduled sends and settings
// sit beside the threads. Search reads the same threads through `parseSearch` and `matches`.

export const MailTag = Query.Tag("email/Mail")

export const Address = /* @__PURE__ */ Schema.Struct({ name: Schema.String, email: Schema.String })
export type Address = typeof Address.Type

/** Who is signed in. The sample service writes as this person. */
export const me: Address = { name: "Chioma Okafor", email: "chioma@tidewater.studio" }
export const isMe = (address: Address) => address.email.toLowerCase() === me.email

/** What kind of sender a conversation is from: people land in Important, the rest in Other. */
export const SenderKind = /* @__PURE__ */ Schema.Literals(["person", "notification", "newsletter", "receipt"])
export type SenderKind = typeof SenderKind.Type

export const Attachment = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	name: Schema.String,
	/** bytes */
	size: Schema.Number,
	/** a MIME type */
	type: Schema.String,
	/** a picture's address, for a thumbnail and the preview */
	preview: Schema.optional(Schema.String),
})
export type Attachment = typeof Attachment.Type

export const InviteResponse = /* @__PURE__ */ Schema.Literals(["yes", "maybe", "no"])
export type InviteResponse = typeof InviteResponse.Type

export const Invite = /* @__PURE__ */ Schema.Struct({
	title: Schema.String,
	/** ISO instants */
	start: Schema.String,
	end: Schema.String,
	location: Schema.NullOr(Schema.String),
	organizer: Address,
	/** how many are invited, organizer included */
	guests: Schema.Number,
	response: Schema.NullOr(InviteResponse),
})
export type Invite = typeof Invite.Type

export const Message = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	from: Address,
	to: Schema.Array(Address),
	cc: Schema.Array(Address),
	/** ISO instant it arrived or went out */
	at: Schema.String,
	/** the new text, as Markdown */
	body: Schema.String,
	/** the earlier message it quotes, folded away when shown */
	quoted: Schema.NullOr(Schema.String),
	attachments: Schema.Array(Attachment),
	invite: Schema.NullOr(Invite),
	unread: Schema.Boolean,
})
export type Message = typeof Message.Type

/** A mailing list's sender: it can be unsubscribed from. */
export const MailingList = /* @__PURE__ */ Schema.Struct({ name: Schema.String, unsubscribed: Schema.Boolean })

export const Thread = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	subject: Schema.String,
	kind: SenderKind,
	labels: Schema.Array(Schema.String),
	starred: Schema.Boolean,
	/** in the inbox, unless archived or snoozed */
	inbox: Schema.Boolean,
	spam: Schema.Boolean,
	trash: Schema.Boolean,
	/** ISO instant it comes back to the inbox */
	snoozedUntil: Schema.NullOr(Schema.String),
	list: Schema.NullOr(MailingList),
	messages: Schema.Array(Message),
})
export type Thread = typeof Thread.Type

/** One conversation's row in a list: what it takes to show it, triage it and reply to it. */
export const ThreadSummary = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	subject: Schema.String,
	snippet: Schema.String,
	/** the newest message's time; a snooze that ran out counts as new */
	at: Schema.String,
	/** the senders, oldest first, each once */
	senders: Schema.Array(Address),
	/** everyone a message went to, each once */
	recipients: Schema.Array(Address),
	count: Schema.Number,
	unread: Schema.Boolean,
	starred: Schema.Boolean,
	kind: SenderKind,
	labels: Schema.Array(Schema.String),
	attachments: Schema.Boolean,
	inbox: Schema.Boolean,
	spam: Schema.Boolean,
	trash: Schema.Boolean,
	snoozedUntil: Schema.NullOr(Schema.String),
	/** I wrote at least one message */
	sent: Schema.Boolean,
	/** whom a reply goes to: the newest message's sender and recipients */
	last: Schema.Struct({ id: Schema.String, from: Address, to: Schema.Array(Address), cc: Schema.Array(Address), at: Schema.String, body: Schema.String }),
	/** lowercased text of every message, for search on the client */
	text: Schema.String,
})
export type ThreadSummary = typeof ThreadSummary.Type

export const Label = /* @__PURE__ */ Schema.Struct({ id: Schema.String, name: Schema.String, color: Schema.String })
export type Label = typeof Label.Type

export const Contact = /* @__PURE__ */ Schema.Struct({ name: Schema.String, email: Schema.String, /** how often you write to them */ score: Schema.Number })
export type Contact = typeof Contact.Type

// --- changes ------------------------------------------------------------------------------------

export const ThreadChange = /* @__PURE__ */ Schema.Union([
	Schema.TaggedStruct("Archive", {}),
	Schema.TaggedStruct("MoveToInbox", {}),
	Schema.TaggedStruct("Trash", {}),
	Schema.TaggedStruct("Spam", {}),
	Schema.TaggedStruct("Star", { on: Schema.Boolean }),
	Schema.TaggedStruct("Read", { on: Schema.Boolean }),
	Schema.TaggedStruct("Label", { label: Schema.String, on: Schema.Boolean }),
	/** the label picker's answer: labels to add and to take off, in one change */
	Schema.TaggedStruct("Labels", { add: Schema.Array(Schema.String), remove: Schema.Array(Schema.String) }),
	Schema.TaggedStruct("Snooze", { until: Schema.String }),
])
export type ThreadChange = typeof ThreadChange.Type

/** A change made, kept so it can be undone: its id, what it did and to how many. */
export const ChangeReceipt = /* @__PURE__ */ Schema.Struct({ id: Schema.String, change: ThreadChange, count: Schema.Number })
export type ChangeReceipt = typeof ChangeReceipt.Type

/** "1 conversation", "3 conversations" */
export const count = (n: number, one: string, other = `${one}s`, locale = "en-US") => `${formatNumber(n, locale)} ${pluralOf(n, locale) === "one" ? one : other}`

/** What a change did, for its toast: "Archived", "3 conversations moved to Trash". */
export const changeSentence = (change: ThreadChange, n: number, labelName: (id: string) => string, when: (iso: string) => string, locale = "en-US"): string => {
	const what = n === 1 ? "Conversation" : count(n, "conversation", "conversations", locale)
	switch (change._tag) {
		case "Archive": return n === 1 ? "Archived" : `${what} archived`
		case "MoveToInbox": return `${what} moved to Inbox`
		case "Trash": return `${what} moved to Trash`
		case "Spam": return `${what} marked as spam`
		case "Star": return change.on ? (n === 1 ? "Starred" : `${what} starred`) : (n === 1 ? "Star removed" : `${what} unstarred`)
		case "Read": return `${what} marked as ${change.on ? "read" : "unread"}`
		case "Label": return change.on ? `Labeled ${labelName(change.label)}` : `Removed from ${labelName(change.label)}`
		case "Labels": return change.add.length > 0 && change.remove.length === 0 ? `Labeled ${change.add.map(labelName).join(", ")}`
			: change.add.length === 0 ? `Removed from ${change.remove.map(labelName).join(", ")}` : "Labels changed"
		case "Snooze": return `Snoozed until ${when(change.until)}`
	}
}

/** The change as it would be applied to a row: the list shows it before the service answers. */
export const applyChange = (t: ThreadSummary, change: ThreadChange): ThreadSummary => {
	switch (change._tag) {
		case "Archive": return { ...t, inbox: false, snoozedUntil: null }
		case "MoveToInbox": return { ...t, inbox: true, trash: false, spam: false, snoozedUntil: null }
		case "Trash": return { ...t, trash: true }
		case "Spam": return { ...t, spam: true }
		case "Star": return { ...t, starred: change.on }
		case "Read": return { ...t, unread: !change.on }
		case "Label": return { ...t, labels: change.on ? [...new Set([...t.labels, change.label])] : t.labels.filter((l) => l !== change.label) }
		case "Labels": return { ...t, labels: [...new Set([...t.labels, ...change.add])].filter((l) => !change.remove.includes(l)) }
		case "Snooze": return { ...t, inbox: false, snoozedUntil: change.until }
	}
}

/** Whether a change takes conversations out of the mailbox they're shown in. */
export const leavesBox = (change: ThreadChange, box: string) => {
	switch (change._tag) {
		case "Archive": case "Trash": case "Spam": case "Snooze": return true
		case "MoveToInbox": return box !== "inbox"
		case "Star": return box === "starred" && !change.on
		case "Label": return box === `label:${change.label}` && !change.on
		case "Labels": return box.startsWith("label:") && change.remove.includes(box.slice(6))
		case "Read": return false
	}
}

// --- mailboxes ----------------------------------------------------------------------------------

export const SystemBox = /* @__PURE__ */ Schema.Literals(["inbox", "starred", "snoozed", "sent", "scheduled", "drafts", "all", "spam", "trash"])
export type SystemBox = typeof SystemBox.Type

export const systemBoxes: ReadonlyArray<{ readonly id: SystemBox; readonly label: string }> = [
	{ id: "inbox", label: "Inbox" },
	{ id: "starred", label: "Starred" },
	{ id: "snoozed", label: "Snoozed" },
	{ id: "sent", label: "Sent" },
	{ id: "scheduled", label: "Scheduled" },
	{ id: "drafts", label: "Drafts" },
	{ id: "all", label: "All mail" },
	{ id: "spam", label: "Spam" },
	{ id: "trash", label: "Trash" },
]

/** A snooze that has run out brings the conversation back to the inbox. */
export const snoozeOver = (t: { readonly snoozedUntil: string | null }, now: string) => t.snoozedUntil !== null && t.snoozedUntil <= now

/** Whether a conversation shows in a mailbox: a system box's id, or `label:<id>`. */
export const inBox = (t: ThreadSummary, box: string, now: string): boolean => {
	const live = !t.trash && !t.spam
	switch (box) {
		case "inbox": return live && (t.inbox || snoozeOver(t, now))
		case "starred": return live && t.starred
		case "snoozed": return live && t.snoozedUntil !== null && !snoozeOver(t, now)
		case "sent": return live && t.sent
		case "all": return live
		case "spam": return t.spam && !t.trash
		case "trash": return t.trash
		default: return box.startsWith("label:") && live && t.labels.includes(box.slice(6))
	}
}

/** When a row sorts: a returned snooze sorts as if it just arrived. */
export const sortTime = (t: ThreadSummary, now: string) => (snoozeOver(t, now) && t.snoozedUntil! > t.at ? t.snoozedUntil! : t.at)

// --- drafts and sending --------------------------------------------------------------------------

export const Draft = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	/** the conversation it answers, if any */
	thread: Schema.NullOr(Schema.String),
	to: Schema.Array(Address),
	cc: Schema.Array(Address),
	bcc: Schema.Array(Address),
	subject: Schema.String,
	body: Schema.Array(Block),
	/** the earlier message, quoted below the reply */
	quoted: Schema.NullOr(Schema.String),
	attachments: Schema.Array(Attachment),
	signature: Schema.NullOr(Schema.String),
	updatedAt: Schema.String,
})
export type Draft = typeof Draft.Type

/** A message waiting to go: in its undo window, or scheduled for later. */
export const Outgoing = /* @__PURE__ */ Schema.Struct({ id: Schema.String, draft: Draft, at: Schema.String })
export type Outgoing = typeof Outgoing.Type

// --- settings -----------------------------------------------------------------------------------

export const Signature = /* @__PURE__ */ Schema.Struct({ id: Schema.String, name: Schema.String, body: Schema.String })
export type Signature = typeof Signature.Type

export const FilterAction = /* @__PURE__ */ Schema.Literals(["skipInbox", "label", "star", "markRead", "trash"])
export type FilterAction = typeof FilterAction.Type
export const filterActions: ReadonlyArray<{ readonly value: FilterAction; readonly label: string }> = [
	{ value: "skipInbox", label: "Skip the inbox" },
	{ value: "label", label: "Apply a label" },
	{ value: "star", label: "Star it" },
	{ value: "markRead", label: "Mark as read" },
	{ value: "trash", label: "Delete it" },
]

export const Filter = /* @__PURE__ */ Schema.Struct({ id: Schema.String, query: Schema.String, action: FilterAction, label: Schema.NullOr(Schema.String) })
export type Filter = typeof Filter.Type

export const Vacation = /* @__PURE__ */ Schema.Struct({
	on: Schema.Boolean,
	/** ISO dates */
	start: Schema.String,
	end: Schema.NullOr(Schema.String),
	subject: Schema.String,
	body: Schema.String,
	/** answer only people in your contacts */
	contactsOnly: Schema.Boolean,
})
export type Vacation = typeof Vacation.Type

export const Settings = /* @__PURE__ */ Schema.Struct({
	signatures: Schema.Array(Signature),
	/** the signature new messages start with */
	defaultSignature: Schema.NullOr(Schema.String),
	filters: Schema.Array(Filter),
	vacation: Vacation,
})
export type Settings = typeof Settings.Type

// --- errors -------------------------------------------------------------------------------------

export class MailNotFound extends Schema.TaggedError<MailNotFound>()("MailNotFound", { id: Schema.String }) {}
export class MailRefused extends Schema.TaggedError<MailRefused>()("MailRefused", { reason: Schema.String }) {}

// --- search -------------------------------------------------------------------------------------

/** A search, read from what was typed: operators, and the words left over. */
export interface ParsedSearch {
	readonly words: ReadonlyArray<string>
	readonly from: ReadonlyArray<string>
	readonly to: ReadonlyArray<string>
	readonly has: ReadonlyArray<string>
	readonly is: ReadonlyArray<string>
	readonly in: string | null
	readonly label: ReadonlyArray<string>
	readonly before: string | null
	readonly after: string | null
	/** operators it couldn't read, to say so */
	readonly unknown: ReadonlyArray<string>
}

/** The operators search understands, with what each does, for the suggestions under the field. */
export const searchOperators: ReadonlyArray<{ readonly token: string; readonly hint: string }> = [
	{ token: "from:", hint: "Sent by a person or address" },
	{ token: "to:", hint: "Sent to a person or address" },
	{ token: "has:attachment", hint: "Has files attached" },
	{ token: "is:unread", hint: "Not read yet" },
	{ token: "is:starred", hint: "Starred" },
	{ token: "before:", hint: "Before a date, as 2026-11-01" },
	{ token: "after:", hint: "After a date, as 2026-11-01" },
	{ token: "in:", hint: "In a mailbox: inbox, sent, spam, trash, anywhere" },
	{ token: "label:", hint: "With a label" },
]

const tokenize = (q: string): ReadonlyArray<string> => [...q.matchAll(/(\S+?:"[^"]*"?|"[^"]*"?|\S+)/gu)].map((m) => m[0])
const unquote = (s: string) => s.replace(/^"|"$/gu, "")
/** "2026/11/01", "2026-11-1" → "2026-11-01"; anything else → null */
const isoDay = (s: string) => {
	const m = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/u.exec(s)
	return m === null ? null : `${m[1]}-${m[2]!.padStart(2, "0")}-${m[3]!.padStart(2, "0")}`
}

export const parseSearch = (q: string): ParsedSearch => {
	const out = { words: [] as Array<string>, from: [] as Array<string>, to: [] as Array<string>, has: [] as Array<string>, is: [] as Array<string>,
		in: null as string | null, label: [] as Array<string>, before: null as string | null, after: null as string | null, unknown: [] as Array<string> }
	for (const token of tokenize(q)) {
		const colon = token.indexOf(":")
		const key = colon > 0 ? token.slice(0, colon).toLowerCase() : ""
		const value = unquote(token.slice(colon + 1)).toLowerCase()
		if (colon <= 0 || value === "" && !["from", "to", "has", "is", "in", "label", "before", "after"].includes(key)) {
			out.words.push(unquote(token).toLowerCase())
			continue
		}
		switch (key) {
			case "from": if (value !== "") out.from.push(value); break
			case "to": if (value !== "") out.to.push(value); break
			case "has": if (value !== "") out.has.push(value); break
			case "is": if (value !== "") out.is.push(value); break
			case "in": if (value !== "") out.in = value; break
			case "label": if (value !== "") out.label.push(value); break
			case "before": { const d = isoDay(value); if (d === null) out.unknown.push(token); else out.before = d; break }
			case "after": { const d = isoDay(value); if (d === null) out.unknown.push(token); else out.after = d; break }
			// a word with a colon in it, such as a time: search for it as written
			default: out.words.push(unquote(token).toLowerCase())
		}
	}
	return out
}

const addressText = (a: Address) => `${a.name} ${a.email}`.toLowerCase()

/** Whether a conversation answers a search. `labels` maps label ids to names; `localDay` reads a time as the reader's date. */
export const matches = (t: ThreadSummary, s: ParsedSearch, options: { readonly now: string; readonly labels: ReadonlyMap<string, string>; readonly localDay: (iso: string) => string }): boolean => {
	if (s.in === null || s.in === "inbox" || s.in === "sent" || s.in === "starred" || s.in === "snoozed") {
		if (t.trash || t.spam) return false
	}
	if (s.in !== null && s.in !== "anywhere" && !inBox(t, s.in === "archive" ? "all" : s.in, options.now)) return false
	if (s.in === "archive" && (t.inbox || t.snoozedUntil !== null)) return false
	for (const w of s.words) if (!t.text.includes(w) && !t.subject.toLowerCase().includes(w)) return false
	for (const f of s.from) if (!t.senders.some((a) => addressText(a).includes(f) || (f === "me" && isMe(a)))) return false
	for (const to of s.to) if (!t.recipients.some((a) => addressText(a).includes(to) || (to === "me" && isMe(a)))) return false
	for (const h of s.has) if (h === "attachment" ? !t.attachments : h === "star" ? !t.starred : false) return false
	for (const i of s.is) {
		if (i === "unread" && !t.unread) return false
		if (i === "read" && t.unread) return false
		if (i === "starred" && !t.starred) return false
		if (i === "snoozed" && t.snoozedUntil === null) return false
	}
	for (const l of s.label) if (!t.labels.some((id) => id === l || options.labels.get(id)?.toLowerCase() === l)) return false
	const day = options.localDay(t.at)
	if (s.before !== null && day >= s.before) return false
	if (s.after !== null && day < s.after) return false
	return true
}

/** The plain words of a search, to highlight in results. */
export const searchWords = (q: string) => parseSearch(q).words.filter((w) => w.length > 1)

/** A short preview of Markdown: one line, without its marks. */
export const snippetOf = (markdown: string) =>
	markdown.replace(/^#+\s|^[-*>]\s|^\d+\.\s/gmu, "").replace(/\*\*|__|`|\[([^\]]*)\]\([^)]*\)/gu, "$1").replace(/\s+/gu, " ").trim()

/** "Re: Q4 plan" for a reply; one "Re:" however deep the thread. */
export const replySubject = (subject: string, forward = false) => {
	const bare = subject.replace(/^((re|fwd?):\s*)+/iu, "")
	return `${forward ? "Fwd" : "Re"}: ${bare}`
}

/** Reads typed addresses: "Ana <ana@x.com>, bo@y.org" → each, with a name where one was given. */
export const parseAddresses = (text: string): ReadonlyArray<Address> =>
	text.split(/[,;\n]+/u).map((part) => part.trim()).filter((part) => part !== "").map((part) => {
		const angled = /^(.*?)<([^>]+)>$/u.exec(part)
		if (angled !== null) return { name: angled[1]!.trim().replace(/^"|"$/gu, ""), email: angled[2]!.trim() }
		return { name: "", email: part }
	})

/** A plausible address: something, an @, a domain with a dot. */
export const validEmail = (email: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(email)

/** How a person is named in a list: their name, or the address when there's none. */
export const displayName = (a: Address) => (isMe(a) ? "me" : a.name.trim() !== "" ? a.name : a.email)
export const firstName = (a: Address) => (isMe(a) ? "me" : a.name.trim() !== "" ? a.name.split(/\s+/u)[0]! : a.email.split("@")[0]!)
