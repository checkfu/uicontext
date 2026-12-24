import { Schema } from "effect"
import { firstLetter } from "../domain/Format.ts"

// The product a screen belongs to, the same on the marketing site and in the app.

/** The product's name, and one letter for its mark when there's no logo. */
export const Brand = /* @__PURE__ */ Schema.Struct({
	name: Schema.String,
	/** one letter on the accent; the name's first letter by default */
	letter: Schema.optional(Schema.String),
	/** where the mark links: the marketing site or the app's root; "/" by default on the site */
	href: Schema.optional(Schema.String),
})
export type Brand = typeof Brand.Type

/** The letter the mark shows. */
export const brandLetter = (brand: Brand) => brand.letter ?? firstLetter(brand.name)
