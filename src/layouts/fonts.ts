// Each page's one typeface, self-hosted. Only the Latin subset loads for the site's text; it is preloaded, and
// `font-display: optional` means a slow connection keeps the fallback for this visit instead of swapping late, so the
// font can never shift the layout (it is cached for the next visit).
import hostLatin from "@fontsource-variable/host-grotesk/files/host-grotesk-latin-wght-normal.woff2?url";

const LATIN =
  "U+D,U+20-7E,U+A0-AC,U+AE-FF,U+131,U+152-153,U+2C6,U+2DA,U+2DC,U+300-301,U+303-304,U+308,U+2009,U+2013-2014,U+2018-201A,U+201C-201E,U+2022,U+2026,U+2039-203A,U+2044,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215";

export const preload = [hostLatin];

export const fontFaces = `
@font-face{font-family:"Host Grotesk Variable";font-style:normal;font-display:optional;font-weight:300 800;src:url(${hostLatin}) format("woff2-variations");unicode-range:${LATIN}}
`;
