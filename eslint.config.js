import babelParser from "@babel/eslint-parser"
import comments from "@eslint-community/eslint-plugin-eslint-comments"
import stylex from "@stylexjs/eslint-plugin"

// templates conformed to the shared language; each joins the template lints below once it is clean
const CONFORMED = ["agent-studio", "issue-tracker", "email", "tables", "whiteboard", "bot-console", "team-chat", "design-tool", "doc-workspace", "automation-builder", "scheduling", "analytics", "saas-dashboard", "ai-chat", "work", "shop"]

// Lints StyleX usage only: shorthands StyleX can't split safely, styles nothing uses, and what a
// `.stylex.ts` file may export. Formatting and general code rules are left to review.
//
// `valid-styles` stays off: it lags the compiler on newer CSS this kit relies on (`@starting-style`,
// `:popover-open`, `transitionBehavior`, `positionTryFallbacks`, vendor meter parts) and on
// computed keys nested in conditions, so it reports many false positives.

const FINE_HOVER = "@media \\(hover: hover\\) and \\(pointer: fine\\)"

const gridPlacement = {
	// StyleX types grid placement as strings; `gridColumn: 2` compiles, then fails the typecheck
	selector: "Property[key.name=/^grid(Column|Row|Area)(Start|End)?$/] > :matches(Literal[raw=/^\\d/], UnaryExpression[operator='-'])",
	message: "Write grid placement as a string, such as \"2\" or \"-1\".",
}

// Interface motion starts fast and settles: an ease-in start makes a response feel late.
const EASE_IN = {
	selector: "Property[key.name=/^(transition|transitionTimingFunction|animation|animationTimingFunction)$/] Literal[value=/(^|[^-])ease-in($|[^-])/]",
	message: "Use an ease-out curve (or ease-in-out for movement on screen); ease-in makes the interface feel slow to respond.",
}

// Weights come from the theme, so one that sets its own (midnight's 510 and 590) reaches every piece.
// the same on Native: a weight from the theme (t.weight.regular, medium, semibold, bold)
const NATIVE_WEIGHT = {
	selector: "Property[key.name='fontWeight'] > Literal[value=/^[1-9]00$/]",
	message: "Use the theme's weights: t.weight.regular, medium, semibold or bold.",
}
const FONT_WEIGHT = {
	selector: "CallExpression[callee.object.name='stylex'][callee.property.name=/^(create|keyframes)$/] Property[key.name='fontWeight'] Literal[raw=/^\\d/]",
	message: "Use the theme's weights: weight.regular, medium, semibold or bold from tokens.stylex.ts.",
}

// A style string beside sx(…) replaces the style attribute sx sets for dynamic styles, and skips the
// tokens and conditions. Write the value as a StyleX dynamic style: `(width: string) => ({ width })`.
const INLINE_STYLE = {
	selector: "CallExpression[callee.property.name='attrs'] > ObjectExpression > Property[key.name='style']:matches([value.type='TemplateLiteral'], [value.type='Literal'], [value.type='CallExpression'][value.callee.property.name='join']), CallExpression[callee.property.name='attr'][arguments.0.value='style']",
	message: "Use a StyleX style or dynamic style in sx(…), not a style string.",
}

// The dimmed page behind a modal comes from the theme, so every modal, sheet and drawer dims alike.
const SCRIM = {
	selector: "CallExpression[callee.object.name='stylex'][callee.property.name='create'] :matches(Property[key.value='::backdrop'], Property[key.name=/^(scrim|backdrop|frameBackdrop)$/]) Property[key.name='backgroundColor'] Literal[value=/^(rgb|#|black)/]",
	message: "Dim the page behind a modal with color.scrim.",
}

// Forced colors (Windows high contrast) drop box shadows and backgrounds and flatten border colors, so
// a focus ring drawn with them vanishes. Beside such a ring, keep a transparent outline the mode can
// paint: `outline: { default: "none", ":focus-visible": "2px solid transparent" }`.
const FOCUS_RING = {
	selector: "CallExpression[callee.object.name='stylex'][callee.property.name='create'] > ObjectExpression > Property > ObjectExpression:has(Property[key.name='outline'] > Literal[value='none']):has(Property[key.name=/^(boxShadow|borderColor|backgroundColor)$/] Property[key.value=/^:focus(-visible|-within)?$/])",
	message: "This focus ring disappears in forced colors. Replace outline \"none\" with { default: \"none\", \":focus-visible\": \"2px solid transparent\" }.",
}

// A focus ring's width comes from the theme (stroke.focus), so a theme can draw it thicker or finer.
const FOCUS_WIDTH = {
	selector: "TemplateLiteral:has(> MemberExpression[object.name='color'][property.name='focusRing']) > TemplateElement[value.raw=/\\d(\\.\\d+)?px solid $/]",
	message: "Draw the focus ring `${stroke.focus} solid ${color.focusRing}`, so the theme sets its width.",
}

// The gap between a focus ring and its control comes from the theme (stroke.focusGap); inside a row
// or cell, `calc(-1 * ${stroke.focusGap})` draws it inward.
const FOCUS_GAP = {
	selector: "Property[key.name='outlineOffset'] Literal[raw=/^[\"']?-?(\\d*\\.)?\\d*[1-9]\\d*(px)?[\"']?$/]",
	message: "Use stroke.focusGap for a focus ring's offset, or `calc(-1 * ${stroke.focusGap})` to draw it inward.",
}

// Focus on a field is the shared ring (`${stroke.focus} solid ${color.focusRing}` at offset 0, on its
// border), not a wide soft glow, so a focused field reads the same as every other focused control.
const FOCUS_HALO = {
	selector: "Property[key.name='boxShadow'] Property[key.value=/focus/] TemplateLiteral:has(> MemberExpression[object.name='tint'])",
	message: "Show focus with the shared outline: outline `${stroke.focus} solid ${color.focusRing}`, outlineOffset 0, not a glow.",
}

// A disabled control fades to the theme's state.disabled, so every disabled thing looks alike.
const DISABLED = [
	"Property[key.value=/disabled/] > ObjectExpression > Property[key.name='opacity'] > Literal[raw=/^0?\\.\\d+$/]",
	"Property[key.name='opacity'] > ObjectExpression > Property[key.value=/disabled/] > Literal[raw=/^0?\\.\\d+$/]",
	"Property[key.name=/[Dd]isabled/] > ObjectExpression > Property[key.name='opacity'] > Literal[raw=/^0?\\.\\d+$/]",
].map((selector) => ({ selector, message: "Fade a disabled control to state.disabled (t.state.disabled on Native)." }))

// The place an item leaves while it's dragged fades to state.dragged (t.state.dragged on Native).
const DRAGGED = {
	selector: "Property[key.name=/[Dd]rag|[Mm]oving/] > ObjectExpression > Property[key.name='opacity'] > Literal",
	message: "Fade the place a dragged item leaves to state.dragged (t.state.dragged on Native).",
}

// A loop runs at one of the theme's loop speeds (motion.spin, pulse, blink, sweep), or a multiple of one.
const LOOP_SPEED = {
	selector: "ObjectExpression:has(> Property[key.name='animationIterationCount'] > Literal[value='infinite']) > Property[key.name='animationDuration'] Literal[value=/^\\d*\\.?\\d+m?s$/]",
	message: "Run a loop at motion.spin, motion.pulse, motion.blink or motion.sweep (or a calc() multiple), so the theme sets its pace.",
}

