import { deflateSync } from "fflate"
import { zstdCompressSync } from "node:zlib"
import { describe, expect, it } from "vitest"
import { designArchive, readPaste } from "../src/canvas/Clipboard.ts"
import { designShapes } from "../src/canvas/DesignPaste.ts"
import { type Definition, readMessage, readSchema, type Value } from "../src/canvas/Kiwi.ts"
import { writeMessage, writeSchema } from "./kiwi-writer.ts"

// Pastes from other apps, built the way they build them: another design app's archive (a schema and a
// message, compressed, base64 in the HTML it copies), and another whiteboard's JSON.

const field = (name: string, type: string, value: number, array = false) => ({ name, type, value, array })
const struct = (name: string, ...fields: ReadonlyArray<readonly [string, string]>): Definition => ({ name, kind: "struct", fields: fields.map(([n, t], i) => field(n, t, i)) })
const message = (name: string, ...fields: ReadonlyArray<readonly [string, string, boolean?]>): Definition => ({ name, kind: "message", fields: fields.map(([n, t, a], i) => field(n, t, i + 1, a === true)) })
const enumOf = (name: string, ...values: ReadonlyArray<string>): Definition => ({ name, kind: "enum", fields: values.map((v, i) => field(v, "uint", i)) })

const schema: ReadonlyArray<Definition> = [
	enumOf("NodeType", "DOCUMENT", "CANVAS", "FRAME", "RECTANGLE", "ELLIPSE", "TEXT", "VECTOR", "SYMBOL", "INSTANCE", "LINE"),
	enumOf("PaintType", "SOLID", "GRADIENT_LINEAR", "GRADIENT_RADIAL", "GRADIENT_ANGULAR", "IMAGE"),
	enumOf("StackMode", "NONE", "HORIZONTAL", "VERTICAL"),
	enumOf("StackAlign", "MIN", "CENTER", "MAX"),
	enumOf("EffectType", "DROP_SHADOW", "INNER_SHADOW", "LAYER_BLUR"),
	enumOf("Winding", "NONZERO", "ODD"),
	struct("GUID", ["sessionID", "uint"], ["localID", "uint"]),
	struct("Color", ["r", "float"], ["g", "float"], ["b", "float"], ["a", "float"]),
	struct("Vector", ["x", "float"], ["y", "float"]),
	struct("Matrix", ["m00", "float"], ["m01", "float"], ["m02", "float"], ["m10", "float"], ["m11", "float"], ["m12", "float"]),
	message("ParentIndex", ["guid", "GUID"], ["position", "string"]),
	message("ColorStop", ["color", "Color"], ["position", "float"]),
	message("Paint", ["type", "PaintType"], ["color", "Color"], ["opacity", "float"], ["visible", "bool"], ["stops", "ColorStop", true], ["transform", "Matrix"]),
	message("Effect", ["type", "EffectType"], ["color", "Color"], ["offset", "Vector"], ["radius", "float"], ["spread", "float"], ["visible", "bool"]),
	message("FontName", ["family", "string"], ["style", "string"]),
	message("TextData", ["characters", "string"]),
	message("Path", ["windingRule", "Winding"], ["commandsBlob", "uint"]),
	message("SymbolData", ["symbolID", "GUID"]),
	message("NodeChange",
		["guid", "GUID"], ["parentIndex", "ParentIndex"], ["type", "NodeType"], ["name", "string"], ["visible", "bool"], ["opacity", "float"],
		["size", "Vector"], ["transform", "Matrix"], ["fillPaints", "Paint", true], ["strokePaints", "Paint", true], ["strokeWeight", "float"],
		["cornerRadius", "float"], ["effects", "Effect", true], ["textData", "TextData"], ["fontSize", "float"], ["fontName", "FontName"],
		["stackMode", "StackMode"], ["stackSpacing", "float"], ["stackHorizontalPadding", "float"], ["stackVerticalPadding", "float"],
		["stackPrimaryAlignItems", "StackAlign"], ["stackCounterAlignItems", "StackAlign"], ["fillGeometry", "Path", true],
		["symbolData", "SymbolData"], ["internalOnly", "bool"]),
	message("Blob", ["bytes", "byte", true]),
	message("Message", ["nodeChanges", "NodeChange", true], ["blobs", "Blob", true]),
]

