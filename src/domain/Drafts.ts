import { Schema } from "effect"
import type { Glyph } from "./Glyph.ts"
import { Value } from "./Record.ts"

// Drafts: new records closed before they were created, kept so the person can pick up where they
// left off. Each holds its title, a Markdown body, the fields picked so far and the template it came
// from. Closing a new-record form with words in it keeps one; reopening and closing it again replaces
// it; creating the record or throwing it away ends it. Only its owner sees the list. The rules are
// here; an app keeps the list and runs `changeDrafts`.

export const Draft = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	title: Schema.String,
	/** Markdown */
	body: Schema.String,
	values: Schema.Record(Schema.String, Value),
	/** the template it started from */
	template: Schema.NullOr(Schema.String),
	/** when it was last kept, ISO */
	at: Schema.String,
})
export type Draft = typeof Draft.Type

/** What a form sends to keep a draft: with `id`, the draft it replaces. */
export const DraftSave = /* @__PURE__ */ Schema.Struct({
	id: Schema.NullOr(Schema.String),
	title: Schema.String,
	body: Schema.String,
	values: Schema.Record(Schema.String, Value),
	template: Schema.NullOr(Schema.String),
})
export type DraftSave = typeof DraftSave.Type

export const DraftChange = /* @__PURE__ */ Schema.Union([
	/** keeps a draft as `id`, newest first; one already kept under `id` is replaced and moves up */
	Schema.TaggedStruct("Keep", { id: Schema.String, save: DraftSave, at: Schema.String }),
	/** throws these away, or (null) every one */
	Schema.TaggedStruct("Discard", { ids: Schema.NullOr(Schema.Array(Schema.String)) }),
])
export type DraftChange = typeof DraftChange.Type

/** Nothing worth keeping: no title and no body. Fields alone don't make a draft. */
export const isBlankDraft = (draft: { readonly title: string; readonly body: string }) =>
	draft.title.trim() === "" && draft.body.trim() === ""

/** The list after a change. */
export const changeDrafts = (drafts: ReadonlyArray<Draft>, change: DraftChange): ReadonlyArray<Draft> => {
	switch (change._tag) {
		case "Keep": {
			const { save } = change
			const draft: Draft = { id: change.id, title: save.title, body: save.body, values: save.values, template: save.template, at: change.at }
			return [draft, ...drafts.filter((d) => d.id !== change.id)]
		}
		case "Discard": {
			const ids = change.ids
			return ids === null ? [] : drafts.filter((d) => !ids.includes(d.id))
		}
	}
}

/** Markdown's marks off a line: headings, quotes, bullets and checkboxes. */
const plain = (line: string) => line.replace(/^[#>*\-\s[\]x]+/u, "").trim()

/** A draft's first line: its title, or its body's first words when it has none; null when both are empty. */
export const draftHeading = (draft: Pick<Draft, "title" | "body">): string | null => {
	const title = draft.title.trim()
	if (title !== "") return title
	return draft.body.split("\n").map(plain).find((line) => line !== "") ?? null
}

/** A draft's preview: its body as plain words, without the line the heading already took. */
export const draftPreview = (draft: Pick<Draft, "title" | "body">) => {
	const lines = draft.body.split("\n").map(plain).filter((line) => line !== "")
	return (draft.title.trim() === "" ? lines.slice(1) : lines).join(" ")
}

/** What a draft list's card shows. */
export interface DraftCard {
	readonly id: string
	/** the title, or the body's first words; null for "Untitled" */
	readonly heading: string | null
	readonly preview?: string | undefined
	/** a short line at the end of the heading, such as "5m ago" */
	readonly meta?: string | undefined
	/** a status ring or a kind's mark before the heading */
	readonly glyph?: Glyph | undefined
}
