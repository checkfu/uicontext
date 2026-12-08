// The Intl APIs the kit formats with that a phone's JavaScript engine leaves out: plural rules,
// relative times and lists. Each fills in only where missing. Import this first in the app's entry,
// before anything that formats. English comes with it; import a language's locale-data beside it
// for each language the app shows.
import "@formatjs/intl-getcanonicallocales/polyfill.js"
import "@formatjs/intl-locale/polyfill.js"
import "@formatjs/intl-pluralrules/polyfill.js"
import "@formatjs/intl-pluralrules/locale-data/en.js"
import "@formatjs/intl-relativetimeformat/polyfill.js"
import "@formatjs/intl-relativetimeformat/locale-data/en.js"
import "@formatjs/intl-listformat/polyfill.js"
import "@formatjs/intl-listformat/locale-data/en.js"
