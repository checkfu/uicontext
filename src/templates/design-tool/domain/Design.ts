import { type LibraryRole, LibraryFile, LibraryFolder } from "../../../canvas/FileLibrary.core.ts"
import { RulerGuide } from "../../../canvas/Rulers.ts"
import { Query } from "effect/ui"
import { Schema } from "effect"
import { type CanvasChange, CanvasWire, type Paint, patch, type SceneIndex, Shape } from "../../../canvas/Scene.ts"
import { CommentThread } from "../../../domain/Comment.ts"
import { FileVersion } from "../../../domain/FileVersion.ts"
import { Actor } from "../../../domain/Actor.ts"
import { type RoleOption, ShareEntry } from "../../../domain/Share.ts"
import { formatNumber } from "../../../domain/Format.ts"

// A design file: its pages, each a scene of frames and layers; the design tokens with their light
// and dark values; prototype links between frames; comment threads pinned to the canvas; its
// saved versions; and who it's shared with.

/** A page of the file: its shapes, and the ruler guides kept with it so every editor sees the same lines. */
export const DesignPage = /* @__PURE__ */ Schema.Struct({ id: Schema.String, name: Schema.String, shapes: Schema.Array(Shape), guides: Schema.optional(Schema.Array(RulerGuide)) })
export type DesignPage = typeof DesignPage.Type

/** A theme's id: "light" and "dark" come with every file; a theme you add has its own. */
export const TokenMode = /* @__PURE__ */ Schema.String
export type TokenMode = typeof TokenMode.Type

/** A theme past light and dark: "Brand", "High contrast". */
export const TokenTheme = /* @__PURE__ */ Schema.Struct({ id: Schema.String, name: Schema.String })
export type TokenTheme = typeof TokenTheme.Type

/** A color with its value in light and in dark, and in each theme added after them, by the theme's id. */
export const ColorToken = /* @__PURE__ */ Schema.Struct({ name: Schema.String, light: Schema.String, dark: Schema.String, themes: Schema.optional(Schema.Record(Schema.String, Schema.String)) })
export type ColorToken = typeof ColorToken.Type
export const NumberToken = /* @__PURE__ */ Schema.Struct({ name: Schema.String, value: Schema.Number })
export type NumberToken = typeof NumberToken.Type
export const TextToken = /* @__PURE__ */ Schema.Struct({ name: Schema.String, size: Schema.Number, weight: Schema.Number, lineHeight: Schema.Number })
export type TextToken = typeof TextToken.Type

/** A comment thread pinned to a point on a page. */
export const PinnedThread = /* @__PURE__ */ Schema.Struct({
	...CommentThread.fields,
	page: Schema.String,
	x: Schema.Number,
	y: Schema.Number,
	/** the layer it's about */
	shape: Schema.NullOr(Schema.String),
})
export type PinnedThread = typeof PinnedThread.Type

/** What starts a prototype link: a tap on the layer, or a wait on the frame. */
export const Trigger = /* @__PURE__ */ Schema.Literals(["tap", "delay"])
export type Trigger = typeof Trigger.Type
/** How the next frame comes in. */
export const Animation = /* @__PURE__ */ Schema.Literals(["instant", "dissolve", "slide", "smart"])
export type Animation = typeof Animation.Type

/** A prototype link with its interaction: on tap (or after `delay` ms), go to `to` with an animation. */
export const Interaction = /* @__PURE__ */ Schema.Struct({
	...CanvasWire.fields,
	trigger: Trigger,
	/** milliseconds, for "delay" */
	delay: Schema.Number,
	animation: Animation,
})
export type Interaction = typeof Interaction.Type

export const triggerNames: Record<Trigger, string> = { tap: "On tap", delay: "After delay" }
export const animationNames: Record<Animation, string> = { instant: "Instant", dissolve: "Dissolve", slide: "Slide in", smart: "Smart animate" }
export const interactionLabel = (i: Pick<Interaction, "trigger" | "delay" | "animation">) =>
	`${i.trigger === "delay" ? `After ${formatNumber(i.delay, "en-US")} ms` : "On tap"} → ${animationNames[i.animation]}`

/** The top-level frame a layer sits in, or the layer itself at the top. */
export const topFrameOf = (index: SceneIndex, id: string): Shape | undefined => {
	let s = index.byId.get(id)
	while (s !== undefined && (s.parent ?? null) !== null) s = index.byId.get(s.parent!)
	return s
}

/** A link from `from` to `to`, keeping the trigger and animation of the one it replaces; a new one opens on tap. */
export const interaction = (id: string, from: string, to: string, current?: Interaction): Interaction => {
	const look = { trigger: current?.trigger ?? "tap", delay: current?.delay ?? 800, animation: current?.animation ?? "smart" } as const
	return { id, from, to, ...look, label: interactionLabel(look) }
}

/** The file's links once `from` links to `to`, or to nothing: a layer has one link at most. */
export const linkWires = (wires: ReadonlyArray<Interaction>, id: string, from: string, to: string | null): ReadonlyArray<Interaction> => [
	...wires.filter((w) => w.from !== from),
	...(to === null ? [] : [interaction(id, from, to, wires.find((w) => w.from === from))]),
]

