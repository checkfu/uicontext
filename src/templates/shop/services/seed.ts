import type { BasketLine } from "../domain/Basket.ts"
import type { Art, Category, Color, Product } from "../domain/Product.ts"

// The sample shop: made-up goods, drawn rather than photographed. `worst` is the stress case (long
// names, every color, prices at both ends, sold out) and an empty shop has nothing on its shelves.

const palette = {
	slate: { id: "slate", name: "Slate", value: "#5b6b7a" },
	clay: { id: "clay", name: "Clay", value: "#b8674a" },
	moss: { id: "moss", name: "Moss", value: "#6a7f4f" },
	sand: { id: "sand", name: "Sand", value: "#d3b98c" },
	ink: { id: "ink", name: "Ink", value: "#2c3a5a" },
	plum: { id: "plum", name: "Plum", value: "#7c4666" },
	sky: { id: "sky", name: "Sky", value: "#7fa9c4" },
	butter: { id: "butter", name: "Butter", value: "#e3c565" },
	chalk: { id: "chalk", name: "Chalk", value: "#e6e1d6" },
} as const satisfies Record<string, Color>
type Tone = keyof typeof palette

interface Kind {
	readonly category: Category
	readonly art: Art
	readonly about: string
	readonly facts: ReadonlyArray<readonly [term: string, value: string]>
}

const kinds = {
	mug: { category: "kitchen", art: "mug", about: "Thrown thick enough to keep a drink warm, with a handle that takes three fingers. The glaze pools a little differently on each one.", facts: [["Material", "Glazed stoneware"], ["Holds", "350 ml"], ["Care", "Dishwasher safe"]] },
	bowl: { category: "kitchen", art: "bowl", about: "Wide and low, for pasta, salad or fruit on the table. It stacks without sticking.", facts: [["Material", "Glazed stoneware"], ["Care", "Dishwasher and microwave safe"]] },
	bottle: { category: "kitchen", art: "bottle", about: "Two steel walls with nothing between them, so tea stays hot until the afternoon. The lid comes apart for washing.", facts: [["Material", "Stainless steel"], ["Keeps warm", "12 hours"], ["Care", "Wash by hand"]] },
	notebook: { category: "desk", art: "notebook", about: "Sewn, so it lies flat at every page. The paper takes a fountain pen without showing through.", facts: [["Pages", "192, dotted"], ["Paper", "100 g, acid free"], ["Cover", "Linen"]] },
	lamp: { category: "desk", art: "lamp", about: "A heavy base, one joint and a dimmer on the cord. It points where you put it and stays there.", facts: [["Material", "Powder-coated steel"], ["Bulb", "E14, included"], ["Cord", "2 m"]] },
	clock: { category: "desk", art: "clock", about: "No tick and no numbers, just two hands and a dot at the top. It runs for about a year on one battery.", facts: [["Material", "Beech and steel"], ["Battery", "One AA, not included"]] },
	vase: { category: "home", art: "vase", about: "A narrow neck that holds one stem upright or a small bunch close together.", facts: [["Material", "Glazed earthenware"], ["Watertight", "Yes"]] },
	blanket: { category: "home", art: "blanket", about: "Woven from wool that would have gone to waste, brushed on one side. It softens with every wash.", facts: [["Material", "Recycled wool"], ["Care", "Cool wool wash"]] },
	candle: { category: "home", art: "candle", about: "Rapeseed wax poured into a cup you’ll keep. The scent is there when you come in and gone when you sit down.", facts: [["Burns for", "40 hours"], ["Wax", "Rapeseed"]] },
	tote: { category: "bags", art: "tote", about: "One long strap, one inside pocket and a base that stands up on its own.", facts: [["Material", "Heavy cotton canvas"], ["Carries", "Up to 15 kg"]] },
	pouch: { category: "bags", art: "pouch", about: "For cables, pens or a passport. The zip runs right round, so it opens flat.", facts: [["Material", "Waxed cotton"], ["Zip", "Brass"]] },
	backpack: { category: "bags", art: "backpack", about: "A roll top, a padded sleeve and straps that don’t slip. It takes a laptop and a change of clothes.", facts: [["Material", "Waxed cotton"], ["Holds", "22 litres"], ["Fits", "A 16-inch laptop"]] },
} as const satisfies Record<string, Kind>

type Row = readonly [name: string, kind: keyof typeof kinds, blurb: string, price: number, colors: ReadonlyArray<Tone>, sizes?: ReadonlyArray<string>]

