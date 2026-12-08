import * as Native from "@effect/ui-native/Native"
import { Component, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { TokenMode } from "../domain/Design.ts"

// Which token mode the canvas draws in, Light or Dark, kept above the pages so it holds from one
// page to the next. A page reads it with `reads: { tokenMode: tokenModeSource }` and changes it with
// `$.send(TokenModeKey, TokenModeMessage.PickedMode(...))`.

export const TokenModeValue = Schema.Struct({ mode: TokenMode })

export const TokenModeMessage = UiSchema.TaggedEnum({ PickedMode: { mode: TokenMode } })

export const TokenModeKey = Component.sharedKey({
	name: "TokenModeProvider",
	schema: TokenModeValue,
	message: TokenModeMessage,
	receives: ["PickedMode"],
})

export const tokenModeSource = { provider: TokenModeKey } as const

export const TokenModeProvider = Native.component({
	name: "TokenModeProvider",
	model: TokenModeValue,
	message: TokenModeMessage,
	shares: { key: TokenModeKey, value: ({ model }) => model, schema: TokenModeValue, receives: ["PickedMode"] },
}).make({
	init: () => ({ mode: "light" }),
	update: { PickedMode: ($, { mode }) => $.evolve({ mode }) },
	parts: (_, model) => model,
})
