import { Command, Mount } from "effect/ui"
import { Effect, Option, Queue, Schema, Stream } from "effect"

// Saved progress: a long form or a wizard keeps what was typed in the browser, so a reload, a closed
// tab or tomorrow's visit picks up where it stopped. The draft is the form's own Schema-encoded
// state under a key; one that no longer decodes (the form changed since) is ignored.
//
//   $.evolve({ form }).run(saveDraft("onboarding", OnboardingDraft, { form, step }))
//   h.div.onMount(RestoreDraft({ key: "onboarding" }).pipe(Mount.map(({ json }) => Msg.FoundDraft({ json }))))
//   clearDraft("onboarding")   // once it's submitted

const storageKey = (key: string) => `uicontext:draft:${key}`

const SaveDraft = /* @__PURE__ */ Command.make("Form.SaveDraft", { args: { key: Schema.String, json: Schema.String } }, ({ key, json }) =>
	Effect.sync(() => {
		try {
			localStorage.setItem(storageKey(key), json)
		} catch {
			// a browser that refuses storage (private mode, a full quota) just doesn't remember
		}
	}),
)

const ClearDraft = /* @__PURE__ */ Command.make("Form.ClearDraft", { args: { key: Schema.String } }, ({ key }) =>
	Effect.sync(() => {
		try {
			localStorage.removeItem(storageKey(key))
		} catch {
			// nothing was kept
		}
	}),
)

/** Keeps `value`, encoded by `schema`, under `key`. A newer save replaces an older one still in flight. */
export const saveDraft = <A, I>(key: string, schema: Schema.Codec<A, I>, value: A) =>
	SaveDraft.make({ key, json: JSON.stringify(Schema.encodeSync(schema)(value)) }).pipe(Command.asNoop)

export const clearDraft = (key: string) => ClearDraft.make({ key }).pipe(Command.asNoop)

/** Reads the draft kept under `key` once the element is on the page, and reports it if there is one. */
export const RestoreDraft = /* @__PURE__ */ Mount.makeStream("Form.RestoreDraft", { args: { key: Schema.String } }, (_node: HTMLElement, { key }) =>
	Stream.callback<{ readonly json: string }>((queue) =>
		Effect.sync(() => {
			let json: string | null = null
			try {
				json = localStorage.getItem(storageKey(key))
			} catch {
				return
			}
			if (json !== null) Queue.offerUnsafe(queue, { json })
		})))

/** Decodes a draft's JSON with the schema it was saved with: None when it's from an older form. */
export const readDraft = <A, I>(schema: Schema.Codec<A, I>, json: string): Option.Option<A> =>
	Schema.decodeUnknownOption(Schema.fromJsonString(schema as unknown as Schema.Codec<A, unknown>))(json)