const rows: ReadonlyArray<Row> = [
	["Kestrel mug", "mug", "The everyday one, for a full cup of coffee", 1800, ["slate", "clay", "chalk"]],
	["Fold backpack", "backpack", "A roll-top pack for work and weekends", 14800, ["moss", "ink", "sand"]],
	["Harbor blanket", "blanket", "Recycled wool with a wide woven edge", 9600, ["ink", "sand", "plum"], ["Throw", "Double", "King"]],
	["Plain notebook", "notebook", "Dotted pages in a linen cover", 1600, ["ink", "clay", "moss", "butter"], ["A6", "A5", "A4"]],
	["Heron lamp", "lamp", "A task lamp with one good joint", 11200, ["butter", "slate", "chalk"]],
	["Stem vase", "vase", "Holds a single branch or a small bunch", 3400, ["sky", "chalk", "clay"], ["Small", "Tall"]],
	["Market tote", "tote", "Stands up by itself while you pack it", 4200, ["sand", "ink", "clay"], ["Regular", "Large"]],
	["Long day bottle", "bottle", "Hot for twelve hours, cold for a day", 3200, ["moss", "sky", "slate"], ["500 ml", "750 ml"]],
	["Quiet clock", "clock", "Two hands, no numbers and no tick", 5400, ["chalk", "ink"]],
	["Fig candle", "candle", "Green fig and a little cedar", 2600, ["moss"]],
	["Low bowl", "bowl", "One for pasta, or for the middle of the table", 2400, ["clay", "chalk", "sky"], ["Single", "Serving"]],
	["Loop pouch", "pouch", "Opens flat, so nothing hides at the bottom", 2200, ["butter", "plum", "ink"]],
	["Kestrel espresso cup", "mug", "The Kestrel mug, for a short drink", 1400, ["slate", "clay", "chalk"]],
	["Ferry backpack", "backpack", "A slim pack that sits close to your back", 12600, ["slate", "clay"]],
	["Orchard blanket", "blanket", "A loose check in three soft colors", 10400, ["moss", "butter"], ["Throw", "Double"]],
	["Field notebook", "notebook", "A small one with a cover that takes rain", 1200, ["moss", "sand"]],
	["Wren lamp", "lamp", "A bedside lamp the size of a cup", 6800, ["clay", "chalk", "sky"]],
	["Ridge vase", "vase", "Ribbed by hand, so it’s easy to hold wet", 4600, ["plum", "sand"]],
	["Night market tote", "tote", "The Market tote in lighter canvas", 3600, ["ink", "plum"]],
	["Trail bottle", "bottle", "With a loop for a bag strap", 3600, ["clay", "butter", "ink"], ["500 ml", "1 litre"]],
	["Station clock", "clock", "A wall clock you can read across the room", 7800, ["slate", "butter"], ["20 cm", "30 cm"]],
	["Rain candle", "candle", "Wet stone, moss and nothing sweet", 2600, ["slate"]],
	["Noodle bowl", "bowl", "Deep enough for soup, with a rest for chopsticks", 2800, ["ink", "chalk"]],
	["Pen pouch", "pouch", "Room for eight pens and a ruler", 1900, ["clay", "moss", "sky"]],
	["Teapot mug", "mug", "A lid and a strainer, for loose tea at your desk", 3200, ["chalk", "moss"]],
	["Day backpack", "backpack", "A small one, for a book and a jacket", 8800, ["butter", "sky", "ink"]],
	["Picnic blanket", "blanket", "Wool on top and waxed cotton below", 11800, ["clay", "ink"]],
	["Week notebook", "notebook", "A week to a page, starting whenever you do", 1800, ["plum", "chalk"], ["A5", "B5"]],
	["Crane lamp", "lamp", "A long arm that reaches over a drafting table", 16400, ["ink", "chalk"]],
	["Bud vase set", "vase", "Three small vases that look like one", 5200, ["chalk", "sky"]],
	["Bread tote", "tote", "Unbleached cotton with a drawstring top", 1800, ["chalk", "sand"]],
	["Small hours bottle", "bottle", "A flask for one good cup", 2600, ["plum", "slate"]],
	["Desk clock", "clock", "Beech, and small enough to hide behind a mug", 4400, ["sand", "clay"]],
	["Woodsmoke candle", "candle", "The end of a bonfire, from upwind", 2800, ["ink"]],
	["Mixing bowl", "bowl", "A spout on one side and a grip on the other", 3800, ["butter", "chalk"], ["2 litres", "4 litres"]],
	["Travel pouch", "pouch", "Hangs from a hook in a small bathroom", 3400, ["slate", "moss"]],
	["Weekend tote", "tote", "Two nights of clothes and a zip across the top", 7200, ["ink", "clay"]],
	["Cedar candle", "candle", "A pencil, freshly sharpened", 2400, ["clay"]],
]