/** Where a frame is in handoff: ready for developers to build, then built. */
export const DevStatus = /* @__PURE__ */ Schema.Literals(["ready", "completed"])
export type DevStatus = typeof DevStatus.Type

export const Collaborator = /* @__PURE__ */ Schema.Struct({ ...Actor.fields, color: Schema.String })
export type Collaborator = typeof Collaborator.Type

/** Who the file is shared with, and whether anyone with its link may open it. */
export const FileSharing = /* @__PURE__ */ Schema.Struct({ entries: Schema.Array(ShareEntry), general: Schema.Literals(["restricted", "link"]) })
export type FileSharing = typeof FileSharing.Type

export const fileRoles: ReadonlyArray<RoleOption> = [
	{ value: "view", label: "Can view", description: "Look, comment and inspect" },
	{ value: "edit", label: "Can edit", description: "Change the design" },
	{ value: "owner", label: "Owner", description: "Edit, share and delete" },
]

/** The file's general access as the share dialog offers it. */
export const fileGeneral = (value: FileSharing["general"]) => ({
	value,
	role: "view",
	options: [
		{ value: "restricted", label: "Only people invited", description: "Only the people above can open it" },
		{ value: "link", label: "Anyone with the link", description: "Anyone with the link can view" },
	],
})

/** The file's address, to copy. */
export const fileLink = (id: string) => `https://design.example.com/file/${id}`

/** What the share dialog asks for: add someone from the team or by email, change a role, remove someone, or set general access. */
export const ShareChange = /* @__PURE__ */ Schema.Union([
	Schema.TaggedStruct("RequestedAdd", { id: Schema.String, role: Schema.String }),
	Schema.TaggedStruct("RequestedRole", { id: Schema.String, role: Schema.String }),
	Schema.TaggedStruct("RequestedRemove", { id: Schema.String }),
	Schema.TaggedStruct("RequestedGeneral", { value: Schema.String }),
	Schema.TaggedStruct("RequestedInvite", { emails: Schema.Array(Schema.String), role: Schema.String }),
])
export type ShareChange = typeof ShareChange.Type

/** The sharing after a change; the owner's row stays as it is. */
export const changeSharing = (sharing: FileSharing, team: ReadonlyArray<Actor>, change: ShareChange): FileSharing => {
	switch (change._tag) {
		case "RequestedAdd": {
			const who = team.find((p) => p.id === change.id)
			if (who === undefined || sharing.entries.some((e) => e.id === who.id)) return sharing
			return { ...sharing, entries: [...sharing.entries, { id: who.id, name: who.name, kind: "person", role: change.role }] }
		}
		case "RequestedInvite": {
			const fresh = change.emails.filter((email) => !sharing.entries.some((e) => e.id === email))
			return { ...sharing, entries: [...sharing.entries, ...fresh.map((email) => ({ id: email, name: email, detail: "Invited", kind: "person" as const, role: change.role }))] }
		}
		case "RequestedRole":
			return { ...sharing, entries: sharing.entries.map((e) => (e.id === change.id && e.lockedReason === undefined ? { ...e, role: change.role } : e)) }
		case "RequestedRemove":
			return { ...sharing, entries: sharing.entries.filter((e) => e.id !== change.id || e.lockedReason !== undefined) }
		case "RequestedGeneral":
			return { ...sharing, general: change.value === "link" ? "link" : "restricted" }
	}
}

/** The team members not yet on the file, to add. */
export const shareCandidates = (sharing: FileSharing, team: ReadonlyArray<Actor>) =>
	team.filter((p) => !sharing.entries.some((e) => e.id === p.id)).map((p) => ({ id: p.id, name: p.name, kind: "person" as const }))

export const DesignFile = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	name: Schema.String,
	project: Schema.String,
	pages: Schema.Array(DesignPage),
	colors: Schema.Array(ColorToken),
	numbers: Schema.Array(NumberToken),
	text: Schema.Array(TextToken),
	wires: Schema.Array(Interaction),
	/** each top-level frame's handoff status, by frame id; frames not in it are still in design */
	dev: Schema.Record(Schema.String, DevStatus),
	threads: Schema.Array(PinnedThread),
	versions: Schema.Array(FileVersion),
	/** each saved version's pages, by version id */
	snapshots: Schema.Record(Schema.String, Schema.Array(DesignPage)),
	collaborators: Schema.Array(Collaborator),
	me: Collaborator,
	sharing: FileSharing,
	/** the team: who can be added to the file */
	team: Schema.Array(Actor),
	/** the token themes past light and dark */
	themes: Schema.optional(Schema.Array(TokenTheme)),
})
export type DesignFile = typeof DesignFile.Type

export class FileNotFound extends Schema.TaggedError<FileNotFound>()("FileNotFound", { id: Schema.String }) {}

export const FilesTag = Query.Tag("design-tool/Files")

/** The team's files as the home lists them, and its folders. */
export const DesignLibrary = /* @__PURE__ */ Schema.Struct({ files: Schema.Array(LibraryFile), folders: Schema.Array(LibraryFolder) })
export type DesignLibrary = typeof DesignLibrary.Type

