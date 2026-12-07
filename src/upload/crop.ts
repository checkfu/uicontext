import { Schema } from "effect"

// The arithmetic behind Image Crop, as pure functions over source pixels. A crop area always has
// the frame's aspect, stays inside the image, and is never smaller than the image at `maxZoom`.
// Zoom 1 is the largest area that fits ("cover"); zoom 2 shows half as much.

/** The part of the image to keep, in the image's own pixels. */
export const CropArea = /* @__PURE__ */ Schema.Struct({ x: Schema.Number, y: Schema.Number, width: Schema.Number, height: Schema.Number })
export type CropArea = typeof CropArea.Type

export interface Size {
	readonly width: number
	readonly height: number
}

/** The largest area of `aspect` (width ÷ height) that fits the image, centered. */
export const coverArea = (image: Size, aspect: number): CropArea => {
	const width = Math.min(image.width, image.height * aspect)
	const height = width / aspect
	return { x: (image.width - width) / 2, y: (image.height - height) / 2, width, height }
}

/** How far in an area is: 1 at cover, `maxZoom` at its closest. */
export const zoomOf = (image: Size, aspect: number, area: CropArea) => coverArea(image, aspect).width / Math.max(1e-9, area.width)

/** The area with the frame's aspect, its size within cover and `maxZoom`, moved back inside the image. */
export const clampArea = (image: Size, aspect: number, area: CropArea, maxZoom: number): CropArea => {
	const cover = coverArea(image, aspect)
	const width = Math.min(cover.width, Math.max(cover.width / Math.max(1, maxZoom), area.width))
	const height = width / aspect
	// keep the area's center where it was when its size changed
	const cx = area.x + area.width / 2
	const cy = area.y + area.height / 2
	const x = Math.min(image.width - width, Math.max(0, cx - width / 2))
	const y = Math.min(image.height - height, Math.max(0, cy - height / 2))
	return { x, y, width, height }
}

/** The image moved by a fraction of the frame: dragging it right shows more of its left side. */
export const panArea = (image: Size, aspect: number, area: CropArea, dx: number, dy: number, maxZoom: number): CropArea =>
	clampArea(image, aspect, { ...area, x: area.x - dx * area.width, y: area.y - dy * area.height }, maxZoom)

/**
 * Zoomed by `factor` (above 1 is closer) around a point of the frame (`ax`, `ay` from 0 to 1): the
 * part of the image under that point stays under it.
 */
export const zoomArea = (image: Size, aspect: number, area: CropArea, factor: number, ax: number, ay: number, maxZoom: number): CropArea => {
	const cover = coverArea(image, aspect)
	const width = Math.min(cover.width, Math.max(cover.width / Math.max(1, maxZoom), area.width / factor))
	const height = width / aspect
	const px = area.x + ax * area.width
	const py = area.y + ay * area.height
	const x = Math.min(image.width - width, Math.max(0, px - ax * width))
	const y = Math.min(image.height - height, Math.max(0, py - ay * height))
	return { x, y, width, height }
}

/** At `zoom` exactly, around the frame's center. */
export const areaAtZoom = (image: Size, aspect: number, area: CropArea, zoom: number, maxZoom: number): CropArea =>
	zoomArea(image, aspect, area, zoomOf(image, aspect, area) === 0 ? 1 : zoom / zoomOf(image, aspect, area), 0.5, 0.5, maxZoom)

/** Whole pixels, for a server: rounded, and still inside the image. */
export const roundArea = (image: Size, area: CropArea): CropArea => {
	const width = Math.max(1, Math.min(image.width, Math.round(area.width)))
	const height = Math.max(1, Math.min(image.height, Math.round(area.height)))
	return {
		x: Math.min(image.width - width, Math.max(0, Math.round(area.x))),
		y: Math.min(image.height - height, Math.max(0, Math.round(area.y))),
		width,
		height,
	}
}

/** Where the image sits in the frame, as percentages of the frame, for CSS. */
export const placement = (image: Size, area: CropArea) => ({
	width: (image.width / area.width) * 100,
	height: (image.height / area.height) * 100,
	left: (-area.x / area.width) * 100,
	top: (-area.y / area.height) * 100,
})
