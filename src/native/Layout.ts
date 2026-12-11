import * as Dimensions from "@effect/ui-native/kit/Dimensions"
import { Stack, type StackOptions } from "@effect/ui-native/kit/Stack"
import * as StackSwipe from "@effect/ui-native/kit/StackSwipe"
import * as StackTransition from "@effect/ui-native/kit/StackTransition"
import * as Native from "@effect/ui-native/Native"
import type { RouterStack, View } from "effect/ui"
import { Router, Subscription, UiSchema } from "effect/ui"
import { Context, Effect, Layer, Ref, Schema, type Scope, Stream } from "effect"
import { screenActions } from "./BarActions.ts"
import { ReadingDirectionProvider } from "./Direction.ts"
import { themeOf } from "./Theme.ts"
import { compactLayout, Hinge, LayoutKey, layoutFor, layoutSource, LayoutValue, navigationBeside, pageWidth, sidebarShows, SizeClass, splits, splitStack } from "../layout/key.ts"

export { compactLayout, Hinge, LayoutKey, layoutFor, layoutSource, LayoutValue, navigationBeside, pageWidth, sidebarShows, SizeClass, splits, splitStack }

// How much room the app has on a phone or a tablet. LayoutProvider follows the window's size as it
// turns or shares the screen and shares its size class. The frame and sheets read it themselves; a
// screen reads it with `layoutOf(h)` and lists `reads: { layout: layoutSource }`. Without a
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

const LayoutMessage = UiSchema.TaggedEnum({
	Resized: { width: Schema.Number, height: Schema.Number },
	ChangedHinge: { hinge: Schema.NullOr(Hinge) },
})

const LayoutModel = Schema.Struct({ width: Schema.Number, height: Schema.Number, hinge: Schema.NullOr(Hinge) })

// a provider inside another, such as a template's inside the app's, keeps the hinge the outer one
// was told: only the app's root hears from the device's fold
const valueOf = (props: LayoutProviderProps, model: typeof LayoutModel.Type, outer: LayoutValue | undefined): LayoutValue =>
	layoutFor(model.width, model.height, props.hinge === undefined ? (outer?.hinge ?? null) : model.hinge)

/**
 * The hinge the app's root provider was told, for `splitPush`, which runs outside any view.
 * `splitPush` provides it, keeping one already provided above the app; a provider in an app with
 * neither reports to nothing.
 */
export class LayoutReport extends Context.Service<LayoutReport, Ref.Ref<Hinge | null>>()("uicontext/LayoutReport") {
	static readonly layer = Layer.effect(
		LayoutReport,
		Effect.flatMap(Effect.serviceOption(LayoutReport), (above) => (above._tag === "Some" ? Effect.succeed(above.value) : Ref.make<Hinge | null>(null))),
	)
}

// tells the model the hinge, and the report while the provider is mounted, putting back the one
// before it when it goes
const following = (hinge: Hinge | null): Stream.Stream<typeof LayoutMessage.Type> => {
	const changed: typeof LayoutMessage.Type = LayoutMessage.ChangedHinge({ hinge })
	return Stream.scoped(
		Stream.fromEffect(
			Effect.serviceOption(LayoutReport).pipe(
				Effect.flatMap((report): Effect.Effect<void, never, Scope.Scope> =>
					report._tag === "None"
						? Effect.void
						: Effect.asVoid(Effect.acquireRelease(Ref.getAndSet(report.value, hinge), (before) => Ref.set(report.value, before))),
				),
			),
		).pipe(Stream.flatMap(() => Stream.concat(Stream.succeed(changed), Stream.never))),
	)
}

const LayoutOwner = Native.component({
	name: "Layout",
	props: LayoutProviderProps,
	model: LayoutModel,
	message: LayoutMessage,
	reads: { outer: layoutSource },
	shares: { key: LayoutKey, value: ({ props, model, reads }) => valueOf(props, model, reads.outer), schema: LayoutValue },
}).make({
	init: ($) => ({ width: compactLayout.width, height: compactLayout.height, hinge: $.props.hinge ?? null }),
	update: {
		// off a device the window is 0 by 0: keep the phone's size
		Resized: ($, { width, height }) => (width === 0 ? $.model : $.evolve({ width, height })),
		ChangedHinge: ($, { hinge }) => $.evolve({ hinge }),
	},
	subscriptions: ($) => [
		Dimensions.onChange(({ window }) => LayoutMessage.Resized({ width: window.width, height: window.height })),
		// keyed by where the hinge sits, so a move swaps the report
		$.props.hinge !== undefined &&
			Subscription.make("hinge", $.props.hinge === null ? null : [$.props.hinge.start, $.props.hinge.width], (at) =>
				following(Array.isArray(at) ? { start: at[0] as number, width: at[1] as number } : null)),
	],
	parts: (p, model) => valueOf(p.props, model, p.reads.outer),
})

/**
 * Shares the window's size class with the pieces inside it, following each turn and resize, and the
 * reading direction with it. It draws nothing: `view` gets the layout, to choose panes from.
 */