export { LibraryChange } from "../../../canvas/FileLibrary.core.ts"

/** Whether the person has a seat on the file; a team file without one joins on open. */
export const joinedOf = (sharing: FileSharing) => sharing.entries.some((e) => e.you === true)

/** What the person may do with a file, from the share entry that is theirs. */
export const roleOf = (sharing: FileSharing): LibraryRole => {
	const role = sharing.entries.find((e) => e.you === true)?.role
	return role === "owner" ? "owner" : role === "edit" ? "editor" : "viewer"
}

export { copyName } from "../../../canvas/FileLibrary.core.ts"

/** A color's value in a theme; a theme it has no value for shows its light one. */
export const colorIn = (token: ColorToken, theme: TokenMode): string =>
	theme === "light" ? token.light : theme === "dark" ? token.dark : (token.themes?.[theme] ?? token.light)

/** A color token's value in a theme. */
export const tokenValue = (colors: ReadonlyArray<ColorToken>, name: string, mode: TokenMode) => {
	const token = colors.find((t) => t.name === name)
	return token === undefined ? undefined : colorIn(token, mode)
}

/** The file's design tokens: colors with a value per theme, numbers, and text styles; `themes` are those past light and dark. */
export const FileTokens = /* @__PURE__ */ Schema.Struct({ colors: Schema.Array(ColorToken), numbers: Schema.Array(NumberToken), text: Schema.Array(TextToken), themes: Schema.optional(Schema.Array(TokenTheme)) })
export type FileTokens = typeof FileTokens.Type

/** Every theme of the file, light and dark first. */
export const themesOf = (tokens: Pick<FileTokens, "themes">): ReadonlyArray<TokenTheme> =>
	[{ id: "light", name: "Light" }, { id: "dark", name: "Dark" }, ...(tokens.themes ?? [])]

/** The theme on show, or light when it's gone. */
export const shownTheme = (tokens: Pick<FileTokens, "themes">, theme: TokenMode): TokenMode =>
	themesOf(tokens).some((t) => t.id === theme) ? theme : "light"

const slug = (name: string) => name.trim().toLowerCase().replaceAll(/[^a-z0-9]+/gu, "-").replaceAll(/^-|-$/gu, "") || "theme"

/**
 * Another file's tokens copied into this one, as a design system kept in one file shares them:
 * themes match by name (a theme this file lacks is added), and a token whose name this file has is
 * left alone. Returns what was added.
 */
export const copyTokens = (into: FileTokens, from: FileTokens): { readonly tokens: FileTokens; readonly added: number } => {
	const mine = themesOf(into)
	const theirs = themesOf(from)
	const themes = [...(into.themes ?? [])]
	// each of their theme ids as this file's id for the same name
	const idOf = new Map<string, string>()
	for (const t of theirs) {
		const match = mine.find((m) => m.name.toLowerCase() === t.name.toLowerCase()) ?? themes.find((m) => m.name.toLowerCase() === t.name.toLowerCase())
		if (match !== undefined) idOf.set(t.id, match.id)
		else {
			const id = freeName([...mine, ...themes].map((m) => ({ name: m.id })), slug(t.name))
			themes.push({ id, name: t.name })
			idOf.set(t.id, id)
		}
	}
	// a copied color's value in each of this file's themes: theirs for the same name, else its light one
	const valueIn = (c: ColorToken, id: string) => { const t = theirs.find((x) => idOf.get(x.id) === id); return t === undefined ? c.light : colorIn(c, t.id) }
	const colors = from.colors.filter((c) => !into.colors.some((x) => x.name === c.name)).map((c): ColorToken => ({
		name: c.name, light: valueIn(c, "light"), dark: valueIn(c, "dark"),
		...(themes.length === 0 ? {} : { themes: Object.fromEntries(themes.map((t) => [t.id, valueIn(c, t.id)])) }),
	}))
	const numbers = from.numbers.filter((n) => !into.numbers.some((x) => x.name === n.name))
	const text = from.text.filter((n) => !into.text.some((x) => x.name === n.name))
	return {
		tokens: { colors: [...into.colors, ...colors], numbers: [...into.numbers, ...numbers], text: [...into.text, ...text], ...(themes.length === 0 ? {} : { themes }) },
		added: colors.length + numbers.length + text.length,
	}
}

export const TokenKind = /* @__PURE__ */ Schema.Literals(["color", "number", "text"])
export type TokenKind = typeof TokenKind.Type

/** A layer field a number or text token can drive; `text` takes a text style's size, weight and line height. */
export const BindField = /* @__PURE__ */ Schema.Literals(["radius", "strokeWidth", "gap", "padding", "text"])
export type BindField = typeof BindField.Type

/**
 * The scene as a mode draws it: every paint that names a color token takes the token's value, and
 * every bound field its number or text style. A token that's gone leaves the layer's own value.
 */
