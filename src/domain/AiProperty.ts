import { Schema } from "effect"
import { AiFill, AiPreset } from "./AiFill.ts"
import { formatList } from "./Format.ts"
import type { ItemAction } from "./RecordQuery.ts"
import type { Item, Property, Value } from "./Record.ts"

// An AI property: a database column the app's model writes for each record from the record's other
// values (its title, status, owner…). It keeps itself fresh: when an input changes, the cell is
// written again, or, while paused, marked outdated until someone runs it. The app runs the model;
// this module says what to ask, which edits make a cell stale, and what its column menu offers.

export { AiFill, AiPreset }

export interface AiPresetInfo {
	readonly label: string
	readonly description: string
	/** the words it needs: a language, a prompt */
	readonly asks?: { readonly label: string; readonly placeholder: string } | undefined
}

export const aiPresets: Readonly<Record<AiPreset, AiPresetInfo>> = {
	summary: { label: "AI summary", description: "A line on each record, from its other properties." },
	keywords: { label: "AI keywords", description: "The few words that say what each record is about." },
	translate: { label: "AI translation", description: "The title in another language.", asks: { label: "Language", placeholder: "Spanish" } },
	custom: { label: "AI with your prompt", description: "Whatever you ask for, written for each record.", asks: { label: "Prompt", placeholder: "One line on the biggest risk" } },
}

export const aiPresetIds: ReadonlyArray<AiPreset> = AiPreset.literals

export const isAiPreset = (value: string): value is AiPreset => (aiPresetIds as ReadonlyArray<string>).includes(value)

/** An AI property reads `property.ai`; everything else is typed by people or computed. */
export const isAiProperty = (property: Pick<Property, "ai">): property is Property & { readonly ai: AiFill } => property.ai !== undefined

/** Plain words for what it does: "AI summary", "AI translation · Spanish". */
export const aiFillLabel = (fill: AiFill): string => {
	const preset = aiPresets[fill.preset]
	const prompt = fill.prompt?.trim() ?? ""
	return preset.asks === undefined || prompt === "" ? preset.label : `${preset.label} · ${prompt}`
}

/** What the model is asked for one record, before its inputs. */
export const aiInstruction = (fill: AiFill): string => {
	const prompt = fill.prompt?.trim() ?? ""
	switch (fill.preset) {
		case "summary": return "Summarize this record in one short sentence."
		case "keywords": return "List three to five keywords for this record, comma separated."
		case "translate": return `Translate the title into ${prompt === "" ? "English" : prompt}.`
		case "custom": return prompt === "" ? "Write one short line about this record." : prompt
	}
}

const shown = (value: Value | undefined, property: Property): string => {
	if (value === null || value === undefined || value === "") return ""
	const label = (v: string) => property.options?.find((o) => o.value === v)?.label ?? v
	if (Array.isArray(value)) return value.map(label).join(", ")
	if (typeof value === "boolean") return value ? "Yes" : "No"
	return typeof value === "string" ? label(value) : String(value)
}

/** Whether `key` is one of the property's inputs: the title and every property people type, by default. */
export const readsInput = (property: Property, key: string, properties: ReadonlyArray<Property>): boolean => {
	if (property.ai === undefined || key === property.key) return false
	if (property.ai.inputs !== undefined) return property.ai.inputs.includes(key)
	if (key === "title") return true
	const other = properties.find((p) => p.key === key)
	return other !== undefined && other.ai === undefined
}

/** "Reads Title and Owner." when the property reads a pick of columns; null while it reads them all. */
export const aiReadsLabel = (property: Property, properties: ReadonlyArray<Property>): string | null => {
	if (property.ai?.inputs === undefined) return null
	const labels = aiInputChoices(property, properties).filter((c) => property.ai!.inputs!.includes(c.key)).map((c) => c.label)
	return labels.length === 0 ? "Reads nothing." : `Reads ${formatList(labels)}.`
}

