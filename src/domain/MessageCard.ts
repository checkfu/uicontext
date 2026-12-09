import { Schema } from "effect"

// What a message can carry besides its text: a link's preview and an app's card. Kept apart from
// channels, so a conversation that shows them needs no channel code.

/** A link's preview under the message that pasted it. */
export const LinkPreview = /* @__PURE__ */ Schema.Struct({
	url: Schema.String,
	title: Schema.String,
	/** the site's name: "Design board", "Code host" */
	site: Schema.String,
	description: Schema.optional(Schema.String),
	/** a picture's URL */
	image: Schema.optional(Schema.String),
	/** where the linked thing stands now, for a live card that follows it: "Open", "Done" */
	state: Schema.optional(Schema.String),
})
export type LinkPreview = typeof LinkPreview.Type

/** The web addresses a text previews: the first three, each once, without the punctuation that ends a sentence. */
export const previewLinks = (text: string): ReadonlyArray<string> =>
	[...new Set(Array.from(text.matchAll(/https?:\/\/[^\s<>()\]]+/gu), (m) => m[0].replace(/[.,;:!?*_]+$/u, "")))].slice(0, 3)

/** A link's site as a placeholder names it while its preview loads: "design.northwind.dev". */
export const linkHost = (url: string): string => {
	try {
		return new URL(url).hostname.replace(/^www\./u, "")
	} catch {
		return url
	}
}

export const AppCardTone = /* @__PURE__ */ Schema.Literals(["neutral", "success", "danger", "warning", "info"])
export type AppCardTone = typeof AppCardTone.Type

/** An app's card in a message: a title with a tone, short fields, and buttons. */
export const AppCard = /* @__PURE__ */ Schema.Struct({
	title: Schema.String,
	tone: Schema.optional(AppCardTone),
	/** a line under the title */
	text: Schema.optional(Schema.String),
	fields: Schema.optional(Schema.Array(Schema.Struct({ label: Schema.String, value: Schema.String }))),
	/** buttons: their ids reach the app as the message's action */
	actions: Schema.optional(Schema.Array(Schema.Struct({ id: Schema.String, label: Schema.String, primary: Schema.optional(Schema.Boolean) }))),
	/** a quiet line at the bottom: "Ran in 4m 12s" */
	footer: Schema.optional(Schema.String),
})
export type AppCard = typeof AppCard.Type