const guid = (localID: number) => ({ sessionID: 1, localID })
const at = (x: number, y: number, turn = 0) => {
	const c = Math.cos((turn * Math.PI) / 180), s = Math.sin((turn * Math.PI) / 180)
	return { m00: c, m01: -s, m02: x, m10: s, m11: c, m12: y }
}
const solid = (r: number, g: number, b: number, a = 1) => ({ type: "SOLID", color: { r, g, b, a }, visible: true })
const node = (id: number, parent: number, type: string, extra: Record<string, Value>) => ({ guid: guid(id), parentIndex: { guid: guid(parent), position: String.fromCharCode(97 + id) }, type, ...extra })

/** A triangle's outline: move, two lines, close. */
const triangle = () => {
	const bytes = new Uint8Array(1 + 8 + 1 + 8 + 1 + 8 + 1)
	const view = new DataView(bytes.buffer)
	let i = 0
	for (const [cmd, x, y] of [[1, 0, 20], [2, 10, 0], [2, 20, 20]] as const) {
		bytes[i++] = cmd
		view.setFloat32(i, x, true)
		view.setFloat32(i + 4, y, true)
		i += 8
	}
	bytes[i] = 0
	return bytes
}

const nodes = [
	node(0, 0, "DOCUMENT", { name: "Document" }),
	node(1, 0, "CANVAS", { name: "Page 1" }),
	node(2, 1, "FRAME", {
		name: "Card", size: { x: 320, y: 200 }, transform: at(100, 50), cornerRadius: 12, fillPaints: [solid(1, 1, 1)],
		effects: [{ type: "DROP_SHADOW", color: { r: 0, g: 0, b: 0, a: 0.25 }, offset: { x: 0, y: 4 }, radius: 12, spread: 0, visible: true }],
		stackMode: "VERTICAL", stackSpacing: 8, stackHorizontalPadding: 16, stackVerticalPadding: 24, stackCounterAlignItems: "CENTER",
	}),
	node(3, 2, "TEXT", { name: "Title", size: { x: 288, y: 24 }, transform: at(16, 24), textData: { characters: "Hello there" }, fontSize: 20, fontName: { family: "Inter", style: "Semi Bold Italic" }, fillPaints: [solid(0.0863, 0.0941, 0.1137)] }),
	node(4, 2, "RECTANGLE", {
		name: "Banner", size: { x: 288, y: 80 }, transform: at(16, 56), opacity: 0.5,
		fillPaints: [{ type: "GRADIENT_LINEAR", visible: true, transform: { m00: 1, m01: 0, m02: 0, m10: 0, m11: 1, m12: 0 }, stops: [{ color: { r: 1, g: 0, b: 0, a: 1 }, position: 0 }, { color: { r: 0, g: 0, b: 1, a: 0 }, position: 1 }] },
			{ type: "GRADIENT_RADIAL", visible: true, transform: { m00: 1, m01: 0, m02: 0, m10: 0, m11: 1, m12: 0 }, stops: [{ color: { r: 1, g: 1, b: 1, a: 1 }, position: 0 }, { color: { r: 0, g: 0, b: 0, a: 1 }, position: 1 }] },
			{ type: "GRADIENT_ANGULAR", visible: true, transform: { m00: 0, m01: -1, m02: 0, m10: 1, m11: 0, m12: 1 }, stops: [{ color: { r: 1, g: 0, b: 0, a: 1 }, position: 0 }, { color: { r: 0, g: 1, b: 0, a: 1 }, position: 1 }] }],
		strokePaints: [solid(0, 0, 0)], strokeWeight: 2,
	}),
	node(5, 1, "VECTOR", { name: "Arrowhead", size: { x: 20, y: 20 }, transform: at(500, 60), fillPaints: [solid(0, 0.5, 0)], fillGeometry: [{ windingRule: "NONZERO", commandsBlob: 0 }] }),
	node(6, 1, "ELLIPSE", { name: "Dot", size: { x: 40, y: 20 }, transform: at(600, 100, 90), fillPaints: [solid(0, 0, 1)], visible: false }),
	// an instance, and the component it shows on the page only the app sees
	node(7, 1, "INSTANCE", { name: "Button", size: { x: 120, y: 40 }, transform: at(700, 0), symbolData: { symbolID: guid(9) } }),
	node(8, 0, "CANVAS", { name: "Internal", internalOnly: true }),
	node(9, 8, "SYMBOL", { name: "Button", size: { x: 120, y: 40 }, transform: at(-5000, -5000), fillPaints: [solid(0.2, 0.3, 1)] }),
	node(10, 9, "TEXT", { name: "Label", size: { x: 80, y: 20 }, transform: at(20, 10), textData: { characters: "Go" }, fontSize: 14, fontName: { family: "Inter", style: "Bold" }, fillPaints: [solid(1, 1, 1)] }),
]