export const resolveTokens = (shapes: ReadonlyArray<Shape>, colors: ReadonlyArray<ColorToken>, mode: TokenMode, tokens?: Pick<FileTokens, "numbers" | "text">): ReadonlyArray<Shape> =>
	shapes.map((s) => {
		const fix = (paints: Shape["fills"]) => paints?.map((p) => (p.token === undefined ? p : { ...p, color: tokenValue(colors, p.token, mode) ?? p.color }))
		const painted = (s.fills ?? []).some((p) => p.token !== undefined) || (s.strokes ?? []).some((p) => p.token !== undefined)
		if (!painted && s.bindings === undefined) return s
		const out: Shape = painted ? { ...s, ...(s.fills && { fills: fix(s.fills)! }), ...(s.strokes && { strokes: fix(s.strokes)! }) } : s
		return tokens === undefined || s.bindings === undefined ? out : bound(out, s.bindings, tokens)
	})

const bound = (s: Shape, bindings: Readonly<Record<string, string>>, tokens: Pick<FileTokens, "numbers" | "text">): Shape => {
	const num = (field: BindField) => tokens.numbers.find((t) => t.name === bindings[field])?.value
	const radius = num("radius")
	const strokeWidth = num("strokeWidth")
	const gap = num("gap")
	const padding = num("padding")
	const text = tokens.text.find((t) => t.name === bindings["text"])
	return {
		...s,
		...(radius !== undefined && { radius }),
		...(strokeWidth !== undefined && { strokeWidth }),
		...(s.layout !== undefined && (gap !== undefined || padding !== undefined) && { layout: { ...s.layout, ...(gap !== undefined && { gap }), ...(padding !== undefined && { padding: [padding, padding, padding, padding] as const }) } }),
		...(text !== undefined && s.font !== undefined && { font: { ...s.font, size: text.size, weight: text.weight, lineHeight: text.lineHeight } }),
	}
}

/** Binds a field of each layer to a token (null unbinds it), and gives the layer the token's value now. */
export const bindChanges = (shapes: ReadonlyArray<Shape>, ids: ReadonlyArray<string>, field: BindField, token: string | null, tokens: Pick<FileTokens, "numbers" | "text">): CanvasChange =>
	patch(shapes.filter((s) => ids.includes(s.id)).map((s) => {
		const { [field]: _, ...rest } = s.bindings ?? {}
		const now = token === null ? s : bound(s, { [field]: token }, tokens)
		return { id: s.id, patch: {
			bindings: token === null ? rest : { ...rest, [field]: token },
			...(now.radius !== undefined && { radius: now.radius }),
			...(now.strokeWidth !== undefined && { strokeWidth: now.strokeWidth }),
			...(now.layout !== undefined && { layout: now.layout }),
			...(now.font !== undefined && { font: now.font }),
		} }
	}))

/** What each bindable field is called. */
export const bindNames: Record<BindField, string> = { radius: "Corner radius", strokeWidth: "Stroke weight", gap: "Gap", padding: "Padding", text: "Text style" }

// what a number token's name says it measures: "radius/md" rounds corners, "space/4" spaces
const kindOf: Record<Exclude<BindField, "text">, RegExp> = {
	radius: /^(radius|radii|corner|rounded)\b/i,
	strokeWidth: /^(stroke|border)\b/i,
	gap: /^(space|spacing|gap|gutter)\b/i,
	padding: /^(space|spacing|padding|inset)\b/i,
}

/**
 * The number tokens a field can take: those whose name says they measure it ("radius/md" for a
 * corner, "space/4" for a gap or padding), and those whose name says nothing a field reads.
 */
export const numberTokensFor = (field: Exclude<BindField, "text">, numbers: ReadonlyArray<NumberToken>): ReadonlyArray<NumberToken> =>
	numbers.filter((t) => kindOf[field].test(t.name) || !Object.values(kindOf).some((kind) => kind.test(t.name)))

/**
 * The fields of the selection a token can drive: corner radius, stroke weight when every layer has a
 * stroke, an auto layout's gap and padding, a text layer's style. None without tokens of its kind.
 */
export const bindableFields = (shapes: ReadonlyArray<Shape>, tokens: Pick<FileTokens, "numbers" | "text">): ReadonlyArray<BindField> => {
	if (shapes.length === 0) return []
	const some = (field: Exclude<BindField, "text">) => numberTokensFor(field, tokens.numbers).length > 0
	const layout = shapes.every((s) => (s.kind === "frame" || s.kind === "component" || s.kind === "instance") && s.layout !== undefined)
	return [
		...(some("radius") ? ["radius" as const] : []),
		...(some("strokeWidth") && shapes.every((s) => (s.strokes ?? []).length > 0) ? ["strokeWidth" as const] : []),
		...(layout && some("gap") ? ["gap" as const] : []),
		...(layout && some("padding") ? ["padding" as const] : []),
		...(tokens.text.length > 0 && shapes.every((s) => s.kind === "text") ? ["text" as const] : []),
	]
}

/** The token every layer binds a field to; null when none or they differ ("mixed" when some do). */
export const boundTo = (shapes: ReadonlyArray<Shape>, field: BindField): { readonly token: string | null; readonly mixed: boolean } => {
	const names = shapes.map((s) => s.bindings?.[field] ?? null)
	const token = names.every((n) => n === names[0]) ? (names[0] ?? null) : null
	return { token, mixed: token === null && names.some((n) => n !== null) }
}