/** The record as the model reads it: "Title: Launch blog post\nStatus: Doing\nOwner: Theo". */
export const aiInputs = (item: Item, property: Property, properties: ReadonlyArray<Property>): string =>
	[
		readsInput(property, "title", properties) ? `Title: ${item.title}` : "",
		...properties.filter((p) => readsInput(property, p.key, properties)).map((p) => {
			const text = shown(item.values[p.key], p)
			return text === "" ? "" : `${p.label}: ${text}`
		}),
	].filter((line) => line !== "").join("\n")

/** The AI properties an edit to `key` makes stale, as people change records. */
export const staleAfter = (properties: ReadonlyArray<Property>, key: string): ReadonlyArray<Property> =>
	properties.filter((p) => readsInput(p, key, properties))

// --- the column menu ------------------------------------------------------------------------------

/** What a column-menu action asks for. */
export type AiAction =
	| { readonly _tag: "Fill"; readonly preset: AiPreset }
	| { readonly _tag: "Run" }
	| { readonly _tag: "Pause"; readonly paused: boolean }
	| { readonly _tag: "Off" }

const FILL = "ai.fill."

/**
 * The column menu's AI actions: to fill a typed text column with AI, and on an AI column to run it
 * on every record, pause or resume it, change it, or stop. Each names the columns it shows on.
 */
export const aiColumnActions = (properties: ReadonlyArray<Property>): ReadonlyArray<ItemAction> => {
	const typed = properties.filter((p) => p.kind === "text" && p.ai === undefined && p.readOnly === undefined).map((p) => p.key)
	const ai = properties.filter(isAiProperty)
	const running = ai.filter((p) => p.ai.paused !== true).map((p) => p.key)
	const paused = ai.filter((p) => p.ai.paused === true).map((p) => p.key)
	const keys = ai.map((p) => p.key)
	return [
		...aiPresetIds.map((preset) => ({ id: `${FILL}${preset}`, label: `${aiPresets[preset].label}${aiPresets[preset].asks === undefined ? "" : "…"}`, columns: [...typed, ...keys] })),
		{ id: "ai.run", label: "Run AI on every row", columns: keys },
		{ id: "ai.pause", label: "Pause AI", columns: running },
		{ id: "ai.resume", label: "Resume AI", columns: paused },
		{ id: "ai.off", label: "Stop using AI", columns: keys },
	].filter((a) => a.columns.length > 0)
}

/** The column-menu action `id` as `aiColumnActions` made it, or undefined for one that isn't AI's. */
export const aiActionOf = (id: string): AiAction | undefined => {
	if (id.startsWith(FILL)) {
		const preset = id.slice(FILL.length)
		return isAiPreset(preset) ? { _tag: "Fill", preset } : undefined
	}
	switch (id) {
		case "ai.run": return { _tag: "Run" }
		case "ai.pause": return { _tag: "Pause", paused: true }
		case "ai.resume": return { _tag: "Pause", paused: false }
		case "ai.off": return { _tag: "Off" }
		default: return undefined
	}
}

// --- setting one up -------------------------------------------------------------------------------

/** An AI property being set up: a new one (`key` null) or an existing column. */
export const AiDraft = /* @__PURE__ */ Schema.Struct({
	key: Schema.NullOr(Schema.String),
	name: Schema.String,
	preset: AiPreset,
	prompt: Schema.String,
	/** the keys it reads; null reads the title and every property people type */
	inputs: Schema.NullOr(Schema.Array(Schema.String)),
})
export type AiDraft = typeof AiDraft.Type

/** A name for a new AI property of `preset` that no column has: "Summary", or "Summary 2" when that's taken. */
export const freeAiName = (preset: AiPreset, properties: ReadonlyArray<Pick<Property, "label">> = []): string => {
	const base = aiPresets[preset].label.replace(/^AI /u, "").replace(/^./u, (c) => c.toUpperCase())
	const taken = new Set(properties.map((p) => p.label.trim().toLowerCase()))
	if (!taken.has(base.toLowerCase())) return base
	let n = 2
	while (taken.has(`${base} ${n}`.toLowerCase())) n += 1
	return `${base} ${n}`
}