export const LayoutProvider = <M, R = never>(h: Native.H<M>, options: {
	readonly key?: string | undefined
	readonly props?: LayoutProviderProps | undefined
	readonly view: (layout: LayoutValue) => View.Content<M, R>
}): View.Content<M, R> =>
	LayoutOwner(h, {
		...(options.key === undefined ? {} : { key: options.key }),
		props: options.props ?? {},
		// the reading direction comes with the layout, so every app has one
		view: (layout: LayoutValue) => ReadingDirectionProvider(h, { view: () => options.view(layout) }),
	}) as View.Content<M, R>

const LayoutReader = Native.component({
	name: "LayoutReader",
	props: Schema.Struct({}),
	model: Schema.Struct({}),
	message: Schema.Never,
	reads: { layout: layoutSource },
}).make({
	init: () => ({}),
	update: ($) => $.model,
	parts: (p) => p.reads.layout ?? compactLayout,
})

/**
 * Draws `view` with the layout, for a piece whose caller needn't read it, such as Sheet. Without a
 * provider it gets a phone held upright.
 */
export const WithLayout = <M, R = never>(h: Native.H<M>, options: {
	readonly key?: string | undefined
	readonly view: (layout: LayoutValue) => View.Content<M, R>
}): View.Child<M, R> =>
	LayoutReader(h, { ...(options.key === undefined ? {} : { key: options.key }), props: {}, view: options.view }) as unknown as View.Child<M, R>

/**
 * What a stack's screens need together, from the function that draws each:
 * `ServicesOf<ReturnType<typeof screen>>`. A screen may be a component or a view around one.
 */
export type ServicesOf<C> =
	C extends Native.ViewElement<unknown, infer R, infer _E, string> ? R : C extends View.Child<never, infer R> ? R : never

const slide = StackTransition.slide({ swipeBack: StackSwipe.swipeBack() })

/**
 * How a page stack moves its screens: a push slides in from the edge, Back slides out, and on iOS a
 * swipe from the left edge goes back. With reduced motion screens switch at once.
 *
 *   Stack(h, { entries: model.stack, screen, transition: screenTransition(h) })
 */
export const screenTransition = (h: object) => (themeOf(h).motion.move === 0 ? undefined : slide)

/**
 * A router's stack as the window shows it. On a phone, or anywhere a window doesn't split, the
 * whole stack is the page and `detail` is undefined. Where it splits, the page holds the places
 * down to the first record and `detail` the top record, or `empty` while none is open. `list` is
 * what the page shows, for its title and its way back, and `record` the route beside it.
 *
 *   const panes = stackPanes(h, { entries: model.stack, isRecord: (r) => r._tag === "Issue", screen, empty: EmptyState(h, { title: "No issue open" }) })
 *   AppFrame(h, { ..., main: panes.main, detail: panes.detail })
 */
export const stackPanes = <M, A, R, E = never>(h: Native.H<M>, options: {
	readonly entries: ReadonlyArray<RouterStack.Entry<A>>
	readonly isRecord: (route: A) => boolean
	/** the places that list records, which keep the one they open beside them; every place by default */
	readonly lists?: ((route: A) => boolean) | undefined
	readonly screen: StackOptions<A, R>["screen"]
	readonly empty: Native.NoTextInput<M, E>
}) => {
	const { list, detail } = splits(layoutOf(h)) ? splitStack(options.entries, options.isRecord) : { list: options.entries, detail: undefined }
	// a stack that starts at a record, from a link, has no list to sit beside; a board or a report
	// needs the whole width, so what it opens goes over it
	const top = list[list.length - 1]
	const split = splits(layoutOf(h)) && top !== undefined && !options.isRecord(top.route) && (options.lists?.(top.route) ?? true)
	const page = split ? list : options.entries
	return {
		list: page,
		record: split ? detail?.route : undefined,
		// each screen reports its bar buttons (BarActions.ts); the top one's show
		main: Stack(h, { entries: page, screen: (s, entry) => screenActions(s, { entry, top: entry.id === page.at(-1)?.id, view: () => options.screen(s, entry) }), transition: screenTransition(h) }),
		detail: !split ? undefined : detail === undefined ? options.empty : Stack(h, { entries: [detail], screen: (s, entry) => screenActions(s, { entry, top: true, pane: "detail", view: () => options.screen(s, entry) }) }),
	}
}

/**
 * Pushes as usual, except that a record opened over a record on a split screen replaces it: the
 * detail pane changes and Back still leads to the list. Add it to the app's services.
 */
export const splitPush = (isRecord: (route: never) => boolean) =>
	Router.Push.toLayer(
		Effect.gen(function* () {
			const router = yield* Router.Router
			const report = yield* LayoutReport
			return ({ route }: { readonly route: { readonly _tag: string } }) =>
				Effect.flatMap(Effect.zip(Dimensions.get, Ref.get(report)), ([{ window }, hinge]) =>
					splits(layoutFor(window.width, window.height, hinge)) && isRecord(route as never) && isRecord(router.location().route as never)
						? router.replace(route)
						: router.push(route),
				)
		}),
	).pipe(Layer.provideMerge(LayoutReport.layer))