/**
 * Lets go of every binding whose field no longer holds its token's value: a field typed over keeps
 * the typed value and stops following the token.
 */
export const settleBindings = (shapes: ReadonlyArray<Shape>, tokens: Pick<FileTokens, "numbers" | "text">): CanvasChange | null => {
	const patches = shapes.flatMap((s) => {
		if (s.bindings === undefined) return []
		const kept = Object.entries(s.bindings).filter(([field, name]) => {
			const want = bound(s, { [field]: name }, tokens)
			const now = { radius: s.radius, strokeWidth: s.strokeWidth, gap: s.layout?.gap, padding: s.layout?.padding.join(), text: s.font === undefined ? undefined : `${s.font.size}/${s.font.weight}/${s.font.lineHeight}` }
			const then = { radius: want.radius, strokeWidth: want.strokeWidth, gap: want.layout?.gap, padding: want.layout?.padding.join(), text: want.font === undefined ? undefined : `${want.font.size}/${want.font.weight}/${want.font.lineHeight}` }
			return !(field in now) || now[field as BindField] === then[field as BindField]
		})
		return kept.length === Object.keys(s.bindings).length ? [] : [{ id: s.id, patch: { bindings: Object.fromEntries(kept) } }]
	})
	return patches.length === 0 ? null : patch(patches)
}

/** Fills each layer with a color token: its top fill takes the token, or it gets one. */
export const fillTokenChanges = (shapes: ReadonlyArray<Shape>, ids: ReadonlyArray<string>, token: ColorToken): CanvasChange =>
	patch(shapes.filter((s) => ids.includes(s.id)).map((s) => {
		const fills = s.fills ?? []
		const top = fills.length - 1
		return { id: s.id, patch: { fills: top < 0 ? [{ id: `${s.id}-f0`, color: token.light, token: token.name }] : fills.map((p, i) => { if (i !== top) return p; const { gradient: _, ...flat } = p; return { ...flat, color: token.light, token: token.name } }) } }
	}))

export const TokenChange = /* @__PURE__ */ Schema.Union([
	Schema.TaggedStruct("AddedToken", { kind: TokenKind }),
	Schema.TaggedStruct("RenamedToken", { kind: TokenKind, from: Schema.String, to: Schema.String }),
	Schema.TaggedStruct("RemovedToken", { kind: TokenKind, name: Schema.String }),
	Schema.TaggedStruct("EditedColor", { name: Schema.String, mode: TokenMode, value: Schema.String }),
	Schema.TaggedStruct("EditedNumber", { name: Schema.String, value: Schema.Number }),
	Schema.TaggedStruct("EditedText", { name: Schema.String, field: Schema.Literals(["size", "weight", "lineHeight"]), value: Schema.Number }),
	/** a theme that starts with every color's value in `from` */
	Schema.TaggedStruct("AddedTheme", { name: Schema.String, from: TokenMode }),
	Schema.TaggedStruct("RenamedTheme", { id: Schema.String, name: Schema.String }),
	Schema.TaggedStruct("RemovedTheme", { id: Schema.String }),
])
export type TokenChange = typeof TokenChange.Type

const listOf = { color: "colors", number: "numbers", text: "text" } as const
const prefixOf = { color: "color/new", number: "number/new", text: "text/new" } as const

/** A name not taken in the list: "color/new", then "color/new-2". */
const freeName = (taken: ReadonlyArray<{ readonly name: string }>, base: string) => {
	let name = base
	for (let n = 2; taken.some((t) => t.name === name); n++) name = `${base}-${n}`
	return name
}

/**
 * The tokens after a change, and the pages with their layers following it: a rename carries every
 * paint and binding to the new name; a removed token leaves layers its last value, unbound.
 * A rename onto a taken or empty name, or an edit to a token that's gone, changes nothing.
 */