/** A draft for `property` filled by `preset`, keeping its prompt when the preset stays; a new one is named apart from `properties`. */
export const aiDraftFor = (property: Property | null, preset: AiPreset, properties: ReadonlyArray<Pick<Property, "label">> = []): AiDraft => ({
	key: property?.key ?? null,
	name: property?.label ?? freeAiName(preset, properties),
	preset,
	prompt: property?.ai?.preset === preset ? (property.ai.prompt ?? "") : "",
	inputs: property?.ai?.inputs ?? null,
})

/** The draft after an edit; a new property's name follows its preset until someone types one. */
export const editedAiDraft = (draft: AiDraft, change: { readonly name?: string | undefined; readonly preset?: AiPreset | undefined; readonly prompt?: string | undefined }, properties: ReadonlyArray<Pick<Property, "label">> = []): AiDraft => {
	const preset = change.preset ?? draft.preset
	const follows = change.name === undefined && draft.key === null && draft.name === freeAiName(draft.preset, properties)
	return { key: draft.key, name: follows ? freeAiName(preset, properties) : (change.name ?? draft.name), preset, prompt: change.prompt ?? draft.prompt, inputs: draft.inputs }
}

/** What an AI property can read: the title, then every other column that isn't written by AI. */
export const aiInputChoices = (draft: Pick<AiDraft, "key">, properties: ReadonlyArray<Property>): ReadonlyArray<{ readonly key: string; readonly label: string }> => [
	{ key: "title", label: "Title" },
	...properties.filter((p) => p.key !== draft.key && p.key !== "title" && p.ai === undefined).map((p) => ({ key: p.key, label: p.label })),
]

/** The keys the draft reads now: its own pick, or every choice while it reads the default. */
export const draftReads = (draft: AiDraft, properties: ReadonlyArray<Property>): ReadonlyArray<string> => {
	const keys = aiInputChoices(draft, properties).map((c) => c.key)
	return draft.inputs === null ? keys : keys.filter((k) => draft.inputs!.includes(k))
}

/** The draft reading `keys`; back to the default (null) when it reads every choice. */
export const withAiInputs = (draft: AiDraft, keys: ReadonlyArray<string>, properties: ReadonlyArray<Property>): AiDraft => {
	const all = aiInputChoices(draft, properties).map((c) => c.key)
	return { ...draft, inputs: all.every((k) => keys.includes(k)) ? null : all.filter((k) => keys.includes(k)) }
}

/** A key for a new AI property that none of `properties` has: ai-1, ai-2, … */
export const newAiKey = (properties: ReadonlyArray<Pick<Property, "key">>): string => {
	const taken = new Set(properties.map((p) => p.key))
	let n = 1
	while (taken.has(`ai-${n}`)) n += 1
	return `ai-${n}`
}

/** Why the draft can't be saved yet, or null: it needs a name, and the words its preset asks for. */
export const aiDraftMissing = (draft: AiDraft): string | null =>
	draft.name.trim() === "" ? "Name it"
		: aiPresets[draft.preset].asks !== undefined && draft.prompt.trim() === "" ? `Add the ${aiPresets[draft.preset].asks!.label.toLowerCase()}`
		: draft.inputs !== null && draft.inputs.length === 0 ? "Pick what it reads"
		: null

/** The property the draft makes: `existing` with its fill, or a new text property keyed `key`. */
export const aiPropertyOf = (draft: AiDraft, existing: Property | undefined, key: string): Property => {
	const prompt = draft.prompt.trim()
	const ai: AiFill = { preset: draft.preset, ...(aiPresets[draft.preset].asks === undefined || prompt === "" ? {} : { prompt }), ...(draft.inputs === null ? {} : { inputs: draft.inputs }) }
	return { ...(existing ?? { key, kind: "text" as const }), label: draft.name.trim(), ai }
}

/** The property without its fill: typed by people again, keeping what was written. */
export const withoutAi = (property: Property): Property => {
	const { ai: _ai, ...rest } = property
	return rest
}