// StyleX puts container queries of one property in the stylesheet in no set order, unlike media queries,
// which it orders for us. Where two of them match at one width, the narrower layout can win on a wide
// container, and each property picks its own winner. So the ranges of one value never overlap:
// "(min-width: 280px) and (max-width: 559.98px)" beside "(min-width: 560px)".
const containerRanges = {
	meta: { type: "problem", schema: [] },
	create(context) {
		// conditions kept in a const, or in a const object: `narrow`, `at.two`
		const strings = new Map()
		const text = (v) => {
			const value = v?.type === "TSAsExpression" ? v.expression : v
			return value?.type === "Literal" ? value.value : value?.type === "TemplateLiteral" && value.expressions.length === 0 ? value.quasis[0].value.cooked : undefined
		}
		const conditionOf = (key, computed) => (!computed ? key.value : key.type === "MemberExpression" ? strings.get(`${key.object.name}.${key.property.name}`) : strings.get(key.name) ?? text(key))
		const pixels = (n, unit) => Number(n) * (unit === "px" ? 1 : 16)
		const widths = (condition) => {
			const match = /^@container ([\w-]+ )?(\(.*)$/u.exec(condition)
			if (match === null) return undefined
			const min = /\(min-width: ([\d.]+)(px|rem)\)/u.exec(match[2])
			const max = /\(max-width: ([\d.]+)(px|rem)\)/u.exec(match[2])
			return min === null && max === null ? undefined : { name: match[1] ?? "", min: min === null ? 0 : pixels(min[1], min[2]), max: max === null ? Infinity : pixels(max[1], max[2]) }
		}
		return {
			VariableDeclarator(node) {
				const init = node.init?.type === "TSAsExpression" ? node.init.expression : node.init
				const own = text(init)
				if (typeof own === "string") strings.set(node.id.name, own)
				if (init?.type === "ObjectExpression") for (const p of init.properties) if (p.type === "Property" && typeof text(p.value) === "string") strings.set(`${node.id.name}.${p.key.name}`, text(p.value))
			},
			"CallExpression[callee.object.name='stylex'][callee.property.name='create'] ObjectExpression"(node) {
				const seen = []
				for (const p of node.properties) {
					const condition = p.type === "Property" ? conditionOf(p.key, p.computed) : undefined
					const range = typeof condition === "string" ? widths(condition) : undefined
					if (range === undefined) continue
					if (seen.some((other) => other.name === range.name && range.min <= other.max && other.min <= range.max)) context.report({ node: p, message: "Two container queries of one value match at the same width, and StyleX sets no order between them. Bound the narrower one: \"(min-width: 280px) and (max-width: 559.98px)\"." })
					seen.push(range)
				}
			},
		}
	},
}

// The length a literal fixes in px: a number, or "12px".
const pxOf = (v) => {
	if (v.type === "Literal" && typeof v.value === "number") return v.value
	if (v.type === "Literal" && typeof v.value === "string") {
		const m = /^(\d+(?:\.\d+)?)px$/u.exec(v.value)
		return m === null ? undefined : Number(m[1])
	}
	return undefined
}

// A line height is the theme's for what the text is (leading.solid, title, label, body, prose; on
// Native lineOf(t, role, size)). One line is not type but centering: a line as tall as its own
// element's height or min-height in the same style (a badge, a count, a grid cell) only stands the text
// in the middle of a box that size.
const leadingRole = {
	meta: { type: "problem", schema: [{ type: "object", properties: { native: { type: "boolean" } }, additionalProperties: false }] },
	create(context) {
		// Native styles are plain objects inside themed((t) => ...), where a line height is a number
		const native = context.options[0]?.native === true
		// the line's own length: "12px" on the web, where a bare number is a multiple of the text's size
		const linePx = (v) => (native || typeof v.value === "string" ? pxOf(v) : undefined)
		return {
			[native ? "Property[key.name='lineHeight']" : "CallExpression[callee.object.name='stylex'][callee.property.name='create'] Property[key.name='lineHeight']"](node) {
				const value = node.value
				if (value.type !== "Literal") return
				// a number other than 0, and on the web "12px"
				const literal = /^(\d*\.)?\d+$/u.test(value.raw) && value.raw !== "0"
				if (!(literal || (!native && typeof value.value === "string" && /^\d*\.?\d+px$/u.test(value.value)))) return
				const line = linePx(value)
				// the style the line sits in: the object its own property is a member of
				const style = node.parent
				if (line !== undefined && style.type === "ObjectExpression" && style.properties.some((p) => p.type === "Property" && /^(height|blockSize|minHeight|minBlockSize)$/u.test(p.key.name ?? "") && pxOf(p.value) === line)) return
				context.report({ node: value, message: native ? "Set lineHeight with lineOf(t, role, size) (solid, title, label, body, prose), so the theme sets it." : "Set lineHeight from leading.* (solid, title, label, body, prose), so the theme sets it." })
			},
		}
	},
}

// Letter-spacing comes from the theme's tracking roles, like line heights.
const TRACKING = {
	selector: "CallExpression[callee.object.name='stylex'][callee.property.name='create'] Property[key.name='letterSpacing'] Literal:matches([value=/^-?\\d*\\.?\\d+(em|px|rem)$/], [raw=/^-?(\\d*\\.)?\\d+$/]):not([raw='0'])",
	message: "Set letterSpacing from tracking.* (display, title, label, caps), so the theme sets it.",
}

// Native reads tracking in points from the theme: trackOf(t, role, size).
const NATIVE_TRACKING = {
	selector: "Property[key.name='letterSpacing'] > :matches(Literal[raw=/^(\\d*\\.)?\\d+$/]:not([raw='0']), UnaryExpression[operator='-'][argument.type='Literal'])",
	message: "Set letterSpacing with trackOf(t, role, size) (display, title, label, caps), so the theme sets it.",
}

// A pressed icon, link or text button dims to the theme's state.pressed on a phone.
const NATIVE_PRESSED = {
	selector: ":matches(Property[key.name=/[Pp]ress|[Hh]eld/] > ObjectExpression, CallExpression[callee.name='pressFeedback'] > ObjectExpression) > Property[key.name='opacity'] > Literal",
	message: "Dim a pressed element with t.state.pressed, so the theme sets it.",
}

// Text hidden for screen readers comes from one style, visuallyHidden in src/Sx.ts: that style is the
// one place that may hide text this way.
const hiddenText = {
	meta: { type: "problem", schema: [] },
	create(context) {
		if (context.filename.endsWith("src/Sx.ts")) return {}
		return {
			"CallExpression[callee.object.name='stylex'][callee.property.name='create'] Property[key.name='clipPath'] > Literal[value='inset(50%)']"(node) {
				context.report({ node, message: "Use visuallyHidden from src/Sx.ts to hide text from sight but not from screen readers." })
			},
		}
	},
}

// The status colors turn light in dark mode, so white text on them fails contrast there. Text on a
// status fill is color.accentFg, as on a danger button or badge.
const ON_FILL = {
	selector: "CallExpression[callee.object.name='stylex'][callee.property.name='create'] > ObjectExpression > Property > ObjectExpression:has(Property[key.name='color'] > Literal[value=/^(white|#fff|#ffffff)$/i]):has(Property[key.name='backgroundColor'] > MemberExpression[object.name='color'][property.name=/^(danger|warning|caution|success|info|done|agent|brand|accent)$/], Property[key.name='backgroundColor'] > ObjectExpression Property > MemberExpression[object.name='color'][property.name=/^(danger|warning|caution|success|info|done|agent|brand|accent)$/])",
	message: "Write text on a status fill in color.accentFg: these colors turn light in dark mode.",
}

// What makes a page feel like a website on a phone, where it can be caught from the source.
const mobile = [{
	// a tap applies :hover and leaves it stuck until the next tap elsewhere (a gate kept in a const is
	// recognized by its name: HOVER, hover or fine)
	selector: `Property:matches([key.value=/:hover/], [key.type='CallExpression'][key.arguments.0.value=/:hover/]):not(Property[key.value=/^${FINE_HOVER}$/] *, Property[computed=true][key.name=/^(HOVER|hover|fine)$/] *):not(:has(Property[key.value=/^${FINE_HOVER}$/]))`,
	message: "Gate hover to fine pointers, or a tap leaves it stuck on touch screens: \":hover\": { default: null, \"@media (hover: hover) and (pointer: fine)\": value }.",
}, {
	// only "@media (hover: hover) and (pointer: fine)" rules out touch screens that report hover
	selector: "Property[key.value=/^@media \\(hover: hover\\)$/]",
	message: "Write \"@media (hover: hover) and (pointer: fine)\": some touch screens report hover with a coarse pointer.",
}, {
	// on a phone 100vh is the height with the browser's bars hidden, so it runs under them
	selector: ":matches(Literal[value=/(^|[^\\w.-])\\d*\\.?\\d+vh\\b/], TemplateElement[value.raw=/(^|[^\\w.-])\\d*\\.?\\d+vh\\b/])",
	message: "Use dvh for app frames and popups, which track the visible height, or svh for spacing that shouldn't shift as the browser's bars move.",
}, {
	// a pane that scrolls on its own hands the rest of a swipe to the page, which bounces or refreshes
	selector: "CallExpression[callee.object.name='stylex'][callee.property.name='create'] Property[key.name=/^overflow(Y|Block)?$/]:has(Literal[value=/^(auto|scroll)$/]):not(ObjectExpression:has(Property[key.name=/^overscrollBehavior/]) > Property)",
	message: "Give a scrolling pane overscrollBehavior: \"contain\", so a swipe past its end doesn't move or refresh the page behind it.",
}, {
	// disabling zoom fails people who need it; the zoom it hides comes from inputs under 16px
	selector: "Literal[value=/user-scalable\\s*=\\s*no|maximum-scale/]",
	message: "Don't disable zoom. Give inputs 16px text on touch screens instead, which stops the zoom on focus.",
}, {
	// a non-passive touch listener holds every scroll for script; CSS says the same without the cost
	selector: "CallExpression[callee.property.name=/^(addEventListener|on)$/][arguments.0.value=/^touch(start|move)$/]",
	message: "Use touch-action or overscroll-behavior to keep the browser from scrolling, not a touch listener that calls preventDefault.",
}, {
	// a laptop with a touch screen has both; ask the media query what the pointer can do
	selector: ":matches(BinaryExpression[operator='in'][left.value='ontouchstart'], MemberExpression[property.name='maxTouchPoints'])",
	message: "Gate by capability with matchMedia(\"(hover: hover) and (pointer: fine)\") or \"(pointer: coarse)\", not by touch support.",
}]

const isTouchSafeSize = (node) => {
	if (node === null || node === undefined) return false
	if (node.type === "Literal") {
		if (typeof node.value === "number") return node.value === 0 || node.value >= 16
		const m = /^(\d*\.?\d+)(px|rem|em)$/u.exec(String(node.value))
		return m !== null && (m[2] === "px" ? Number(m[1]) >= 16 : Number(m[1]) >= 1)
	}
	return node.type === "MemberExpression" && node.object.name === "font" && /^(lg|xl|xxl)$/u.test(node.property.name)
}

// iOS zooms the page into any focused field whose text is under 16px, and doesn't zoom back out.
// Checks the styles of this file that a field applies (`h.input`, `h.textarea`, `h.select`, or the
// Input, Select and Textarea view functions): a smaller fontSize needs a "@media (pointer: coarse)"
// value of 16px or more. A field with no fontSize of its own gets 16px from the base stylesheet's
// reset. A rule of its own: a field and its styles sit far apart, which a selector can't follow.
const inputFontSize = {
	meta: { type: "problem", schema: [] },
	create(context) {
		const styles = new Map()
		const fields = []
		// string consts used as condition keys, such as `const coarse = "@media (pointer: coarse)"`
		const strings = new Map()
		const keyOf = (p) => (p.computed ? strings.get(p.key.name) : p.key.value) ?? ""
		return {
			VariableDeclarator(node) {
				const init = node.init
				if (node.id.type === "Identifier" && init?.type === "Literal" && typeof init.value === "string") strings.set(node.id.name, init.value)
				if (node.id.type === "Identifier" && init?.type === "CallExpression" && init.callee.type === "MemberExpression"
					&& init.callee.object.name === "stylex" && init.callee.property.name === "create" && init.arguments[0]?.type === "ObjectExpression") {
					styles.set(node.id.name, new Map(init.arguments[0].properties.filter((p) => p.type === "Property").map((p) => [p.key.name ?? p.key.value, p.value])))
				}
			},
			"MemberExpression[object.name='h'][property.name=/^(input|textarea|select)$/], CallExpression[callee.name=/^(Input|Select|Textarea)$/]"(node) {
				let chain = node
				while ((chain.parent.type === "MemberExpression" && chain.parent.object === chain) || (chain.parent.type === "CallExpression" && chain.parent.callee === chain)) chain = chain.parent
				fields.push(chain)
			},
			"Program:exit"() {
				const seen = new Set()
				for (const chain of fields) {
					const refs = []
					let unchecked = false
					const walk = (n) => {
						if (n === null || typeof n !== "object" || typeof n.type !== "string") return
						if (n.type === "Property" && n.key?.name === "type" && n.value.type === "Literal" && /^(checkbox|radio|range|hidden|file|color|submit|button|reset|image)$/u.test(n.value.value)) unchecked = true
						if (n.type === "MemberExpression" && n.object.type === "Identifier" && styles.has(n.object.name) && n.property.type === "Identifier") refs.push(styles.get(n.object.name).get(n.property.name))
						for (const key of Object.keys(n)) {
							if (key === "parent" || key === "loc" || key === "range") continue
							const c = n[key]
							if (Array.isArray(c)) c.forEach(walk)
							else walk(c)
						}
					}
					walk(chain)
					if (unchecked) continue
					for (const style of refs) {
						const size = style?.type === "ObjectExpression" ? style.properties.find((p) => p.type === "Property" && p.key.name === "fontSize") : undefined
						if (size === undefined || seen.has(size)) continue
						seen.add(size)
						const value = size.value
						const conditions = value.type === "ObjectExpression" ? value.properties.filter((p) => p.type === "Property") : []
						const ok = isTouchSafeSize(value) || (value.type === "Literal" && value.value === "inherit")
							|| conditions.some((p) => keyOf(p) === "@media (pointer: coarse)" && isTouchSafeSize(p.value))
							|| (conditions.length > 0 && conditions.every((p) => isTouchSafeSize(p.value) || /\(pointer: fine\)/u.test(keyOf(p))))
						if (!ok) context.report({ node: size, message: "A field's text under 16px makes iOS zoom in on focus. Add \"@media (pointer: coarse)\": \"1rem\" to its fontSize." })
					}
				}
			},
		}
	},
}

// Motion rules: the values live in `motion` tokens (tokens/source.ts), so curves, timing and the
// reduced-motion fallbacks stay one decision.
const MOTION = [{
	// `all` also animates properties nobody meant to move, off the GPU
	selector: "Property[key.name=/^transition(Property)?$/] Literal[value=/(^|[\\s,])all([\\s,]|$)/]",
	message: "Name the properties that move, such as \"opacity, transform\"; `all` animates whatever else changes too.",
}, {
	// nothing in the world appears from nothing; a near-zero start reads as popping out of a hole
	selector: "CallExpression[callee.object.name='stylex'] Literal[value=/(^|[^\\w-])scale\\(\\s*0(\\.[0-8]\\d*)?\\s*[,)]/]",
	message: "Grow from motion.pop (0.96) with a fade, not from scale(0) or anything below 0.9.",
}, {
	// an entrance grows from the theme's scale, so every piece arrives alike and reduced motion keeps it still
	selector: ":matches(CallExpression[callee.object.name='stylex'][callee.property.name='keyframes'], Property[key.value='@starting-style']) :matches(Literal[value=/scale\\(\\s*0\\.9\\d*\\s*\\)/], TemplateElement[value.raw=/scale\\(\\s*0\\.9\\d*\\s*\\)/])",
	message: "Grow from `scale(${motion.pop})`, so the theme sets the entrance and reduced motion keeps it still.",
}, {
	// built-in curves are too weak to feel deliberate; linear and steps() stay for constant motion
	selector: "Property[key.name=/^(transition|animation)TimingFunction$/] Literal[value=/^(ease|ease-out|ease-in-out)$|cubic-bezier/]",
	message: "Use a motion token: motion.easeOut to enter or leave, motion.easeInOut to move on screen, motion.ease for color.",
}, {
	// one-shot UI timing comes from tokens, which keep it under 300ms; loops (spinners, shimmer) state seconds
	selector: ":matches(Property[key.name=/^transitionDuration$/] Literal[value=/[1-9]\\d*(ms|s)\\b|\\.\\d+s\\b/], Property[key.name=/^animationDuration$/] Literal[value=/^[1-9]\\d*ms$/])",
	message: "Use a motion duration token (motion.fast, base, enter, exit, slow, move, drawer); only looping animations state their own seconds.",
}, {
	// layout properties re-run layout and paint every frame; transform and opacity stay on the GPU
	selector: "Property[key.name='transitionProperty'] Literal[value=/(^|[\\s,])(width|height|(min|max)-(width|height)|(inline|block)-size|top|right|bottom|left|inset(-[a-z-]+)?|(margin|padding)(-[a-z-]+)?|grid-template-[a-z]+)([\\s,]|$)/]",
	message: "Animate transform or opacity instead of a layout property; a measured-height disclosure may disable this on its line and say why.",
}, {
	// a literal press scale ignores reduced motion; the token drops to 1 there
	selector: "Property[key.name='transform'] Property[key.value=/^:active/] > Literal[value=/^scale\\(/]",
	message: "Press with `scale(${motion.press})`, so reduced motion keeps the press still.",
}, {
	// the same for the scale property on the web, and a Native pressed transform: one press, from the theme
	selector: ":matches(Property[key.name='scale'] Property[key.value=/^:active/] > Literal[value<1], Property[key.name='transform'] Property[key.name='scale'] > Literal[value<1])",
	message: "Press with motion.press (t.motion.press on Native), so every press is the theme's and reduced motion keeps it still.",
}, {
	// an endless loop (spinner, pulse, caret) keeps moving for someone who asked the page to hold still
	selector: "ObjectExpression:has(> Property[key.name='animationIterationCount'][value.value='infinite']):not(:has(> Property[key.name='animationDuration'][value.type='ObjectExpression'])) > Property[key.name='animationName']:not([value.type='ObjectExpression'])",
	message: "Give an endless animation a reduced-motion fallback: animationName: { default: spin, \"@media (prefers-reduced-motion: reduce)\": \"none\" }, or a slower animationDuration there.",
}, {
	// smooth scrolling is motion too
	selector: "Property[key.name='behavior'][value.value='smooth']",
	message: "Scroll smoothly only without reduced motion: behavior: matchMedia(\"(prefers-reduced-motion: reduce)\").matches ? \"auto\" : \"smooth\".",
}]

// A radio group of buttons is a Tab stop per option with no arrow keys, unless it manages focus itself.
const RADIO = {
	selector: "ObjectExpression:has(> Property[key.name='role'][value.value='radio']):not(:has(> Property[key.name='tabindex']))",
	message: "Use real radios (SwatchPicker, Rating, SegmentedControl, or <input type=\"radio\"> in a label): one Tab stop, and the arrow keys move and choose.",
}

// `init`, `update` and `view` stay pure, so a replay, a test and time travel get the same answer each
// time. The clock, chance, the network and storage are read in a Command, which reports back in a message.
// Only what is written inside the three is seen: a helper they call is not.
const PURE = "Property[key.name=/^(view|init|update)$/]"
const IO = [{
	selector: `${PURE} :matches(CallExpression[callee.object.name='Date'][callee.property.name='now'], NewExpression[callee.name='Date'][arguments.length=0])`,
	message: "Don't read the clock in init, update or view: keep `now` in the model from a clock Subscription, take it as a prop, or read Clock in a Command.",
}, {
	selector: `${PURE} CallExpression:matches([callee.object.name='Math'][callee.property.name='random'], [callee.object.name='crypto'][callee.property.name=/^(randomUUID|getRandomValues)$/])`,
	message: "Don't draw a random value in init, update or view: make it in a Command (Ids for an id, Random for a number) and take it from its message.",
}, {
	selector: `${PURE} CallExpression:matches([callee.name='fetch'], [callee.object.name=/^(window|globalThis)$/][callee.property.name='fetch'])`,
	message: "Don't fetch in init, update or view: load with a Query, or write with a Command.",
}, {
	selector: `${PURE} MemberExpression:matches([object.name=/^(localStorage|sessionStorage)$/], [object.name=/^(window|globalThis)$/][property.name=/^(localStorage|sessionStorage)$/])`,
	message: "Don't touch storage in init, update or view: read and write it in a Command.",
}]

// Components that name sides by reading direction hold in right-to-left languages. Where a physical
// side is meant (a chart's x axis, canvas coordinates), disable the rule on that line and say why.
// Native styles name sides the same way: React Native flips start and end in right-to-left text.
const NATIVE_SIDES = {
	selector: "CallExpression[callee.name='themed'] Property[key.name=/^(left|right|(margin|padding)(Left|Right)|border(Left|Right)(Width|Color)?|border(Top|Bottom)(Left|Right)Radius)$/]",
	message: "Name the side by reading direction: start/end, marginStart/End, paddingStart/End, borderStartWidth, borderTopStartRadius and kin.",
}

// The renderer compares a prop by identity, so a new object each render is sent again each render.
const INLINE_STATE = {
	selector: "CallExpression[callee.property.name='prop'][arguments.0.value='accessibilityState'][arguments.1.type='ObjectExpression']",
	message: "Pass accessibilityState through a11yState(...) from src/native/AccessibilityState.ts, so an unchanged state isn't resent on every render.",
}

// A hold means the same wait everywhere: a menu, a drag, a block's handle.
const HOLD = {
	selector: "Property[key.name='delayLongPress'] > Literal",
	message: "Use holdDelay from src/native/Theme.ts, so every hold waits the same.",
}

// Components that name sides by reading direction hold in right-to-left languages. A `left` or `right`
// of exactly 50% is not a side but the middle, which sits the same distance from either edge: named by
// reading direction, it would put the element's other edge there in right-to-left text and move what
// it centers. Where a physical side is meant (a chart's x axis, canvas coordinates), disable the rule
// on that line and say why.
const READING_SIDES = [{
	selector: "CallExpression[callee.object.name='stylex'][callee.property.name=/^(create|positionTry)$/] Property:not(CallExpression > ObjectExpression > Property)[key.name=/^(left|right|(margin|padding|scrollMargin|scrollPadding)(Left|Right)|border(Left|Right)(Width|Style|Color)?|border(Top|Bottom)(Left|Right)Radius)$/]:not([key.name=/^(left|right)$/][value.value='50%'])",
	message: "Name the side by reading direction so the style holds in right-to-left text: insetInlineStart/End, marginInlineStart/End, paddingInlineStart/End, borderInlineStart/End*, borderStartStartRadius and kin.",
}, {
	selector: "CallExpression[callee.object.name='stylex'][callee.property.name='create'] Property[key.name=/^(textAlign|float|clear)$/] :matches(Literal[value=/^(left|right)$/])",
	message: "Use \"start\" or \"end\" (\"inline-start\"/\"inline-end\" for float), so the style holds in right-to-left text.",
}]

// A template reaches only its own elements: a page-wide query finds another component's.
const DOCUMENT_QUERY = {
	selector: "CallExpression[callee.object.name='document'][callee.property.name=/^(querySelector|querySelectorAll|getElementById)$/]",
	message: "Reach an element through Html.ref and HtmlCommand (focus, scroll), or a mount on the component's own node. An entry point that finds its host element may disable this and say why.",
}

// Shape, density and depth come from the theme's roles (tokens/source.ts), so switching the design
// language reshapes every component: corners from `corner`, lift from `elevation`, control and row
// heights from `density`.
// Where a value is the drawing itself (a chart bar, a canvas handle, a phone frame's glass), say so on
// the line before it: `// fixed shape: <why>`.
const CONTROL_KEY = /(button|btn|input|field|select|trigger|control|segment|toggle|tab|option|item|entry|link|action|tool|search|send|clear|remove|close|step|switch|chevron|arrow|more|add|choice|zoom|stepper|picker|combobox|chip)/i
const ROW_KEY = /(row|line)(?!ar|Height)/i
// a drop with blur: `0 4px 12px ...`, not a ring (`0 0 0 1px`) or a hard offset (`2px 2px 0 ...`)
const DROP = /(^|,\s*)(?!inset)-?\d+(\.\d+)?(px)? -?\d+(\.\d+)?(px)? [1-9]\d*(\.\d+)?px/u
const shapeRoles = {
	meta: { type: "problem", schema: [] },
	create(context) {
		const source = context.sourceCode
		// a reason on the line before the value's property, or before the style it sits in
		const fixed = (c) => /fixed shape: \S/u.test(c.value)
		const excused = (node) => {
			for (let n = node; n !== null && n !== undefined; n = n.parent) {
				if (n.type !== "Property") continue
				const line = n.loc.start.line
				if (source.getCommentsBefore(n).some(fixed) || source.getAllComments().some((c) => c.loc.end.line === line - 1 && fixed(c))) return true
			}
			return false
		}
		const coarseKey = (p) => (p.key.type === "Literal" ? /pointer: coarse/u.test(String(p.key.value)) : p.computed && /coarse/iu.test(p.key.name ?? ""))
		const report = (node, message) => { if (!excused(node)) context.report({ node, message }) }
		/** the stylex.create style a node sits in, and whether it's under a coarse-pointer condition */
		const styleOf = (node) => {
			let coarse = false
			let n = node
			while (n.parent !== null && n.parent !== undefined) {
				if (n.type === "Property" && coarseKey(n)) coarse = true
				const call = n.parent.parent
				if (n.type === "Property" && n.parent.type === "ObjectExpression" && call?.type === "CallExpression" && call.callee.type === "MemberExpression"
					&& call.callee.object.name === "stylex" && call.callee.property.name === "create") return { key: n.key.name ?? String(n.key.value), coarse }
				n = n.parent
			}
			return undefined
		}
		const literalPx = (node) => {
			if (node.type === "Literal" && typeof node.value === "number") return node.value
			if (node.type === "Literal" && typeof node.value === "string") {
				const m = /^(\d+(?:\.\d+)?)px$/u.exec(node.value)
				return m === null ? undefined : Number(m[1])
			}
			return undefined
		}
		return {
			"Property[key.name=/Radius$/]"(node) {
				const style = styleOf(node)
				if (style === undefined) return
				const values = node.value.type === "ObjectExpression" ? node.value.properties.filter((p) => p.type === "Property").map((p) => p.value) : [node.value]
				for (const v of values) {
					const px = literalPx(v)
					if (px !== undefined && px > 0) report(v, "Use a corner role (corner.tag, control, card, popover, modal or pill), or calc() from one, so the theme sets the shape.")
				}
			},
			"Property[key.name=/^(height|blockSize|minHeight|minBlockSize)$/]"(node) {
				const style = styleOf(node)
				if (style === undefined || style.coarse) return
				const control = CONTROL_KEY.test(style.key)
				const row = ROW_KEY.test(style.key)
				if (!control && !row) return
				const values = node.value.type === "ObjectExpression"
					? node.value.properties.filter((p) => p.type === "Property" && !coarseKey(p)).map((p) => p.value)
					: [node.value]
				for (const v of values) {
					const px = literalPx(v)
					if (px === undefined) continue
					if (row && px >= 28 && px <= 56) report(v, `A row's height comes from density.row (36px in the default): write \`calc(\${density.row} ${px >= 36 ? "+" : "-"} ${Math.abs(px - 36)}px)\` or density.row, so the theme sets the density.`)
					else if (control && px >= 24 && px <= 44) report(v, `A control's height comes from density.control (32px in the default): write \`calc(\${density.control} ${px >= 32 ? "+" : "-"} ${Math.abs(px - 32)}px)\` or density.control, so the theme sets the density.`)
				}
			},
			"Property[key.name='boxShadow']"(node) {
				if (styleOf(node) === undefined) return
				const texts = []
				const collect = (v) => {
					if (v.type === "Literal" && typeof v.value === "string") texts.push([v, v.value])
					else if (v.type === "TemplateLiteral") texts.push([v, v.quasis.map((q) => q.value.cooked).join("0")])
					else if (v.type === "ObjectExpression") v.properties.forEach((p) => p.type === "Property" && collect(p.value))
				}
				collect(node.value)
				for (const [v, text] of texts) if (DROP.test(text)) report(v, "Use an elevation role for a drop shadow (elevation.control, card, raised, menu or modal), so the theme sets the depth.")
			},
		}
	},
}

// Native corners and spacing come from the theme (t.corner, t.space), as on the web, so a theme
// reshapes Native too. A spacing value off the scale (an optical nudge, an avatar's width) is left
// alone; a drawing says so on the line before: `// fixed shape: <why>`.
const SPACE_STEPS = new Map([[2, "xxs"], [4, "xs"], [6, "sm"], [8, "md"], [12, "lg"], [16, "xl"], [24, "xxl"]])
const nativeShape = {
	meta: { type: "problem", schema: [] },
	create(context) {
		const source = context.sourceCode
		const fixed = (c) => /fixed shape: \S/u.test(c.value)
		const excused = (node) => {
			for (let n = node; n !== null && n !== undefined; n = n.parent) {
				if (n.type !== "Property") continue
				const line = n.loc.start.line
				if (source.getCommentsBefore(n).some(fixed) || source.getAllComments().some((c) => c.loc.end.line === line - 1 && fixed(c))) return true
			}
			return false
		}
		const number = (v) => (v.type === "Literal" && typeof v.value === "number" ? v.value : v.type === "UnaryExpression" && v.operator === "-" && v.argument.type === "Literal" && typeof v.argument.value === "number" ? -v.argument.value : undefined)
		return {
			"Property[key.name=/^border[A-Za-z]*Radius$/]"(node) {
				const r = number(node.value)
				if (r !== undefined && r > 0 && !excused(node)) context.report({ node: node.value, message: "Use a corner role (t.corner.tag, control, card, popover, modal or pill; pill rounds a dot or bar fully), so the theme sets the shape." })
			},
			"Property[key.name=/^(padding|margin|gap|rowGap|columnGap)(Horizontal|Vertical|Top|Bottom|Start|End|Left|Right)?$/]"(node) {
				const v = number(node.value)
				const step = v === undefined ? undefined : SPACE_STEPS.get(Math.abs(v))
				if (step !== undefined && !excused(node)) context.report({ node: node.value, message: `Use the space scale: ${v < 0 ? "-" : ""}t.space.${step}, so the theme sets the spacing.` })
			},
			// a control's or a row's height, as on the web: from the density roles, so roomy and compact reach it
			"Property[key.name=/^(height|minHeight)$/]"(node) {
				const v = number(node.value)
				const style = node.parent.parent?.type === "Property" ? node.parent.parent.key.name ?? String(node.parent.parent.key.value) : ""
				const control = CONTROL_KEY.test(style)
				const row = ROW_KEY.test(style)
				if (v === undefined || excused(node) || !((row && v >= 28 && v <= 56) || (control && v >= 24 && v <= 44))) return
				context.report({ node: node.value, message: "Use a density role (t.density.control, row, listRow, menuRow or chip), or arithmetic on one with t.space, so the theme sets the density." })
			},
		}
	},
}

// Web spacing comes from the space scale too: a literal padding, margin or gap that is a step of it
// (2, 4, 6, 8, 12, 16, 24) reads the token. Optical nudges off the scale (1, 3, 5px) are left alone.
const spaceScale = {
	meta: { type: "problem", fixable: "code", schema: [] },
	create(context) {
		const source = context.sourceCode
		const fixed = (c) => /fixed shape: \S/u.test(c.value)
		const excused = (node) => {
			for (let n = node; n !== null && n !== undefined; n = n.parent) {
				if (n.type !== "Property") continue
				const line = n.loc.start.line
				if (source.getCommentsBefore(n).some(fixed) || source.getAllComments().some((c) => c.loc.end.line === line - 1 && fixed(c))) return true
			}
			return false
		}
		const number = (v) => {
			if (v.type === "Literal" && typeof v.value === "number") return v.value
			if (v.type === "UnaryExpression" && v.operator === "-" && v.argument.type === "Literal" && typeof v.argument.value === "number") return -v.argument.value
			if (v.type === "Literal" && typeof v.value === "string") { const m = /^(-?\d+)px$/u.exec(v.value); return m === null ? undefined : Number(m[1]) }
			return undefined
		}
		const check = (value) => {
			const v = number(value)
			const step = v === undefined ? undefined : SPACE_STEPS.get(Math.abs(v))
			if (step === undefined || excused(value)) return
			context.report({
				node: value,
				message: `Use the space scale: ${v < 0 ? `calc(-1 * \${space.${step}})` : `space.${step}`}, so the theme sets the spacing.`,
				fix: (fixer) => fixer.replaceText(value, v < 0 ? `\`calc(-1 * \${space.${step}})\`` : `space.${step}`),
			})
		}
		return {
			"CallExpression[callee.object.name='stylex'][callee.property.name='create'] Property[key.name=/^(padding|margin|gap|rowGap|columnGap)(Inline|Block)?(Start|End)?$/]"(node) {
				// a style named "gap" is a name, not a value
				if (node.parent.parent.type === "CallExpression") return
				if (node.value.type === "ObjectExpression") node.value.properties.forEach((p) => p.type === "Property" && check(p.value))
				else check(node.value)
			},
		}
	},
}

// Colors come from the theme (color.*, tint.*, status.*, choice.* on the web; t.color.* on Native),
// so a theme recolors everything. A hand-written hex in a style is a color no theme reaches. A color
// that is content (a label a person picked, a drawing's ink, a cover, a QR code's black on white)
// says so on the line before: `// content color: <why>`. A mask's black is only its alpha.
const HEX = /#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})\b/iu
const STYLE_KEY = /^(color|fill|stroke|[a-z]+Color|stop-color)$/u
const noHex = {
	meta: { type: "problem", schema: [] },
	create(context) {
		const source = context.sourceCode
		const native = /\/native\//u.test(context.filename)
		const allowed = (c) => /content color: \S/u.test(c.value)
		const comments = source.getAllComments().filter(allowed)
		const keyOf = (n) => (n.type === "Property" ? (n.key.name ?? String(n.key.value)) : "")
		const check = (node, text) => {
			if (!HEX.test(text)) return
			let context_ = null
			let key = ""
			for (let n = node.parent; n !== null && n !== undefined; n = n.parent) {
				if (n.type === "Property" && key === "") key = keyOf(n)
				if (n.type === "Property" && /^(maskImage|WebkitMaskImage|mask)$/u.test(keyOf(n))) return
				if (comments.some((c) => c.loc.end.line === n.loc.start.line - 1 || c.loc.end.line === n.loc.start.line)) return
				if (n.type === "CallExpression") {
					const callee = n.callee
					if (callee.type === "MemberExpression" && callee.object.name === "stylex" && /^(create|keyframes)$/u.test(callee.property.name)) context_ ??= "style"
					// an element's attributes or a Native style: only its color keys, not a placeholder or a label
					if (callee.type === "MemberExpression" && /^(style|attrs)$/u.test(callee.property.name ?? "") && STYLE_KEY.test(key)) context_ ??= "style"
					if (callee.name === "themed") context_ ??= "style"
				}
				if (native && n.type === "Property" && STYLE_KEY.test(keyOf(n))) context_ ??= "style"
				if (n.type === "Program") break
			}
			if (context_ !== null) context.report({ node, message: "Read the color from the theme (color.*, tint.*, status.* or t.color.*), so a theme reaches it. A content color says so: `// content color: <why>`." })
		}
		return {
			Literal(node) { if (typeof node.value === "string") check(node, node.value) },
			TemplateElement(node) { check(node, node.value.raw) },
		}
	},
}

// The kit's loops live in src/Loop.ts, so every spinner turns at one speed and behaves the same
// under reduced motion. A keyframe that turns a full circle is a spinner of its own.
const oneSpinner = {
	meta: { type: "problem", schema: [] },
	create(context) {
		if (context.filename.endsWith("src/Loop.ts")) return {}
		const turn = /^rotate\(\s*(360deg|1turn)\s*\)$|^(360deg|1turn)$/u
		return {
			"CallExpression[callee.object.name='stylex'][callee.property.name='keyframes'] Property[key.name=/^(transform|rotate)$/] > Literal"(node) {
				if (turn.test(String(node.value))) context.report({ node, message: "Use `spinning` from src/Loop.ts: one spinner speed, and it breathes in place under reduced motion." })
			},
		}
	},
}

// Text sizes come from the type scale (font.xxs 10 through font.xxl 24), so a theme can change them.
// Relative sizes (em, cqw, clamp) and large glyphs are left alone; a size that is the drawing itself
// says so on the line before: `// fixed shape: <why>`.
const typeScale = {
	meta: { type: "problem", schema: [{ type: "object", properties: { native: { type: "boolean" } }, additionalProperties: false }] },
	create(context) {
		// Native styles are plain objects inside themed((t) => ...), read from t.font
		const native = context.options[0]?.native === true
		const source = context.sourceCode
		// a reason before the size, or before the style it sits in
		const fixed = (node) => {
			for (let n = node; n !== null && n !== undefined; n = n.parent) if (n.type === "Property" && source.getCommentsBefore(n).some((c) => /fixed shape: \S/u.test(c.value))) return true
			return false
		}
		const px = (v) => (v.type === "Literal" && typeof v.value === "number" ? v.value : v.type === "Literal" && typeof v.value === "string" && /^\d+(\.\d+)?px$/u.test(v.value) ? Number.parseFloat(v.value) : undefined)
		return {
			[native ? "Property[key.name='fontSize']" : "CallExpression[callee.object.name='stylex'][callee.property.name='create'] Property[key.name='fontSize']"](node) {
				const values = node.value.type === "ObjectExpression" ? node.value.properties.filter((p) => p.type === "Property").map((p) => p.value) : [node.value]
				// a field keeps 16px text on touch screens, or iOS zooms in on focus: a platform floor, not a theme's
				const conditional = node.value.type === "ObjectExpression"
				for (const v of values) {
					const size = px(v)
					if (conditional && size === 16) continue
					if (size !== undefined && ((size >= 8 && size <= 20) || size === 24) && !fixed(node)) context.report({ node: v, message: native ? "Use the type scale: t.font.xxs (10), xs (11), meta (12), sm (13), base (14), prose (15), lg (16), xl (20) or xxl (24)." : "Use the type scale: font.xxs (10), xs (11), meta (12), sm (13), base (14), prose (15), lg (16), xl (20) or xxl (24)." })
				}
			},
		}
	},
}

// One name per idea in every piece's options (src/variants.ts): a second name for the same idea is
// allowed only as an alias marked @deprecated, kept for one release.
const PROP_NAMES = {
	look: "variant",
	intent: "tone",
	isDisabled: "disabled",
	isOpen: "open",
	isLoading: "loading",
	isSelected: "selected",
	isChecked: "checked",
	dense: "density: \"compact\"",
	compact: "density: \"compact\" (or iconOnly)",
	onValueChange: "onChange",
	onCheckedChange: "onToggle",
	onClick: "onPress, or .on(\"click\", …) on the element",
}
const propNames = {
	meta: { type: "problem", schema: [] },
	create(context) {
		const source = context.sourceCode
		return {
			TSPropertySignature(node) {
				const name = node.key.type === "Identifier" ? node.key.name : null
				if (name === null || !Object.hasOwn(PROP_NAMES, name)) return
				if (source.getCommentsBefore(node).some((c) => /@deprecated/u.test(c.value))) return
				context.report({ node: node.key, message: `Name it ${PROP_NAMES[name]}: one name per idea across pieces. Keep \`${name}\` only as an alias marked @deprecated.` })
			},
		}
	},
}

// Apps format numbers, money, dates and lists through src/domain/Format.ts and Time.ts, so a count
// or a date reads the same in every app and the formatters are made once.
const noIntl = {
	meta: { type: "problem", schema: [] },
	create(context) {
		const message = "Format through src/domain/Format.ts or Time.ts (formatNumber, formatMoney, formatTime, isoDay…), not Intl or toLocale*String."
		const isIntl = (callee) => callee.type === "MemberExpression" && callee.object.type === "Identifier" && callee.object.name === "Intl"
		return {
			NewExpression(node) {
				if (isIntl(node.callee)) context.report({ node, message })
			},
			CallExpression(node) {
				const { callee } = node
				if (isIntl(callee) || (callee.type === "MemberExpression" && callee.property.type === "Identifier" && /^toLocale(Date|Time)?String$/u.test(callee.property.name))) {
					context.report({ node, message })
				}
			},
		}
	},
}

/**
 * `.attrs(sx(…))` sets the element's class, so on an element that already has one (a second
 * `.attrs(sx(…))` in the chain, or a piece such as Button(h) that styles itself) it replaces it and
 * the element loses its own styles. Pass the style to the piece (`Button(h, { style })`), or merge
 * both into one `sx(…)` with the caller's style last.
 */
const oneSx = {
	meta: { type: "problem", schema: [] },
	create(context) {
		const message = "This element already has a class, and .attrs(sx(…)) would replace it. Merge them into one sx(…), the caller's style last, or pass `style` to the piece."
		const hasSx = (node) => {
			if (node === null || node === undefined) return false
			if (node.type === "CallExpression" && node.callee.type === "Identifier" && node.callee.name === "sx") return true
			if (node.type === "ObjectExpression") return node.properties.some((prop) => prop.type === "SpreadElement" && hasSx(prop.argument))
			return false
		}
		const isAttrsWithSx = (node) =>
			node.type === "CallExpression" && node.callee.type === "MemberExpression" && node.callee.property.type === "Identifier"
			&& node.callee.property.name === "attrs" && node.arguments.length === 1 && hasSx(node.arguments[0])
		return {
			CallExpression(node) {
				if (!isAttrsWithSx(node)) return
				let receiver = node.callee.object
				while (receiver.type === "CallExpression" && receiver.callee.type === "MemberExpression") {
					if (isAttrsWithSx(receiver)) return context.report({ node, message })
					receiver = receiver.callee.object
				}
				if (receiver.type === "CallExpression" && receiver.callee.type === "Identifier" && /^[A-Z]/u.test(receiver.callee.name)) context.report({ node, message })
			},
		}
	},
}

/**
 * `.style({...})` beside `sx(…)` makes two channels for one element's styles: `sx` without dynamic
 * styles removes an earlier `.style()`, and a later `.style()` erases the values `sx` set. Put the value
 * in a StyleX dynamic style instead: `(width: string) => ({ inlineSize: width })`.
 */
const noStyleCall = {
	meta: { type: "problem", schema: [] },
	create(context) {
		return {
			CallExpression(node) {
				const { callee } = node
				if (callee.type === "MemberExpression" && callee.property.type === "Identifier" && callee.property.name === "style" && node.arguments.length === 1) {
					context.report({ node, message: "Use a StyleX dynamic style in sx(…), not .style(…): the two overwrite each other." })
				}
			},
		}
	},
}

/**
 * Examples are the code people copy first, so their spacing, type sizes and corners come from tokens
 * (`space.*`, `font.*`, `corner.*`), which follow the theme's density. Sizes of a demo's own frame
 * (width, height) may stay numbers.
 */
const tokenValues = {
	meta: { type: "problem", schema: [] },
	create(context) {
		const keys = /^(gap|rowGap|columnGap|padding|paddingTop|paddingBottom|(padding|margin)(Block|Inline)?(Start|End)?|margin|marginTop|marginBottom|fontSize|borderRadius)$/u
		const isCreate = (node) => node.type === "CallExpression" && node.callee.type === "MemberExpression" && node.callee.object.name === "stylex" && node.callee.property.name === "create"
		const pixels = (value) =>
			value.type === "Literal" && typeof value.value === "number" ? value.value
			: value.type === "Literal" && typeof value.value === "string" ? Number(/^(\d+)px$/u.exec(value.value)?.[1] ?? 0)
			: 0
		return {
			Property(node) {
				if (node.key.type !== "Identifier" || !keys.test(node.key.name) || pixels(node.value) === 0) return
				let parent = node.parent
				while (parent !== undefined && parent !== null && !isCreate(parent)) parent = parent.parent
				if (parent) context.report({ node: node.value, message: `Use a token for ${node.key.name} (space.*, font.*, corner.*), so the example follows the theme.` })
			},
		}
	},
}

/**
 * The ways not to style a piece from outside (see "Customize a piece" in the docs): a style prop typed
 * Schema.Any or Schema.Unknown, a className passed through, and reaching into a piece's markup from
 * script. Use a variant prop, a token group or a slot instead.
 */
const noStyleProp = {
	meta: { type: "problem", schema: [] },
	create(context) {
		const loose = (node) =>
			node?.type === "MemberExpression" && node.object.name === "Schema" && ["Any", "Unknown"].includes(node.property.name)
			|| (node?.type === "CallExpression" && node.callee.type === "MemberExpression" && node.callee.object.name === "Schema" && ["optional", "NullOr", "UndefinedOr"].includes(node.callee.property.name) && loose(node.arguments[0]))
		return {
			Property(node) {
				const name = node.key.type === "Identifier" ? node.key.name : node.key.type === "Literal" ? node.key.value : null
				if (/^(style|styles|class|className|sx)$/u.test(name ?? "") && loose(node.value)) {
					context.report({ node, message: `A style prop typed ${context.sourceCode.getText(node.value)} is compared by reference and redraws every render. Use a variant prop, a token group or a slot.` })
				}
			},
		}
	},
}

const noClassName = {
	meta: { type: "problem", schema: [] },
	create(context) {
		const report = (node) => context.report({ node, message: "Don't pass class names through: joined StyleX classes lose their order. Take a StyleX `style`, or use a variant, a token group or a slot." })
		return {
			TSPropertySignature(node) {
				if (node.key.type === "Identifier" && node.key.name === "className") report(node)
			},
			Property(node) {
				const value = node.value
				const schema = value.type === "MemberExpression" && value.object.name === "Schema" || value.type === "CallExpression" && value.callee.type === "MemberExpression" && value.callee.object.name === "Schema"
				if (schema && node.key.type === "Identifier" && /^(class|className)$/u.test(node.key.name)) report(node)
			},
		}
	},
}

const noReachIn = {
	meta: { type: "problem", schema: [] },
	create(context) {
		const queried = (node) => node?.type === "CallExpression" && node.callee.type === "MemberExpression" && /^querySelector(All)?$/u.test(node.callee.property.name ?? "")
		return {
			MemberExpression(node) {
				if (node.property.type === "Identifier" && ["style", "classList", "className"].includes(node.property.name) && queried(node.object.type === "TSNonNullExpression" ? node.object.expression : node.object)) {
					context.report({ node, message: "Don't restyle a piece's markup from script: the next change to it breaks this. Use a variant prop, a token group or a slot." })
				}
			},
		}
	},
}

/**
 * A screen reader announces changes to a live region already in the page; one inserted along with its
 * text is often not heard. Keep a status region mounted and change its text: `.children(done ? msg : null)`, with `liveRegion.quiet`.
 * `role: "alert"` may arrive with its message.
 */
const liveMounted = {
	meta: { type: "problem", schema: [] },
	create(context) {
		const keyName = (p) => (p.key.type === "Identifier" ? p.key.name : p.key.type === "Literal" ? String(p.key.value) : "")
		const live = (o) => o?.type === "ObjectExpression" && o.properties.some((p) => p.type === "Property" && (
			(keyName(p) === "role" && p.value.type === "Literal" && p.value.value === "status") || (keyName(p) === "aria-live" && !(p.value.type === "Literal" && p.value.value === "off"))))
		// the element a branch builds with its text: `h.p.key(k).attrs({ role: "status" }).children(text)`;
		// a placeholder named only by its label has no text to announce
		const builtLive = (node) => {
			let isLive = false
			let text = false
			for (let at = node; at?.type === "CallExpression" && at.callee.type === "MemberExpression"; at = at.callee.object) {
				if (at.callee.property.name === "attrs" && at.arguments.some(live)) isLive = true
				if (at.callee.property.name === "children") text = true
			}
			return isLive && text
		}
		const check = (branch) => {
			if (builtLive(branch)) context.report({ node: branch, message: "Keep the status region in the page and change its text, so its first message is announced too: .children(cond ? message : null), with sx(liveRegion.quiet, ...) so it takes no room while empty." })
		}
		return {
			"LogicalExpression[operator='&&']"(node) { check(node.right) },
			// a region in both branches stays in the page
			ConditionalExpression(node) {
				if (builtLive(node.consequent) && builtLive(node.alternate)) return
				check(node.consequent)
				check(node.alternate)
			},
		}
	},
}

/**
 * Pieces speak the reader's language: English in an aria-label, title, placeholder or alt, or in an
 * element's text, comes from the locale (`t(h, "piece.key")`, with the text in src/locale/en/<piece>.ts).
 */
const noLiteralLabel = {
	meta: { type: "problem", schema: [] },
	create(context) {
		const keys = /^(aria-label|aria-roledescription|aria-description|aria-valuetext|title|alt|placeholder)$/u
		const english = (text) => /[A-Za-z]{2}/u.test(text)
		const literal = (node) =>
			node?.type === "Literal" && typeof node.value === "string" ? english(node.value)
			: node?.type === "TemplateLiteral" ? node.quasis.some((q) => english(q.value.cooked ?? q.value.raw)) || node.expressions.some(literal)
			: node?.type === "ConditionalExpression" ? literal(node.consequent) || literal(node.alternate)
			: node?.type === "LogicalExpression" ? literal(node.left) || literal(node.right)
			: false
		const report = (node, name) => context.report({ node, message: `Take the ${name} from the locale: t(h, "piece.key"), with its English in src/locale/en/<piece>.ts.` })
		return {
			Property(node) {
				const name = node.key.type === "Literal" ? node.key.value : node.key.type === "Identifier" ? node.key.name : null
				const call = node.parent?.parent
				if (typeof name === "string" && keys.test(name) && call?.type === "CallExpression" && call.callee.type === "MemberExpression" && call.callee.property.name === "attrs" && literal(node.value)) report(node.value, name)
			},
			CallExpression(node) {
				if (node.callee.type === "MemberExpression" && node.callee.property.name === "children") {
					let element = node.callee.object
					while (element.type === "CallExpression" && element.callee.type === "MemberExpression") element = element.callee.object
					const tag = element.type === "MemberExpression" && !element.computed ? element.property.name : ""
					if (!["code", "pre", "kbd", "samp", "style", "script"].includes(tag)) for (const argument of node.arguments) if (literal(argument)) report(argument, "text")
					return
				}
				const [key, value] = node.arguments
				if (node.callee.type === "MemberExpression" && node.callee.property.name === "attr" && key?.type === "Literal" && keys.test(String(key.value)) && literal(value)) report(value, key.value)
			},
		}
	},
}

export default [
	{ ignores: ["node_modules/**", "www/dist/**", "public/**", "registry/app-setup/**", "verification/**", ".claude/**"] },
	{
		linterOptions: { reportUnusedDisableDirectives: "error" },
		plugins: { "eslint-comments": comments },
		rules: {
			"eslint-comments/require-description": "error",
			"eslint-comments/no-unlimited-disable": "error",
		},
	},
	{
		files: ["src/**/*.ts", "www/src/**/*.ts", "registry/*.ts"],
		languageOptions: {
			// a syntax-only parser: these rules don't need types
			parser: babelParser,
			parserOptions: { requireConfigFile: false, babelOptions: { babelrc: false, configFile: false, parserOpts: { plugins: ["typescript"] } } },
		},
		plugins: { "@stylexjs": stylex, mobile: { rules: { "input-font-size": inputFontSize } }, styles: { rules: { "one-sx": oneSx, "no-style-call": noStyleCall, "token-values": tokenValues, "no-style-prop": noStyleProp, "no-class-name": noClassName, "no-reach-in": noReachIn } }, live: { rules: { mounted: liveMounted } } },
		rules: {
			"live/mounted": "error",
			"styles/one-sx": "error",
			"styles/no-style-call": "error",
			"styles/no-style-prop": "error",
			"styles/no-class-name": "error",
			"@stylexjs/valid-shorthands": "error",
			"@stylexjs/no-unused": "error",
			"@stylexjs/enforce-extension": "error",
			"mobile/input-font-size": "error",
			"no-restricted-syntax": ["error", gridPlacement, EASE_IN, ...MOTION, ...mobile, FOCUS_WIDTH],
		},
	},
	{
		files: ["src/**/*.ts"],
		rules: { "no-restricted-syntax": ["error", gridPlacement, EASE_IN, ...MOTION, ...mobile, ...READING_SIDES, ...IO, RADIO, FONT_WEIGHT, INLINE_STYLE, SCRIM, FOCUS_RING, ON_FILL, FOCUS_WIDTH, FOCUS_GAP, FOCUS_HALO, ...DISABLED, DRAGGED, LOOP_SPEED, TRACKING] },
	},
	// a line height is the theme's, on the web and on Native, except a line that centers text in a box its own height
	{
		files: ["src/**/*.ts", "www/src/**/*.ts"],
		plugins: { leading: { rules: { role: leadingRole } }, container: { rules: { ranges: containerRanges } } },
		rules: { "leading/role": "error", "container/ranges": "error" },
	},
	{
		// the site and its examples set type from the same roles
		files: ["www/src/**/*.ts"],
		rules: { "no-restricted-syntax": ["error", gridPlacement, EASE_IN, ...MOTION, ...mobile, ...IO, FOCUS_WIDTH, TRACKING] },
	},
	{
		files: ["src/templates/**/*.ts"],
		rules: { "no-restricted-syntax": ["error", gridPlacement, EASE_IN, ...MOTION, ...mobile, ...READING_SIDES, ...IO, DOCUMENT_QUERY, RADIO, FONT_WEIGHT, INLINE_STYLE, SCRIM, FOCUS_RING, ON_FILL, FOCUS_WIDTH, FOCUS_GAP, FOCUS_HALO, ...DISABLED, DRAGGED, LOOP_SPEED, TRACKING] },
	},
	{
		files: ["src/**/*.ts"],
		// the tokens and themes define the roles
		ignores: ["src/tokens.stylex.ts", "src/themes.stylex.ts", "src/themeValues.ts", "src/tokenValues.ts"],
		plugins: { roles: { rules: { shape: shapeRoles, "one-spinner": oneSpinner, hidden: hiddenText } } },
		rules: { "roles/shape": "error", "roles/one-spinner": "error", "roles/hidden": "error" },
	},
	{
		// the kit's pieces; a template's own domain types name things its own way
		files: ["src/**/*.ts"],
		ignores: ["src/templates/**"],
		plugins: { props: { rules: { names: propNames } } },
		rules: { "props/names": "error" },
	},
	{
		// the kit's web pieces; the theme specimens draw a theme's sizes as they are
		files: ["src/**/*.ts"],
		ignores: ["src/templates/**", "src/native/**", "src/tui/**", "src/*.stylex.ts", "src/ThemeSpec.ts", "src/ThemeSignature.ts"],
		plugins: { type: { rules: { scale: typeScale } } },
		rules: { "type/scale": "error" },
	},
	{
		// the kit's web pieces; the theme specimens draw a theme's sizes as they are
		files: ["src/**/*.ts"],
		ignores: ["src/templates/**", "src/native/**", "src/tui/**", "src/*.stylex.ts", "src/ThemeSpec.ts", "src/ThemeSignature.ts"],
		plugins: { space: { rules: { scale: spaceScale } } },
		rules: { "space/scale": "error" },
	},
	{
		// templates that speak the shared language: spacing on the scale, Native corners and spacing from the theme
		files: CONFORMED.map((t) => `src/templates/${t}/**/*.ts`),
		ignores: CONFORMED.map((t) => `src/templates/${t}/native/**`),
		plugins: { space: { rules: { scale: spaceScale } }, type: { rules: { scale: typeScale } } },
		rules: { "space/scale": "error", "type/scale": "error" },
	},
	{
		files: CONFORMED.map((t) => `src/templates/${t}/native/**/*.ts`),
		plugins: { native: { rules: { shape: nativeShape } }, type: { rules: { scale: typeScale } } },
		rules: { "native/shape": "error", "type/scale": ["error", { native: true }] },
	},
	{
		// the kit's Native pieces
		files: ["src/native/**/*.ts"],
		ignores: ["src/native/tokens.ts", "src/native/Theme.ts"],
		plugins: { type: { rules: { scale: typeScale } }, native: { rules: { shape: nativeShape } } },
		rules: { "type/scale": ["error", { native: true }], "native/shape": "error" },
	},
	{
		files: ["src/templates/**/*.ts"],
		plugins: { format: { rules: { "no-intl": noIntl } } },
		rules: { "format/no-intl": "error" },
	},
	{
		// terminal and native renderers style through their own `.style()`
		files: ["src/tui/**/*.ts", "src/native/**/*.ts", "src/templates/*/native/**/*.ts"],
		rules: { "styles/no-style-call": "off" },
	},
	// no Tab stops on a phone: a radio row is one swipe stop for a screen reader, so RADIO stays web-only
	{
		files: ["src/native/**/*.ts", "src/templates/*/native/**/*.ts"],
		rules: { "no-restricted-syntax": ["error", gridPlacement, EASE_IN, ...MOTION, ...mobile, ...READING_SIDES, ...IO, NATIVE_SIDES] },
	},
	// an inline accessibilityState object is resent on every render
	{
		files: ["src/native/**/*.ts", "src/templates/*/native/**/*.ts"],
		// the generated tokens write the type roles' line heights
		ignores: ["src/native/tokens.ts"],
		rules: { "no-restricted-syntax": ["error", gridPlacement, EASE_IN, ...MOTION, ...mobile, ...READING_SIDES, ...IO, NATIVE_SIDES, NATIVE_WEIGHT, INLINE_STATE, NATIVE_TRACKING, NATIVE_PRESSED, DRAGGED], "leading/role": ["error", { native: true }] },
	},
	// the kit's own pieces hold for one time
	{
		files: ["src/native/**/*.ts"],
		ignores: ["src/native/tokens.ts"],
		rules: { "no-restricted-syntax": ["error", gridPlacement, EASE_IN, ...MOTION, ...mobile, ...READING_SIDES, ...IO, NATIVE_SIDES, NATIVE_WEIGHT, INLINE_STATE, HOLD, ...DISABLED, NATIVE_TRACKING, NATIVE_PRESSED, DRAGGED], "leading/role": ["error", { native: true }] },
	},
	{
		files: ["src/**/*.ts"],
		ignores: ["src/templates/**", "src/blocks/**", "src/tui/**", "src/native/**"],
		plugins: { locale: { rules: { "no-literal-label": noLiteralLabel } } },
		rules: { "locale/no-literal-label": "error" },
	},
	{
		// apps built from pieces: templates, blocks and examples
		files: ["src/templates/**/*.ts", "src/blocks/**/*.ts", "www/src/examples/**/*.ts"],
		rules: { "styles/no-reach-in": "error" },
	},
	{
		files: ["www/src/examples/**/*.ts"],
		rules: { "styles/token-values": "error" },
	},
	{
		// colors from the theme; the tokens and themes define them, a template's data holds content
		files: ["src/**/*.ts"],
		ignores: ["src/tokens.stylex.ts", "src/themes.stylex.ts", "src/themeValues.ts", "src/tokenValues.ts", "src/native/tokens.ts", "src/native/Theme.ts", "src/locale/**", "src/templates/*/services/**", "src/templates/*/domain/**"],
		plugins: { color: { rules: { "no-hex": noHex } } },
		rules: { "color/no-hex": "error" },
	},
	{
		// The generated themes file also exports the color-scheme styles beside its themes; consumers
		// import both from it.
		files: ["src/themes.stylex.ts"],
		rules: { "@stylexjs/enforce-extension": "off" },
	},
]