export const changeTokens = (tokens: FileTokens, pages: ReadonlyArray<DesignPage>, change: TokenChange): { readonly tokens: FileTokens; readonly pages: ReadonlyArray<DesignPage> } => {
	const same = { tokens, pages }
	switch (change._tag) {
		case "AddedToken": {
			const name = freeName(tokens[listOf[change.kind]], prefixOf[change.kind])
			const add = change.kind === "color" ? { colors: [...tokens.colors, { name, light: "#808080", dark: "#808080" }] }
				: change.kind === "number" ? { numbers: [...tokens.numbers, { name, value: 8 }] }
				: { text: [...tokens.text, { name, size: 16, weight: 400, lineHeight: 1.4 }] }
			return { tokens: { ...tokens, ...add }, pages }
		}
		case "RenamedToken": {
			const to = change.to.trim()
			const list: ReadonlyArray<{ readonly name: string }> = tokens[listOf[change.kind]]
			if (to === "" || to === change.from || list.some((t) => t.name === to) || !list.some((t) => t.name === change.from)) return same
			const rename = <T extends { readonly name: string }>(xs: ReadonlyArray<T>) => xs.map((t) => (t.name === change.from ? { ...t, name: to } : t))
			return { tokens: { ...tokens, [listOf[change.kind]]: rename(list) }, pages: retoken(pages, tokens, change.kind, change.from, to) }
		}
		case "RemovedToken": {
			const list: ReadonlyArray<{ readonly name: string }> = tokens[listOf[change.kind]]
			if (!list.some((t) => t.name === change.name)) return same
			return { tokens: { ...tokens, [listOf[change.kind]]: list.filter((t) => t.name !== change.name) }, pages: retoken(pages, tokens, change.kind, change.name, null) }
		}
		case "EditedColor":
			return { tokens: { ...tokens, colors: tokens.colors.map((t) => (t.name !== change.name ? t : change.mode === "light" || change.mode === "dark" ? { ...t, [change.mode]: change.value } : { ...t, themes: { ...t.themes, [change.mode]: change.value } })) }, pages }
		case "AddedTheme": {
			const name = change.name.trim()
			const all = themesOf(tokens)
			if (name === "" || all.some((t) => t.name.toLowerCase() === name.toLowerCase())) return same
			const id = freeName(all.map((t) => ({ name: t.id })), slug(name))
			return {
				tokens: { ...tokens, themes: [...(tokens.themes ?? []), { id, name }], colors: tokens.colors.map((t) => ({ ...t, themes: { ...t.themes, [id]: colorIn(t, change.from) } })) },
				pages,
			}
		}
		case "RenamedTheme": {
			const name = change.name.trim()
			if (name === "" || themesOf(tokens).some((t) => t.id !== change.id && t.name.toLowerCase() === name.toLowerCase()) || !(tokens.themes ?? []).some((t) => t.id === change.id)) return same
			return { tokens: { ...tokens, themes: (tokens.themes ?? []).map((t) => (t.id === change.id ? { ...t, name } : t)) }, pages }
		}
		case "RemovedTheme": {
			if (!(tokens.themes ?? []).some((t) => t.id === change.id)) return same
			const drop = (t: ColorToken): ColorToken => {
				const { [change.id]: _, ...rest } = t.themes ?? {}
				const { themes: __, ...base } = t
				return Object.keys(rest).length === 0 ? base : { ...base, themes: rest }
			}
			return { tokens: { ...tokens, themes: (tokens.themes ?? []).filter((t) => t.id !== change.id), colors: tokens.colors.map(drop) }, pages }
		}
		case "EditedNumber":
			return { tokens: { ...tokens, numbers: tokens.numbers.map((t) => (t.name === change.name ? { ...t, value: Math.max(0, change.value) } : t)) }, pages }
		case "EditedText":
			return { tokens: { ...tokens, text: tokens.text.map((t) => (t.name === change.name ? { ...t, [change.field]: Math.max(change.field === "size" ? 1 : 0, change.value) } : t)) }, pages }
	}
}

/** Every layer that uses a token, pointed at its new name, or (to null) given its value and let go. */
const retoken = (pages: ReadonlyArray<DesignPage>, tokens: FileTokens, kind: TokenKind, from: string, to: string | null): ReadonlyArray<DesignPage> =>
	pages.map((page) => ({
		...page,
		shapes: page.shapes.map((s) => {
			if (kind === "color") {
				const fix = (paints: Shape["fills"]) => paints?.map((p) => {
					if (p.token !== from) return p
					const { token: _, ...free } = p
					return to === null ? { ...free, color: tokens.colors.find((t) => t.name === from)?.light ?? p.color } : { ...p, token: to }
				})
				const uses = [...(s.fills ?? []), ...(s.strokes ?? [])].some((p) => p.token === from)
				return uses ? { ...s, ...(s.fills && { fills: fix(s.fills)! }), ...(s.strokes && { strokes: fix(s.strokes)! }) } : s
			}
			const fields = Object.entries(s.bindings ?? {}).filter(([field, name]) => name === from && (kind === "text") === (field === "text"))
			if (fields.length === 0) return s
			if (to !== null) return { ...s, bindings: { ...s.bindings, ...Object.fromEntries(fields.map(([field]) => [field, to])) } }
			const kept = Object.fromEntries(Object.entries(s.bindings ?? {}).filter(([field]) => !fields.some(([f]) => f === field)))
			return { ...bound(s, Object.fromEntries(fields), tokens), bindings: kept }
		}),
	}))

/** The tokens as a design tokens JSON document: each by name, with its type and value; a color's value in dark and each other theme under `modes`, by the theme's name. */
export const tokensJson = (tokens: FileTokens): string => JSON.stringify(Object.fromEntries([
	...tokens.colors.map((t) => {
		const modes = Object.fromEntries(themesOf(tokens).slice(1).flatMap((theme) => (colorIn(t, theme.id) === t.light ? [] : [[theme.id === "dark" ? "dark" : theme.name, colorIn(t, theme.id)]])))
		return [t.name, { $type: "color", $value: t.light, ...(Object.keys(modes).length > 0 && { modes }) }] as const
	}),
	...tokens.numbers.map((t) => [t.name, { $type: "number", $value: t.value }] as const),
	...tokens.text.map((t) => [t.name, { $type: "typography", $value: { fontSize: t.size, fontWeight: t.weight, lineHeight: t.lineHeight } }] as const),
]), null, 2)