const archive = (pack: (bytes: Uint8Array) => Uint8Array) => {
	const parts = [pack(writeSchema(schema)), pack(writeMessage(schema, "Message", { nodeChanges: nodes, blobs: [{ bytes: triangle() }] }))]
	const out = new Uint8Array(12 + parts.reduce((n, p) => n + 4 + p.length, 0))
	out.set(new TextEncoder().encode("abc-kiwi"), 0)
	const view = new DataView(out.buffer)
	view.setUint32(8, 20, true)
	let i = 12
	for (const part of parts) {
		view.setUint32(i, part.length, true)
		out.set(part, i + 4)
		i += 4 + part.length
	}
	return out
}
const html = (bytes: Uint8Array) =>
	`<meta charset="utf-8"><span data-metadata="<!--(meta)${btoa(JSON.stringify({ key: "x" }))}(/meta)-->"></span><span data-buffer="<!--(layers)${btoa(String.fromCharCode(...bytes))}(/layers)-->"></span>`

describe("pasting another design app's layers", () => {
	it("reads the schema and message format both ways", () => {
		const bytes = writeMessage(schema, "Message", { nodeChanges: [nodes[3]!] })
		const back = readMessage(readSchema(writeSchema(schema)), "Message", bytes) as { nodeChanges: ReadonlyArray<Record<string, Value>> }
		expect(back.nodeChanges[0]).toMatchObject({ type: "TEXT", name: "Title", fontSize: 20, textData: { characters: "Hello there" } })
	})

	it("finds the archive in the HTML, and nothing in other HTML", () => {
		const bytes = archive(deflateSync)
		expect(designArchive(html(bytes))).toEqual(bytes)
		expect(designArchive("<p>Hello</p>")).toBeNull()
		expect(designArchive(`<span data-metadata="<!--(meta)${btoa("{}")}(/meta)-->"></span>`)).toBeNull()
	})

	it("brings frames, auto layout, text, gradients, vectors and instances across, in place", () => {
		for (const pack of [deflateSync, (b: Uint8Array) => new Uint8Array(zstdCompressSync(b))]) {
			const shapes = designShapes(designArchive(html(archive(pack)))!)
			const by = (name: string) => shapes.find((s) => s.name === name)!
			expect(by("Card")).toMatchObject({ kind: "frame", parent: null, x: 100, y: 50, w: 320, h: 200, radius: 12, clip: true, fills: [{ color: "#FFFFFF" }] })
			expect(by("Card").layout).toEqual({ direction: "column", gap: 8, padding: [24, 16, 24, 16], alignX: "center", alignY: "start" })
			expect(by("Card").effects).toEqual([{ id: expect.any(String), kind: "drop-shadow", x: 0, y: 4, blur: 12, spread: 0, color: "#00000040" }])
			expect(by("Title")).toMatchObject({ kind: "text", parent: by("Card").id, x: 116, y: 74, text: "Hello there", fills: [{ color: "#16181D" }] })
			expect(by("Title").font).toMatchObject({ family: "Inter", size: 20, weight: 600, italic: true, align: "left" })
			expect(by("Banner")).toMatchObject({ kind: "rect", x: 116, y: 106, opacity: 0.5, strokeWidth: 2, strokes: [{ color: "#000000" }] })
			expect(by("Banner").fills![0]!.gradient).toEqual({ angle: 90, stops: [{ color: "#FF0000", at: 0 }, { color: "#0000FF00", at: 1 }] })
			// radial fills the ellipse inside the layer; angular keeps where it starts (here turned a quarter, so up)
			expect(by("Banner").fills![1]!.gradient).toEqual({ kind: "radial", angle: 0, stops: [{ color: "#FFFFFF", at: 0 }, { color: "#000000", at: 1 }] })
			expect(by("Banner").fills![2]!.gradient).toMatchObject({ kind: "angular", angle: 0 })
			expect(by("Arrowhead")).toMatchObject({ kind: "path", x: 500, y: 60, w: 20, h: 20, path: { closed: true, nodes: [{ x: 0, y: 20 }, { x: 10, y: 0 }, { x: 20, y: 20 }] } })
			// turned about its middle; hidden stays hidden
			expect(by("Dot")).toMatchObject({ kind: "ellipse", rotation: 90, hidden: true, w: 40, h: 20 })
			expect(by("Dot").x).toBeCloseTo(570)
			expect(by("Dot").y).toBeCloseTo(110)
			// the instance shows its component's layers, where the instance is
			expect(by("Button")).toMatchObject({ kind: "frame", x: 700, y: 0 })
			expect(by("Label")).toMatchObject({ parent: by("Button").id, x: 720, y: 10, text: "Go" })
			expect(shapes.filter((s) => s.name === "Button")).toHaveLength(1)
		}
	})

	it("says what's wrong with a paste it can't read", () => {
		const bytes = archive(deflateSync)
		expect(() => designShapes(bytes.subarray(0, 40))).toThrow("That paste is cut short.")
		const broken = bytes.slice()
		broken.fill(7, 20, 60)
		expect(() => designShapes(broken)).toThrow(/^That paste couldn't be read/u)
	})
})

describe("pasting another whiteboard's elements", () => {
	const copy = JSON.stringify({
		type: "board/clipboard",
		elements: [
			{ id: "r", type: "rectangle", x: 10, y: 20, width: 200, height: 100, angle: 0, strokeColor: "#1e1e1e", backgroundColor: "#ffec99", fillStyle: "hachure", strokeWidth: 2, strokeStyle: "dashed", opacity: 100, roundness: { type: 3 } },
			{ id: "t", type: "text", x: 40, y: 55, width: 140, height: 25, angle: 0, strokeColor: "#1971c2", backgroundColor: "transparent", text: "Sign up", fontSize: 20, fontFamily: 1, textAlign: "center", containerId: "r", opacity: 100 },
			{ id: "d", type: "diamond", x: 400, y: 20, width: 120, height: 120, angle: Math.PI / 2, strokeColor: "#2f9e44", backgroundColor: "transparent", opacity: 60 },
			{ id: "a", type: "arrow", x: 210, y: 70, width: 190, height: 10, angle: 0, strokeColor: "#1e1e1e", backgroundColor: "transparent", points: [[0, 0], [190, 10]], startArrowhead: null, endArrowhead: "triangle", startBinding: { elementId: "r" }, endBinding: { elementId: "d" }, opacity: 100 },
			{ id: "f", type: "freedraw", x: 0, y: 300, width: 30, height: 10, angle: 0, strokeColor: "#e03131", backgroundColor: "transparent", points: [[0, 0], [10, 10], [30, 5]], opacity: 100 },
			{ id: "i", type: "image", x: 600, y: 0, width: 64, height: 64, angle: 0, fileId: "pic", opacity: 100 },
			{ id: "gone", type: "rectangle", x: 0, y: 0, width: 5, height: 5, isDeleted: true },
		],
		files: { pic: { mimeType: "image/png", dataURL: "data:image/png;base64,AA" } },
	})

	it("brings shapes, labels, arrows between them, strokes and pictures across", () => {
		const pasted = readPaste({ html: "", text: copy })
		expect(pasted).toMatchObject({ _tag: "Layers", outside: true, source: "a whiteboard" })
		const shapes = pasted?._tag === "Layers" ? pasted.shapes : []
		const by = (kind: string) => shapes.find((s) => s.kind === kind)!
		expect(shapes.map((s) => s.kind)).toEqual(["rect", "text", "diamond", "arrow", "draw", "image"])
		expect(by("rect")).toMatchObject({ x: 10, y: 20, w: 200, h: 100, fills: [{ color: "#FFEC99" }], fillStyle: "hachure", strokes: [{ color: "#1E1E1E" }], strokeWidth: 2, dash: "dashed", radius: 25 })
		expect(by("text")).toMatchObject({ parent: by("rect").id, name: "Label", text: "Sign up", fills: [{ color: "#1971C2" }], font: { size: 20, align: "center" } })
		expect(by("diamond")).toMatchObject({ rotation: 90, opacity: 0.6, fills: [] })
		expect(by("arrow")).toMatchObject({ from: { x: 210, y: 70, shape: by("rect").id }, to: { x: 400, y: 80, shape: by("diamond").id }, startHead: "none", endHead: "triangle", route: "straight" })
		expect(by("draw")).toMatchObject({ x: 0, y: 300, w: 30, h: 10, points: [[0, 0], [10, 10], [30, 5]] })
		expect(by("image")).toMatchObject({ src: "data:image/png;base64,AA", w: 64, h: 64 })
	})

	it("leaves other JSON alone", () => {
		expect(readPaste({ html: "", text: "{\"type\":\"note\",\"elements\":[]}" })).toEqual({ _tag: "Text", text: "{\"type\":\"note\",\"elements\":[]}" })
		expect(readPaste({ html: "", text: "{\"type\":\"board/clipboard\",\"elements\":[]}" })?._tag).toBe("Text")
	})
})
