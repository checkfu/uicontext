import { Component, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { localeSource } from "./locale/key.ts"
import { themeSource } from "./theme/key.ts"

// The lightbox with no view: which picture is open, whether it's zoomed and where. The browser's
// (./Lightbox.ts) and the phone's (./native/Lightbox.ts) draw it; each moves its own focus.

export const LightboxItem = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	src: Schema.String,
	/** What the picture shows, for people who can't see it. */
	alt: Schema.String,
	/** A smaller copy for the thumbnail; `src` by default. */
	thumb: Schema.optional(Schema.String),
	caption: Schema.optional(Schema.String),
	/** Who took it or where it's from. */
	credit: Schema.optional(Schema.String),
	/** Pixels, so the space is kept while it loads. */
	width: Schema.Number,
	height: Schema.Number,
})
export type LightboxItem = typeof LightboxItem.Type

export const LightboxProps = /* @__PURE__ */ Schema.Struct({
	/** What the pictures are: "Photos of the flat". */
	label: Schema.String,
	items: Schema.Array(LightboxItem),
	/** Thumbnails a row; 4 by default, 2 on a phone. */
	columns: Schema.optional(Schema.Number),
	/** Starts the ids inside it, unique on the page; "lightbox" by default. */
	id: Schema.optional(Schema.String),
})
export type LightboxProps = typeof LightboxProps.Type

export const LightboxEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** A picture was shown full size. */
	ViewedItem: { id: Schema.String },
})

export const LightboxModel = /* @__PURE__ */ Schema.Struct({
	open: Schema.Boolean,
	index: Schema.Number,
	zoomed: Schema.Boolean,
	// where the zoom centers, as fractions of the picture
	x: Schema.Number,
	y: Schema.Number,
})
export type LightboxModel = typeof LightboxModel.Type

/** The core's messages, as fields, so a host can add its own beside them. */
export const LightboxMessageFields = {
	OpenedAt: { index: Schema.Number },
	ChangedOpen: { open: Schema.Boolean },
	Went: { index: Schema.Number },
	/** a swipe: 1 goes on, -1 goes back */
	Swiped: { by: Schema.Number },
	/** a press on the picture, at fractions of it: zooms in there, or back out */
	ClickedStage: { x: Schema.Number, y: Schema.Number },
	MovedOnStage: { x: Schema.Number, y: Schema.Number },
	ClickedZoom: { zoom: Schema.Boolean },
	/** a key in reading order: in right-to-left text Left arrives as Right */
	PressedKey: { key: Schema.String },
} as const
export const LightboxCoreMessage = /* @__PURE__ */ UiSchema.TaggedEnum(LightboxMessageFields)
export type LightboxCoreMessage = typeof LightboxCoreMessage.Type

/** How much a zoomed picture is enlarged. */
export const ZOOM = 2.5

/** `index` wrapped into the pictures, so the last goes on to the first. */
export const wrapIndex = (index: number, n: number) => ((index % n) + n) % n

const LightboxDefinition = /* @__PURE__ */ Component.define({
	name: "Lightbox",
	props: LightboxProps,
	model: LightboxModel,
	message: LightboxCoreMessage,
	events: LightboxEvents,
	// the browser's styles come from the cascade; native reads the theme its provider shares
	reads: { locale: localeSource, theme: themeSource },
})

export const LightboxLogic = LightboxDefinition.logic({
	init: () => ({ open: false, index: 0, zoomed: false, x: 0.5, y: 0.5 }),
	update: ($, message) => {
		const items = $.props.items
		const n = items.length
		const show = (index: number) => {
			const i = wrapIndex(index, n)
			return $.evolve({ index: i, zoomed: false, x: 0.5, y: 0.5 }).emit(LightboxEvents.ViewedItem({ id: items[i]!.id }))
		}
		return LightboxCoreMessage.match(message, {
			OpenedAt: ({ index }) => {
				const item = items[index]
				return item === undefined ? $.model : $.evolve({ open: true, index, zoomed: false, x: 0.5, y: 0.5 }).emit(LightboxEvents.ViewedItem({ id: item.id }))
			},
			ChangedOpen: ({ open }) => (open ? $.model : $.evolve({ open: false, zoomed: false })),
			Went: ({ index }) => (n === 0 ? $.model : show(index)),
			Swiped: ({ by }) => (n === 0 ? $.model : show($.model.index + by)),
			ClickedStage: ({ x, y }) => ($.model.zoomed ? $.evolve({ zoomed: false }) : $.evolve({ zoomed: true, x, y })),
			MovedOnStage: ({ x, y }) => ($.model.zoomed ? $.evolve({ x, y }) : $.model),
			ClickedZoom: ({ zoom }) => $.evolve({ zoomed: zoom, ...(zoom ? {} : { x: 0.5, y: 0.5 }) }),
			PressedKey: ({ key }) => {
				if (n === 0) return $.model
				// reading-order arrows: the host turns the key with `inlineKey` before it sends it (src/Lightbox.ts)
				if (key === "ArrowRight") return show($.model.index + 1)
				if (key === "ArrowLeft") return show($.model.index - 1)
				if (key === "Home") return show(0)
				if (key === "End") return show(n - 1)
				if (key === "+" || key === "=") return $.evolve({ zoomed: true })
				if (key === "-" || key === "0") return $.evolve({ zoomed: false, x: 0.5, y: 0.5 })
				// Left and Right stay for moving between pictures; Up and Down look around a zoomed one
				if ($.model.zoomed && key === "ArrowUp") return $.evolve({ y: Math.max(0, $.model.y - 0.1) })
				if ($.model.zoomed && key === "ArrowDown") return $.evolve({ y: Math.min(1, $.model.y + 0.1) })
				return $.model
			},
		})
	},
})