const hex = (v: unknown): v is string => typeof v === "string" && /^#[0-9a-f]{3,8}$/iu.test(v)

/**
 * Tokens read from a design tokens JSON document, flat or nested in groups ("color": { "bg": … }
 * reads as "color/bg"). Null when it isn't JSON or holds no token.
 */
export const parseTokens = (text: string): FileTokens | null => {
	let doc: unknown
	try { doc = JSON.parse(text) } catch { return null }
	const out: { colors: Array<ColorToken>; numbers: Array<NumberToken>; text: Array<TextToken>; themes: Array<TokenTheme> } = { colors: [], numbers: [], text: [], themes: [] }
	const walk = (node: unknown, path: ReadonlyArray<string>, type: unknown) => {
		if (typeof node !== "object" || node === null || Array.isArray(node)) return
		const o = node as Record<string, unknown>
		const kind = o["$type"] ?? type
		if ("$value" in o) {
			const name = path.join("/")
			const v = o["$value"]
			if (name === "") return
			if (kind === "color" && hex(v)) {
				const modes = (o["modes"] as Record<string, unknown> | undefined) ?? {}
				const dark = modes["dark"]
				// a mode past dark is a theme of its own, by its name
				const extra = Object.entries(modes).filter((e): e is [string, string] => e[0] !== "dark" && hex(e[1])).map(([mode, value]) => {
					const id = out.themes.find((t) => t.name === mode)?.id ?? `${slug(mode)}`
					if (!out.themes.some((t) => t.id === id)) out.themes.push({ id, name: mode })
					return [id, value] as const
				})
				out.colors.push({ name, light: v, dark: hex(dark) ? dark : v, ...(extra.length === 0 ? {} : { themes: Object.fromEntries(extra) }) })
			} else if ((kind === "number" || kind === "dimension") && (typeof v === "number" || (typeof v === "string" && Number.isFinite(parseFloat(v))))) {
				out.numbers.push({ name, value: typeof v === "number" ? v : parseFloat(v) })
			} else if (kind === "typography" && typeof v === "object" && v !== null) {
				const t = v as Record<string, unknown>
				const n = (x: unknown, d: number) => (typeof x === "number" ? x : typeof x === "string" && Number.isFinite(parseFloat(x)) ? parseFloat(x) : d)
				out.text.push({ name, size: n(t["fontSize"], 16), weight: n(t["fontWeight"], 400), lineHeight: n(t["lineHeight"], 1.4) })
			}
			return
		}
		for (const [k, child] of Object.entries(o)) if (!k.startsWith("$")) walk(child, [...path, k], kind)
	}
	walk(doc, [], undefined)
	const { themes, ...tokens } = out
	return out.colors.length + out.numbers.length + out.text.length === 0 ? null : themes.length === 0 ? tokens : { ...tokens, themes }
}

/** The file's tokens with imported ones: a name already there takes the imported value, a new one is added. */
export const mergeTokens = (into: FileTokens, from: FileTokens): FileTokens => {
	const merge = <T extends { readonly name: string }>(a: ReadonlyArray<T>, b: ReadonlyArray<T>) => [...a.map((t) => b.find((x) => x.name === t.name) ?? t), ...b.filter((x) => !a.some((t) => t.name === x.name))]
	const themes = [...(into.themes ?? []), ...(from.themes ?? []).filter((t) => !(into.themes ?? []).some((x) => x.id === t.id))]
	return { colors: merge(into.colors, from.colors), numbers: merge(into.numbers, from.numbers), text: merge(into.text, from.text), ...(themes.length === 0 ? {} : { themes }) }
}

/** What a layer is, as the properties panel heads it: "Auto layout", "Component set", "Text". */
export const layerKind = (shape: Shape): string =>
	shape.componentSet === true ? "Component set" : shape.kind === "frame" && shape.layout !== undefined ? "Auto layout" : shape.kind[0]!.toUpperCase() + shape.kind.slice(1)

export interface LayerFact {
	readonly term: string
	readonly value: string
}

export interface LayerSection {
	readonly title: string
	readonly facts: ReadonlyArray<LayerFact>
}

const paintText = (p: Paint) => `${p.token ?? p.color.toUpperCase()}${(p.opacity ?? 1) < 1 ? ` · ${Math.round((p.opacity ?? 1) * 100)}%` : ""}${p.visible === false ? " · hidden" : ""}`

/**
 * A layer's properties to read, by section, as the properties panel shows them: position against its
 * frame, size and auto layout, appearance, fill, stroke, effects and type. Sections with nothing to
 * say are left out.
 */