const DAY = 86_400_000
const slug = (name: string) => name.toLowerCase().replaceAll(/[^a-z0-9]+/gu, "-")

/** Stock that differs from product to product but never from load to load. */
const stockAt = (product: number, variant: number) => {
	const n = (product * 7 + variant * 5) % 13
	return n === 0 ? 0 : n < 3 ? n : n * 3
}

const productOf = ([name, kind, blurb, price, tones, sizes = []]: Row, rank: number, left: (variant: number) => number): Product => {
	const id = slug(name)
	const { category, art, about, facts } = kinds[kind]
	return {
		id, name, category, art, blurb, about, price, rank,
		facts: facts.map(([term, value]) => ({ term, value })),
		added: new Date(Date.parse("2026-11-28T09:00:00.000Z") - ((rank * 11) % 38) * 6 * DAY).toISOString(),
		colors: tones.map((tone) => palette[tone]),
		sizes: [...sizes],
		variants: tones.flatMap((tone, c) => (sizes.length === 0 ? [null] : sizes).map((size, s) => ({
			id: size === null ? `${id}-${tone}` : `${id}-${tone}-${slug(size)}`, color: tone, size, left: left(c * Math.max(1, sizes.length) + s),
		}))),
	}
}

/** Sold out in every color, whatever the pattern gives it. */
const soldOut = "Ridge vase"

/**
 * A color other shoppers are buying: the page says three are left, and by the time anyone's basket
 * asks for it, only one is. It shows what a refusal looks like. Ask for two Kestrel mugs in Slate.
 */
export const rush: Readonly<Record<string, number>> = { "kestrel-mug-slate": 1 }

export const sampleProducts: ReadonlyArray<Product> = rows.map((row, rank) => productOf(row, rank, (variant) =>
	row[0] === soldOut ? 0 : rank === 0 ? [3, 24, 12][variant] ?? 0 : stockAt(rank, variant)))

const long = "The Bartholomew-Fitzgerald Commemorative Double-Walled Travel Mug with Interchangeable Silicone Lids, Third Edition"
const everyColor = Object.keys(palette) as ReadonlyArray<Tone>

export const worstProducts: ReadonlyArray<Product> = [
	productOf([long, "mug", "A blurb that goes on for rather longer than anybody designing a card had in mind, because somebody pasted the whole description into it", 128_499_900, everyColor, ["Extra large with a reinforced handle and a presentation case", "S", "كبير جدًا"]], 0, (v) => (v % 4 === 0 ? 0 : v * 400)),
	productOf(["مصباح القراءة الهادئ", "lamp", "مصباح صغير بذراع واحدة، يقف حيث تضعه", 11_200, ["butter", "ink"]], 1, () => 2),
	productOf(["Donaudampfschifffahrtsgesellschaftskapitänsmütze", "pouch", "Rindfleischetikettierungsüberwachungsaufgabenübertragungsgesetz", 1, ["slate"]], 2, () => 1),
	productOf(["X", "candle", "", 0, ["chalk"]], 3, () => 100_000),
	...Array.from({ length: 60 }, (_, i) => productOf([`Unlabelled sample ${i + 1}`, "tote", "Sold out", 4200 + i, ["sand"]], i + 4, () => 0)),
]

/** A line for the first variant of a product, for a basket that starts with something in it. */
const lineOf = (product: Product, quantity: number, index = 0): ReadonlyArray<BasketLine> => {
	const variant = product.variants[index]
	const color = product.colors.find((c) => c.id === variant?.color)
	return variant === undefined || color === undefined ? [] : [{ variant: variant.id, product: product.id, name: product.name, art: product.art, color, size: variant.size, price: product.price, quantity, left: variant.left }]
}

/** The stress case's basket: a long line, one with fewer left than it holds, and one that costs nothing. */
export const worstLines: ReadonlyArray<BasketLine> = [
	...worstProducts.slice(0, 1).flatMap((p) => lineOf(p, 20, 1)),
	...worstProducts.slice(1, 2).flatMap((p) => lineOf(p, 5)),
	...worstProducts.slice(3, 4).flatMap((p) => lineOf(p, 1)),
]
