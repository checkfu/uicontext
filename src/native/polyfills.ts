// What the kit uses that a phone's JavaScript engine leaves out: Intl's plural rules, relative
// times and lists, a date format's ranges, and Array's toSorted. Each fills in only where missing. Import this first in the
// app's entry, before anything that formats. English comes with it; import a language's
// locale-data beside it for each language the app shows.
import "@formatjs/intl-getcanonicallocales/polyfill.js"
import "@formatjs/intl-locale/polyfill.js"
import "@formatjs/intl-pluralrules/polyfill.js"
import "@formatjs/intl-pluralrules/locale-data/en.js"
import "@formatjs/intl-relativetimeformat/polyfill.js"
import "@formatjs/intl-relativetimeformat/locale-data/en.js"
import "@formatjs/intl-listformat/polyfill.js"
import "@formatjs/intl-listformat/locale-data/en.js"

// Array's toSorted, which the engine also lacks: a sorted copy.
if (typeof Array.prototype.toSorted !== "function") {
	Object.defineProperty(Array.prototype, "toSorted", {
		value: function toSorted<T>(this: ReadonlyArray<T>, compare?: (a: T, b: T) => number) {
			return [...this].sort(compare)
		},
		writable: true,
		configurable: true,
	})
}

// A date format's range, which the engine also lacks: both ends, each in full, joined by a dash.
if (typeof Intl.DateTimeFormat.prototype.formatRange !== "function") {
	Object.defineProperty(Intl.DateTimeFormat.prototype, "formatRange", {
		value: function formatRange(this: Intl.DateTimeFormat, start: Date | number, end: Date | number) {
			const [from, to] = [this.format(start), this.format(end)]
			return from === to ? from : `${from} – ${to}`
		},
		writable: true,
		configurable: true,
	})
}
