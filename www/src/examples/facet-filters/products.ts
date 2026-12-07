// a homeware shop's shelf: what the facets count and filter
export interface Product {
	readonly id: string
	readonly name: string
	readonly category: string
	readonly color: string
	readonly material: string
	readonly price: number
}

const rows: ReadonlyArray<readonly [string, string, string, string, number]> = [
	["Harbor stoneware mug", "Kitchen", "Oat", "Stoneware", 18],
	["Cedar and fig candle", "Living", "Amber", "Wax", 24],
	["Birchwood wool throw", "Living", "Moss", "Wool", 89],
	["Linen apron", "Kitchen", "Oat", "Linen", 36],
	["Cast iron grill pan", "Kitchen", "Charcoal", "Iron", 64],
	["Walnut desk organiser", "Office", "Walnut", "Wood", 48],
	["Rattan pendant lamp", "Living", "Natural", "Rattan", 140],
	["Glass carafe", "Kitchen", "Clear", "Glass", 32],
	["Wool felt desk mat", "Office", "Charcoal", "Wool", 42],
	["Terracotta planter", "Garden", "Terracotta", "Clay", 28],
	["Brass watering can", "Garden", "Brass", "Brass", 75],
	["Linen napkins, set of 4", "Kitchen", "Sage", "Linen", 30],
	["Oak serving board", "Kitchen", "Oak", "Wood", 55],
	["Jute doormat", "Garden", "Natural", "Jute", 38],
	["Ceramic table lamp", "Office", "Cream", "Stoneware", 120],
	["Cotton throw pillow", "Living", "Rust", "Cotton", 34],
	["Enamel colander", "Kitchen", "Cream", "Enamel", 40],
	["Seagrass basket", "Living", "Natural", "Seagrass", 46],
	["Copper kettle", "Kitchen", "Copper", "Copper", 110],
	["Slate coasters", "Living", "Charcoal", "Slate", 22],
	["Cork notice board", "Office", "Natural", "Cork", 26],
	["Hand-thrown bud vase", "Living", "Sage", "Stoneware", 29],
]

export const products: ReadonlyArray<Product> = rows.map(([name, category, color, material, price], i) => ({ id: `p${i}`, name, category, color, material, price }))
