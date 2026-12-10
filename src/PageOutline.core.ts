import { Command, Component, UiSchema } from "effect/ui"
import { Context, Effect, Schema } from "effect"
import { themeSource } from "./theme/key.ts"

// A long page's outline, with no view: its sections in order, the one being read, and a jump to any
// of them. The browser draws it in ./PageOutline.ts as a rail of marks at the page's edge that opens
// into the sections' names, and follows the scroll on its own; a phone draws it in
// ./native/PageOutline.ts as a menu of the sections, and the screen scrolls on `RequestedSection`.

export const OutlineSection = /* @__PURE__ */ Schema.Struct({
	/** the element's id on the page: the section the outline jumps to */
	id: Schema.String,
	label: Schema.String,
	/** 2 for a part inside the section before it; 1 by default */
	level: Schema.optionalKey(Schema.Literals([1, 2])),
})
export type OutlineSection = typeof OutlineSection.Type

export const PageOutlineProps = /* @__PURE__ */ Schema.Struct({
	/** names the outline: "Sections of Checkout redesign" */
	label: Schema.String,
	sections: Schema.Array(OutlineSection),
})
export type PageOutlineProps = typeof PageOutlineProps.Type

export const PageOutlineMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** the page scrolled, and this section is the one being read */
	ScrolledTo: { id: Schema.String },
	PickedSection: { id: Schema.String },
})

export const PageOutlineEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** a section was picked: the browser's outline scrolls to it itself; on a phone, the screen does */
	RequestedSection: { id: Schema.String },
})

/** Where a section starts, from the top of what scrolls. */
export interface SectionTop {
	readonly id: string
	readonly top: number
}

/**
 * The section being read: the last one whose top has passed `line` (a little below the top of the
 * view), or the first while none has. At the very end of the page, the last one that started on
 * screen, since a short last section never reaches the line.
 */
export const sectionAt = (tops: ReadonlyArray<SectionTop>, line: number, end?: { readonly bottom: number }): string | null => {
	if (tops.length === 0) return null
	const passed = tops.filter((s) => s.top <= line)
	if (end !== undefined) {
		const onScreen = tops.filter((s) => s.top < end.bottom)
		const last = onScreen[onScreen.length - 1]
		if (last !== undefined) return last.id
	}
	return (passed[passed.length - 1] ?? tops[0]!).id
}

/** Scrolls the page to a section; the browser's outline brings one, elsewhere it does nothing. */
export const SectionScroll: Context.Reference<(id: string) => Effect.Effect<void>> = /* @__PURE__ */ Context.Reference<(id: string) => Effect.Effect<void>>(
	"uicontext/SectionScroll",
	{ defaultValue: () => () => Effect.void },
)

export const RevealSection = /* @__PURE__ */ Command.make("uicontext/RevealSection", { args: { id: Schema.String }, mode: "switch" }, ({ id }) =>
	Effect.gen(function* () {
		const scroll = yield* SectionScroll
		yield* scroll(id)
		return Component.noop
	}))

const PageOutlineDefinition = /* @__PURE__ */ Component.define({
	name: "PageOutline",
	props: PageOutlineProps,
	model: Schema.Struct({ current: Schema.NullOr(Schema.String) }),
	message: PageOutlineMessage,
	events: PageOutlineEvents,
	reads: { theme: themeSource },
	restore: false,
})

/**
 * Keeps the section being read, and jumps to a picked one. Hosts finish it with
 * `Html.component(PageOutlineLogic)` or `Native.component(PageOutlineLogic)`.
 */
export const PageOutlineLogic = /* @__PURE__ */ PageOutlineDefinition.logic({
	init: () => ({ current: null }),
	update: ($, message) =>
		PageOutlineMessage.match(message, {
			ScrolledTo: ({ id }) => (id === $.model.current || !$.props.sections.some((s) => s.id === id) ? $.model : $.evolve({ current: id })),
			PickedSection: ({ id }) => (!$.props.sections.some((s) => s.id === id) ? $.model
				: $.evolve({ current: id }).run(RevealSection.make({ id })).emit(PageOutlineEvents.RequestedSection({ id }))),
		}),
})

/** The section the outline marks: the one being read, or the first. */
export const markedSection = (props: PageOutlineProps, current: string | null): string | null =>
	props.sections.some((s) => s.id === current) ? current : (props.sections[0]?.id ?? null)
