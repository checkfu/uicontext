import * as I18nManager from "@effect/ui-native/kit/I18nManager"
import * as Native from "@effect/ui-native/Native"
import type { View } from "effect/ui"
import { Subscription, UiSchema } from "effect/ui"
import { Schema, Stream } from "effect"
import { Direction, DirectionKey, directionSource } from "../direction/key.ts"
import { localeSource } from "../locale/key.ts"

// The reading direction on a phone, shared like the layout: `direction` when given, else the nearest
// provider's or Locale's, else the way the device lays out, which follows its language.
// LayoutProvider gives every app one; pieces read it through `directionSource`.

const DirectionMessage = UiSchema.TaggedEnum({ ReadDevice: { direction: Direction } })

const DirectionOwner = Native.component({
	name: "ReadingDirection",
	props: Schema.Struct({ direction: Schema.optional(Direction) }),
	model: Schema.Struct({ device: Direction }),
	message: DirectionMessage,
	reads: { locale: localeSource, outer: directionSource },
	shares: {
		key: DirectionKey,
		value: ({ props, model, reads }) => props.direction ?? reads.outer ?? reads.locale?.direction ?? model.device,
		schema: Direction,
	},
}).make({
	init: () => ({ device: "ltr" as const }),
	update: { ReadDevice: ($, { direction }) => $.evolve({ device: direction }) },
	subscriptions: () => [
		Subscription.make("device", null, () =>
			Stream.fromEffect(I18nManager.get).pipe(Stream.map(({ isRTL }) => DirectionMessage.ReadDevice({ direction: isRTL ? "rtl" : "ltr" })))),
	],
	parts: (p, model) => p.props.direction ?? p.reads.outer ?? p.reads.locale?.direction ?? model.device,
})

/** Shares the reading direction with the pieces inside it. It draws nothing: `view` gets the direction. */
export const ReadingDirectionProvider = <M, R = never>(h: Native.H<M>, options: {
	readonly key?: string | undefined
	readonly props?: { readonly direction?: Direction } | undefined
	readonly view: (direction: Direction) => View.Content<M, R>
}): View.Content<M, R> =>
	DirectionOwner(h, {
		...(options.key === undefined ? {} : { key: options.key }),
		props: options.props ?? {},
		view: options.view,
	}) as View.Content<M, R>
