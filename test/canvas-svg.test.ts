import { describe, expect, it } from "vitest"
import { readPaste } from "../src/canvas/Clipboard.ts"
import { hitsOutlines, outlinesOf, pathData } from "../src/canvas/Path.ts"
import { sceneToSvg } from "../src/canvas/Export.ts"
import { besidePage, isSvg, parsePathData, svgToShapes } from "../src/canvas/Svg.ts"

// a stroked icon as an icon set copies it: styles on the root, a viewBox scaled up
const icon = `<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
	<title>Bell</title>
	<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
	<path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
</svg>`

describe("SVG as layers", () => {
	it("knows SVG text from other text", () => {
		expect(isSvg(icon)).toBe(true)
		expect(isSvg(`<?xml version="1.0"?>\n<!-- made by hand -->\n<svg></svg>`)).toBe(true)
		expect(isSvg("<div><svg></svg></div>")).toBe(false)
		expect(isSvg("Morning run")).toBe(false)
	})

	it("comes in as a frame its size holding vector paths, scaled from the viewBox, with the root's stroke", () => {
		const shapes = svgToShapes(icon)!
		expect(shapes[0]).toMatchObject({ kind: "frame", name: "Bell", w: 48, h: 48, parent: null })
		const paths = shapes.filter((s) => s.kind === "path")
		expect(paths).toHaveLength(2)
		expect(paths.every((p) => p.parent === shapes[0]!.id && p.fills?.length === 0 && p.strokes?.[0]?.color === "#000000" && p.strokeWidth === 4)).toBe(true)
		// the bell sits inside the frame, at twice the viewBox's size
		const bell = paths[0]!
		expect(bell.x).toBeCloseTo(6, 0)
		expect(bell.x + bell.w).toBeCloseTo(42, 0)
	})

	it("keeps rectangles, circles and text plain, with their colors, corners and opacity", () => {
		const shapes = svgToShapes(`<svg width="200" height="100">
			<rect id="card-bg" x="10" y="10" width="180" height="80" rx="12" fill="#3355ff" fill-opacity=".5"/>
			<g transform="translate(20 0)" opacity="0.5"><circle cx="30" cy="50" r="10" style="fill: rgb(255, 0, 0)"/><text x="60" y="55" font-size="14" font-weight="bold">Hello</text></g>
		</svg>`)!
		expect(shapes.find((s) => s.kind === "rect")).toMatchObject({ name: "card bg", x: 10, y: 10, w: 180, h: 80, radius: 12, fills: [{ color: "#3355FF", opacity: 0.5 }] })
		const group = shapes.find((s) => s.kind === "group")!
		expect(shapes.find((s) => s.kind === "ellipse")).toMatchObject({ parent: group.id, x: 40, y: 40, w: 20, h: 20, opacity: 0.5, fills: [{ color: "#FF0000" }] })
		expect(shapes.find((s) => s.kind === "text")).toMatchObject({ text: "Hello", x: 80, font: { size: 14, weight: 700 } })
	})

	it("reads class rules and linear gradients", () => {
		const shapes = svgToShapes(`<svg viewBox="0 0 10 10"><defs><style>.a{fill:#00ff00}</style>
			<linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff"/><stop offset="100%" stop-color="#000"/></linearGradient></defs>
			<rect class="a" width="5" height="5"/><rect x="5" width="5" height="5" fill="url(#g)"/></svg>`)!
		const [a, b] = shapes.filter((s) => s.kind === "rect")
		expect(a!.fills?.[0]?.color).toBe("#00FF00")
		expect(b!.fills?.[0]?.gradient).toEqual({ angle: 180, stops: [{ color: "#FFFFFF", at: 0 }, { color: "#000000", at: 1 }] })
	})

	it("reads every path command, arcs with flags run together and a closing node merged into the first", () => {
		const [square] = parsePathData("M0 0h10v10H0z")
		expect(square).toMatchObject({ closed: true, nodes: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }] })
		const [arc] = parsePathData("M0 0a5 5 0 105 5")
		expect(arc!.nodes.at(-1)).toMatchObject({ x: 5, y: 5 })
		const [quad] = parsePathData("M0 0Q5 10 10 0T20 0")
		expect(pathData({ nodes: quad!.nodes, closed: false })).toMatch(/^M0 0 C/u)
		expect(parsePathData("M0 0 L10 0 M20 20 L30 30")).toHaveLength(2)
	})

	it("keeps a path's holes: one layer with every outline and its fill rule", () => {
		// a ring: an outer square and an inner one, cut by even-odd
		const [, ring] = svgToShapes(`<svg width="20" height="20"><path fill-rule="evenodd" fill="#000" d="M0 0h20v20H0z M5 5h10v10H5z"/></svg>`)!
		expect(ring).toMatchObject({ kind: "path", x: 0, y: 0, w: 20, h: 20, fillRule: "evenodd" })
		expect(outlinesOf(ring!)).toHaveLength(2)
		const at = (x: number, y: number) => hitsOutlines(outlinesOf(ring!), { x, y }, 0.5, true, ring!.fillRule)
		expect(at(2, 10)).toBe(true)
		expect(at(10, 10)).toBe(false)
		// the export draws it with its rule, so the hole stays a hole
		expect(sceneToSvg([ring!], { sketch: false, look: "design", background: null, padding: 0 })!.svg).toMatch(/d="M0 0 [^"]*M5 5[^"]*" fill="[^"]+" fill-rule="evenodd"/u)
		// nonzero: an inner outline drawn against the outer one cuts a hole too, one drawn with it fills
		const [, against] = svgToShapes(`<svg width="20" height="20"><path d="M0 0h20v20H0z M5 5v10h10V5z"/></svg>`)!
		expect(against!.fillRule).toBeUndefined()
		expect(hitsOutlines(outlinesOf(against!), { x: 10, y: 10 }, 0.5, true)).toBe(false)
		const [, along] = svgToShapes(`<svg width="20" height="20"><path d="M0 0h20v20H0z M5 5h10v10H5z"/></svg>`)!
		expect(hitsOutlines(outlinesOf(along!), { x: 10, y: 10 }, 0.5, true)).toBe(true)
	})

	it("is what a paste of SVG text holds", () => {
		const pasted = readPaste({ html: "", text: icon })
		expect(pasted?._tag).toBe("Layers")
		expect(pasted?._tag === "Layers" && pasted.outside).toBe(true)
		expect(svgToShapes("<svg></svg>")).toBe(null)
	})

	it("finds the SVG another app puts in its HTML or as an SVG file, named after the file when untitled", () => {
		const html = `<meta charset="utf-8"><div class="figure"><svg width="10" height="10"><rect width="10" height="10" fill="red"/></svg></div>`
		const fromHtml = readPaste({ html, text: "" })
		expect(fromHtml?._tag === "Layers" && fromHtml.shapes.map((s) => s.kind)).toEqual(["frame", "rect"])
		const fromFile = readPaste({ html: "", text: "", svg: `<svg width="4" height="4"><circle cx="2" cy="2" r="2"/></svg>`, name: "dot" })
		expect(fromFile?._tag === "Layers" && fromFile.shapes[0]!.name).toBe("dot")
		// the layers a canvas copied win over the picture it put beside them
		const ours = readPaste({ html: `<div data-canvas-layers="{&quot;type&quot;:&quot;canvas/layers&quot;,&quot;shapes&quot;:[{&quot;id&quot;:&quot;a&quot;,&quot;kind&quot;:&quot;rect&quot;,&quot;name&quot;:&quot;A&quot;,&quot;x&quot;:0,&quot;y&quot;:0,&quot;w&quot;:1,&quot;h&quot;:1}]}">${html}</div>`, text: "" })
		expect(ours?._tag === "Layers" && ours.outside).toBe(undefined)
	})
})

describe("an SVG pasted with no view to center on", () => {
	it("goes to the right of the page's layers, level with their top", () => {
		const page = [{ id: "a", kind: "frame" as const, name: "A", x: 0, y: 40, w: 390, h: 844 }, { id: "b", kind: "rect" as const, name: "B", parent: "a", x: 900, y: 0, w: 10, h: 10 }]
		const placed = besidePage(svgToShapes(icon)!, page)
		expect(placed[0]).toMatchObject({ x: 510, y: 40 })
		expect(placed[1]!.x - placed[0]!.x).toBe(svgToShapes(icon)![1]!.x)
	})
})