export const layerFacts = (shape: Shape, parent: Shape | null): ReadonlyArray<LayerSection> => {
	const n = (v: number) => formatNumber(Math.round(v * 10) / 10, "en-US")
	const layout = shape.layout
	const sections: Array<LayerSection> = [
		{ title: "Position", facts: [
			{ term: "X", value: n(shape.x - (parent?.x ?? 0)) },
			{ term: "Y", value: n(shape.y - (parent?.y ?? 0)) },
			...((shape.rotation ?? 0) !== 0 ? [{ term: "Rotation", value: `${n(shape.rotation ?? 0)}°` }] : []),
		] },
		{ title: layout === undefined ? "Layout" : "Auto layout", facts: [
			{ term: "Width", value: n(shape.w) },
			{ term: "Height", value: n(shape.h) },
			...(layout === undefined ? [] : [
				{ term: "Direction", value: layout.direction === "row" ? "Horizontal" : "Vertical" },
				{ term: "Gap", value: n(layout.gap) },
				{ term: "Padding", value: layout.padding.map(n).join(" ") },
			]),
		] },
		{ title: "Appearance", facts: [
			{ term: "Opacity", value: `${Math.round((shape.opacity ?? 1) * 100)}%` },
			...((shape.radius ?? 0) > 0 ? [{ term: "Corner radius", value: n(shape.radius ?? 0) }] : []),
		] },
		{ title: shape.kind === "text" ? "Text color" : "Fill", facts: (shape.fills ?? []).map((p, i) => ({ term: `${i + 1}`, value: paintText(p) })) },
		{ title: "Stroke", facts: [
			...(shape.strokes ?? []).map((p, i) => ({ term: `${i + 1}`, value: paintText(p) })),
			...((shape.strokes ?? []).length > 0 ? [{ term: "Weight", value: n(shape.strokeWidth ?? 1) }] : []),
		] },
		{ title: "Effects", facts: (shape.effects ?? []).map((e) => ({ term: e.kind === "drop-shadow" ? "Drop shadow" : e.kind === "inner-shadow" ? "Inner shadow" : "Blur", value: e.kind === "blur" ? n(e.blur) : `${n(e.x)}, ${n(e.y)} · blur ${n(e.blur)} · ${e.color.toUpperCase()}` })) },
		{ title: "Text", facts: shape.font === undefined ? [] : [
			...(shape.text === undefined ? [] : [{ term: "Content", value: shape.text }]),
			{ term: "Font", value: `${shape.font.family} ${shape.font.weight}` },
			{ term: "Size", value: n(shape.font.size) },
			{ term: "Line height", value: n(shape.font.lineHeight) },
		] },
	]
	return sections.filter((s) => s.facts.length > 0)
}

/** What a change to the files answers: how many layers a copy couldn't bring along whole. */
export const LibraryOutcome = /* @__PURE__ */ Schema.Struct({ skipped: Schema.Number })
export type LibraryOutcome = typeof LibraryOutcome.Type

/**
 * A file's pages as its copy holds them, and how many layers lost a link on the way: an instance
 * whose main component lives in another file comes in as a plain frame, and a color or a field tied
 * to a token the file doesn't have keeps its value without the token.
 */
export const copyPages = (file: Pick<DesignFile, "pages" | "colors" | "numbers" | "text">): { readonly pages: ReadonlyArray<DesignPage>; readonly skipped: number } => {
	const mains = new Set(file.pages.flatMap((p) => p.shapes.filter((s) => s.kind === "component").map((s) => s.id)))
	const colors = new Set(file.colors.map((t) => t.name))
	const fields = new Set([...file.numbers.map((t) => t.name), ...file.text.map((t) => t.name)])
	let skipped = 0
	const paints = (list: ReadonlyArray<Paint> | undefined) =>
		list?.map((p) => { if (p.token === undefined || colors.has(p.token)) return p; const { token: _, ...rest } = p; return rest })
	const pages = file.pages.map((page) => ({
		...page,
		shapes: page.shapes.map((s) => {
			let out: Shape = s
			if (s.kind === "instance" && s.component !== undefined && !mains.has(s.component)) {
				const { component: _, ...rest } = out
				out = { ...rest, kind: "frame" }
			}
			const fills = paints(out.fills), strokes = paints(out.strokes)
			if (fills !== undefined) out = { ...out, fills }
			if (strokes !== undefined) out = { ...out, strokes }
			if (out.bindings !== undefined) {
				const kept = Object.fromEntries(Object.entries(out.bindings).filter(([, name]) => fields.has(name)))
				if (Object.keys(kept).length !== Object.keys(out.bindings).length) {
					const { bindings: _, ...rest } = out
					out = Object.keys(kept).length === 0 ? rest : { ...rest, bindings: kept }
				}
			}
			const lost = out.kind !== s.kind || out.bindings !== s.bindings || (s.fills ?? []).some((p, i) => p !== out.fills?.[i]) || (s.strokes ?? []).some((p, i) => p !== out.strokes?.[i])
			if (lost) skipped++
			return lost ? out : s
		}),
	}))
	return { pages, skipped }
}

/** What a copy says when some layers lost a link on the way; null when everything came along. */
export const copiedNote = (skipped: number) =>
	skipped === 0 ? null : `Copied. ${formatNumber(skipped, "en-US")} ${skipped === 1 ? "layer" : "layers"} lost a link to another file: instances of its components, or its tokens. They keep their looks.`
