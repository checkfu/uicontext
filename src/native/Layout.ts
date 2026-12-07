import * as Dimensions from "@effect/ui-native/kit/Dimensions"
import * as Native from "@effect/ui-native/Native"
import type { View } from "effect/ui"
import { UiSchema } from "effect/ui"
import { Schema } from "effect"
import { compactLayout, Hinge, LayoutKey, layoutFor, layoutSource, LayoutValue, sidebarShows, SizeClass, splits, splitStack } from "../layout/key.ts"

export { compactLayout, Hinge, LayoutKey, layoutFor, layoutSource, LayoutValue, sidebarShows, SizeClass, splits, splitStack }

// How much room the app has on a phone or a tablet. LayoutProvider follows the window's size as it
// turns or shares the screen and shares its size class; the frame, sheets and an app's screens read
// it with `layoutOf(h)` and their component lists `reads: { layout: layoutSource }`. Without a
// provider a piece lays out for a phone held upright.
//
//   ThemeProvider(h, { view: () => LayoutProvider(h, { view: () => Shell(h, { ... }) }) })

/** The layout `h` (or `$`) reads: its component lists `layout: layoutSource` in `reads`. */
export const layoutOf = (from: object): LayoutValue =>
	(from as { readonly reads?: { readonly layout?: LayoutValue } }).reads?.layout ?? compactLayout

export const LayoutProviderProps = Schema.Struct({
	/**
	 * where the window spans two screens, from whatever reports the device's fold; React Native has
	 * no such report of its own. Null or left out on one screen.
	 */
	hinge: Schema.optional(Schema.NullOr(Hinge)),
})
export type LayoutProviderProps = typeof LayoutProviderProps.Type

const LayoutMessage = UiSchema.TaggedEnum({ Resized: { width: Schema.Number, height: Schema.Number } })

const LayoutModel = Schema.Struct({ width: Schema.Number, height: Schema.Number })

const valueOf = (props: LayoutProviderProps, model: typeof LayoutModel.Type): LayoutValue => layoutFor(model.width, model.height, props.hinge ?? null)

const LayoutOwner = Native.component({
	name: "Layout",
	props: LayoutProviderProps,
	model: LayoutModel,
	message: LayoutMessage,
	shares: { key: LayoutKey, value: ({ props, model }) => valueOf(props, model), schema: LayoutValue },
}).make({
	init: () => ({ width: compactLayout.width, height: compactLayout.height }),
	update: {
		// off a device the window is 0 by 0: keep the phone's size
		Resized: ($, { width, height }) => (width === 0 ? $.model : $.set({ width, height })),
	},
	subscriptions: () => [Dimensions.onChange(({ window }) => LayoutMessage.Resized({ width: window.width, height: window.height }))],
	parts: (p, model) => valueOf(p.props, model),
})

/**
 * Shares the window's size class with the pieces inside it, following each turn and resize. It
 * draws nothing: `view` gets the layout, to choose panes from.
 */
export const LayoutProvider = <M, R = never>(h: Native.H<M>, options: {
	readonly key?: string
	readonly props?: LayoutProviderProps
	readonly view: (layout: LayoutValue) => View.Content<M, R>
}): View.Content<M, R> =>
	LayoutOwner(h, {
		...(options.key === undefined ? {} : { key: options.key }),
		props: options.props ?? {},
		view: options.view,
	}) as View.Content<M, R>
