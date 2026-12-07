import { RulerGuide } from "../../../canvas/Rulers.ts"
import { Query } from "effect/ui"
import { Schema } from "effect"
import { CanvasWire, type Paint, Shape } from "../../../canvas/Scene.ts"
import { CommentThread } from "../../../domain/Comment.ts"
import { FileVersion } from "../../../domain/FileVersion.ts"
import { Actor } from "../../../domain/Actor.ts"
import { formatNumber } from "../../../domain/Format.ts"

// A design file: its pages, each a scene of frames and layers; the design tokens with their light
// and dark values; prototype links between frames; comment threads pinned to the canvas; and its
// saved versions.

/** A page of the file: its shapes, and the ruler guides kept with it so every editor sees the same lines. */
export const DesignPage = /* @__PURE__ */ Schema.Struct({ id: Schema.String, name: Schema.String, shapes: Schema.Array(Shape), guides: Schema.optional(Schema.Array(RulerGuide)) })
export type DesignPage = typeof DesignPage.Type

export const TokenMode = /* @__PURE__ */ Schema.Literals(["light", "dark"])
export type TokenMode = typeof TokenMode.Type

export const ColorToken = /* @__PURE__ */ Schema.Struct({ name: Schema.String, light: Schema.String, dark: Schema.String })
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

/** Where a frame is in handoff: ready for developers to build, then built. */
export const DevStatus = /* @__PURE__ */ Schema.Literals(["ready", "completed"])
export type DevStatus = typeof DevStatus.Type

export const Collaborator = /* @__PURE__ */ Schema.Struct({ ...Actor.fields, color: Schema.String })
export type Collaborator = typeof Collaborator.Type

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
})
export type DesignFile = typeof DesignFile.Type

export class FileNotFound extends Schema.TaggedError<FileNotFound>()("FileNotFound", { id: Schema.String }) {}

export const FilesTag = Query.Tag("design-tool/Files")

/** A color token's value in a mode. */
export const tokenValue = (colors: ReadonlyArray<ColorToken>, name: string, mode: TokenMode) => {
	const token = colors.find((t) => t.name === name)
	return token === undefined ? undefined : token[mode]
}

/** The scene as a mode draws it: every paint that names a color token takes the token's value. */
export const resolveTokens = (shapes: ReadonlyArray<Shape>, colors: ReadonlyArray<ColorToken>, mode: TokenMode): ReadonlyArray<Shape> =>
	shapes.map((s) => {
		const fix = (paints: Shape["fills"]) => paints?.map((p) => (p.token === undefined ? p : { ...p, color: tokenValue(colors, p.token, mode) ?? p.color }))
		if (!(s.fills ?? []).some((p) => p.token !== undefined) && !(s.strokes ?? []).some((p) => p.token !== undefined)) return s
		return { ...s, ...(s.fills && { fills: fix(s.fills)! }), ...(s.strokes && { strokes: fix(s.strokes)! }) }
	})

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
