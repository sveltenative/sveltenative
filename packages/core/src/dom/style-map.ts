import { interfaces, SNElement } from "#renderer";
import { DOMMatrix } from "#web/geometry";
import type { CSSStyleDeclaration } from "./style.ts";
import type { CSSTransformComponent, Token } from "./typed-om.ts";
import {
  baseOf,
  categoryOf,
  CLOSE,
  CSSImageValue,
  CSSKeywordValue,
  CSSMathNegate,
  CSSMathSum,
  CSSMatrixComponent,
  CSSNumericValue,
  cssomText,
  CSSPerspective,
  CSSPositionValue,
  CSSRotate,
  CSSScale,
  CSSSkew,
  CSSSkewX,
  CSSSkewY,
  CSSStyleValue,
  CSSTransformValue,
  CSSTranslate,
  CSSUnitValue,
  CSSUnparsedValue,
  CSSVariableReferenceValue,
  imageValue,
  isLengthOrPercent,
  knownKeywords,
  missing,
  ownerOf,
  parseMath,
  significant,
  splitArgs,
  tokenize,
  typedOmGlobals,
  unsupported,
  webIdl,
} from "./typed-om.ts";

const PROPERTIES = `
-epub-caption-side>caption-side -epub-text-combine>-webkit-text-combine
-epub-text-emphasis>text-emphasis
-epub-text-emphasis-color>text-emphasis-color
-epub-text-emphasis-style>text-emphasis-style
-epub-text-orientation>-webkit-text-orientation
-epub-text-transform>text-transform -epub-word-break>word-break
-epub-writing-mode>-webkit-writing-mode -webkit-align-content>
-webkit-align-items> -webkit-align-self> -webkit-animation>
-webkit-animation-delay> -webkit-animation-direction>
-webkit-animation-duration> -webkit-animation-fill-mode>
-webkit-animation-iteration-count> -webkit-animation-name>
-webkit-animation-play-state> -webkit-animation-timing-function>
-webkit-app-region> -webkit-appearance> -webkit-backface-visibility>
-webkit-background-clip> -webkit-background-origin> -webkit-background-size>
-webkit-border-after>border-block-end
-webkit-border-after-color>border-block-end-color
-webkit-border-after-style>border-block-end-style
-webkit-border-after-width>border-block-end-width
-webkit-border-before>border-block-start
-webkit-border-before-color>border-block-start-color
-webkit-border-before-style>border-block-start-style
-webkit-border-before-width>border-block-start-width
-webkit-border-bottom-left-radius> -webkit-border-bottom-right-radius>
-webkit-border-end>border-inline-end
-webkit-border-end-color>border-inline-end-color
-webkit-border-end-style>border-inline-end-style
-webkit-border-end-width>border-inline-end-width
-webkit-border-horizontal-spacing:l -webkit-border-image:npu
-webkit-border-radius> -webkit-border-start>border-inline-start
-webkit-border-start-color>border-inline-start-color
-webkit-border-start-style>border-inline-start-style
-webkit-border-start-width>border-inline-start-width
-webkit-border-top-left-radius> -webkit-border-top-right-radius>
-webkit-border-vertical-spacing:l -webkit-box-align
-webkit-box-decoration-break -webkit-box-direction -webkit-box-flex:n
-webkit-box-ordinal-group:n -webkit-box-orient -webkit-box-pack
-webkit-box-reflect -webkit-box-shadow> -webkit-box-sizing>
-webkit-clip-path> -webkit-column-break-after>break-after
-webkit-column-break-before>break-before
-webkit-column-break-inside>break-inside -webkit-column-count>
-webkit-column-gap> -webkit-column-rule> -webkit-column-rule-color>
-webkit-column-rule-style> -webkit-column-rule-width> -webkit-column-span>
-webkit-column-width> -webkit-columns> -webkit-filter> -webkit-flex>
-webkit-flex-basis> -webkit-flex-direction> -webkit-flex-flow>
-webkit-flex-grow> -webkit-flex-shrink> -webkit-flex-wrap>
-webkit-font-feature-settings> -webkit-font-smoothing
-webkit-hyphenate-character> -webkit-justify-content> -webkit-line-break
-webkit-line-clamp:n -webkit-locale:q -webkit-logical-height>block-size
-webkit-logical-width>inline-size -webkit-margin-after>margin-block-end
-webkit-margin-before>margin-block-start -webkit-margin-end>margin-inline-end
-webkit-margin-start>margin-inline-start -webkit-mask>
-webkit-mask-box-image:s -webkit-mask-box-image-outset:lnm
-webkit-mask-box-image-repeat -webkit-mask-box-image-slice:np
-webkit-mask-box-image-source:u -webkit-mask-box-image-width:lnpm
-webkit-mask-clip> -webkit-mask-composite> -webkit-mask-image>
-webkit-mask-origin> -webkit-mask-position> -webkit-mask-position-x:lp
-webkit-mask-position-y:lp -webkit-mask-repeat> -webkit-mask-size>
-webkit-max-logical-height>max-block-size
-webkit-max-logical-width>max-inline-size
-webkit-min-logical-height>min-block-size
-webkit-min-logical-width>min-inline-size -webkit-opacity> -webkit-order>
-webkit-padding-after>padding-block-end
-webkit-padding-before>padding-block-start
-webkit-padding-end>padding-inline-end
-webkit-padding-start>padding-inline-start -webkit-perspective>
-webkit-perspective-origin> -webkit-perspective-origin-x:lp
-webkit-perspective-origin-y:lp -webkit-print-color-adjust>
-webkit-rtl-ordering -webkit-ruby-position -webkit-shape-image-threshold>
-webkit-shape-margin> -webkit-shape-outside> -webkit-tap-highlight-color:c
-webkit-text-combine -webkit-text-decorations-in-effect
-webkit-text-emphasis> -webkit-text-emphasis-color>
-webkit-text-emphasis-position> -webkit-text-emphasis-style>
-webkit-text-fill-color:c -webkit-text-orientation -webkit-text-security
-webkit-text-size-adjust> -webkit-text-stroke:s -webkit-text-stroke-color:c
-webkit-text-stroke-width:l -webkit-transform> -webkit-transform-origin>
-webkit-transform-origin-x:lp -webkit-transform-origin-y:lp
-webkit-transform-origin-z:l -webkit-transform-style> -webkit-transition>
-webkit-transition-delay> -webkit-transition-duration>
-webkit-transition-property> -webkit-transition-timing-function>
-webkit-user-drag -webkit-user-modify -webkit-user-select>
-webkit-writing-mode accent-color:c=0 additive-symbols> align-content
align-items align-self alignment-baseline=1 all anchor-name=2 anchor-scope=3
animation:s animation-composition:,=4 animation-delay:T,
animation-direction:,=5 animation-duration:T, animation-fill-mode:,=6
animation-iteration-count:N,+=7 animation-name:,q=8 animation-play-state:,=9
animation-range:s animation-range-end:,lp animation-range-start:,lp
animation-timeline:,=a animation-timing-function:,=b animation-trigger:,
app-region appearance ascent-override> aspect-ratio:n backdrop-filter:u=2
backface-visibility=c background:s background-attachment:,=d
background-blend-mode:,=e background-clip:,=f background-color:c=g
background-image:I,=2 background-origin:,=h background-position:s
background-position-x:lp background-position-y:lp background-repeat
background-size:LP,+m=i base-palette> baseline-shift:LPn=j baseline-source=k
block-size:LP+=l border:s border-block:s border-block-color:s
border-block-end:s border-block-end-color=g border-block-end-style=m
border-block-end-width:L+=n border-block-start:s border-block-start-color=g
border-block-start-style=m border-block-start-width:L+=n border-block-style:s
border-block-width:s border-bottom:s border-bottom-color:c=g
border-bottom-left-radius:LPm border-bottom-right-radius:LPm
border-bottom-style=m border-bottom-width:L+=n border-collapse=o
border-color:s border-end-end-radius:LPm border-end-start-radius:LPm
border-image:s border-image-outset:LN+m border-image-repeat=p
border-image-slice:PN+ border-image-source:I=2 border-image-width:LPN+m=l
border-inline:s border-inline-color:s border-inline-end:s
border-inline-end-color=g border-inline-end-style=m
border-inline-end-width:L+=n border-inline-start:s
border-inline-start-color=g border-inline-start-style=m
border-inline-start-width:L+=n border-inline-style:s border-inline-width:s
border-left:s border-left-color:c=g border-left-style=m
border-left-width:L+=n border-radius:s border-right:s border-right-color:c=g
border-right-style=m border-right-width:L+=n border-shape=2 border-spacing:s
border-start-end-radius:LPm border-start-start-radius:LPm border-style:s
border-top:s border-top-color:c=g border-top-left-radius:LPm
border-top-right-radius:LPm border-top-style=m border-top-width:L+=n
border-width:s bottom:LP=l box-decoration-break box-shadow:m=2 box-sizing=q
break-after=r break-before=r break-inside=s buffered-rendering caption-side=t
caret-animation=u caret-color:c=0 caret-shape=v clear=w clip=l clip-path:u=x
clip-rule=y color:c=g color-interpolation=z color-interpolation-filters=z
color-rendering=l color-scheme:wm column-count:N+i1=l column-fill=10
column-gap:LP+=11 column-height:L+=l column-rule:s column-rule-break=12
column-rule-color:c=g column-rule-style=m column-rule-width:L+=n
column-span=3 column-width:L+=l column-wrap=13 columns:s contain=14
contain-intrinsic-block-size:L=2 contain-intrinsic-height:l
contain-intrinsic-inline-size:L=2 contain-intrinsic-size:s
contain-intrinsic-width:l container:s container-name:m=8 container-type=15
content:,qu content-visibility=16 corner-block-end-shape:s
corner-block-start-shape:s corner-bottom-left-shape corner-bottom-right-shape
corner-bottom-shape:s corner-end-end-shape corner-end-start-shape
corner-inline-end-shape:s corner-inline-start-shape:s corner-left-shape:s
corner-right-shape:s corner-shape:s corner-start-end-shape
corner-start-start-shape corner-top-left-shape corner-top-right-shape
corner-top-shape:s counter-increment:wm=2 counter-reset:wm=2 counter-set:wm=2
cursor=17 cx:LPn cy:LPn d=2 descent-override> direction=18 display=19
dominant-baseline=1a dynamic-range-limit=1b empty-cells=1c fallback>
field-sizing=1d fill:cu fill-opacity:PN fill-rule=y filter:u=2 flex:s
flex-basis:LP+=1e flex-direction=1f flex-flow:s flex-grow:N+
flex-line-count:N flex-shrink:N+ flex-wrap=1g float=1h flood-color:c=g
flood-opacity:PN font:s font-display> font-family:wmq
font-feature-settings=11 font-kerning=1i font-language-override:q=11
font-optical-sizing=a font-palette=1j font-size:LP+=1k font-size-adjust:N+=1l
font-stretch:P+=1m font-style=1n font-synthesis:s font-synthesis-small-caps=a
font-synthesis-style=a font-synthesis-weight=a font-variant:s
font-variant-alternates=11 font-variant-caps=1o font-variant-east-asian=1p
font-variant-emoji=1q font-variant-ligatures=1r font-variant-numeric=1s
font-variant-position=1t font-variation-settings=11 font-weight:N+1k=1u
forced-color-adjust=1v frame-sizing=1w gap:s grid:s grid-area:s
grid-auto-columns:LPF,+m=1x grid-auto-flow=1y grid-auto-rows:LPF,+m=1x
grid-column:s grid-column-end:n=l grid-column-gap>column-gap
grid-column-start:n=l grid-gap>gap grid-row:s grid-row-end:n=l
grid-row-gap>row-gap grid-row-start:n=l grid-template:s
grid-template-areas:q=2 grid-template-columns:lpfm=2
grid-template-rows:lpfm=2 height:LP+=1z hyphenate-character:q
hyphenate-limit-chars:n hyphens=20 image-orientation image-rendering=21
inherits> initial-letter:n initial-value> inline-size:LP+=l inset:s
inset-block:s inset-block-end:LP inset-block-start:LP inset-inline:s
inset-inline-end:LP inset-inline-start:LP interactivity=22 interest-delay:s
interest-delay-end:t interest-delay-start:t interpolate-size=23 isolation=24
justify-content justify-items justify-self left:LP=l letter-spacing:LP=11
lighting-color:c=g line-break=25 line-gap-override> line-height:LPN+=11
list-style:s list-style-image:I=2 list-style-position=26 list-style-type:wq
margin:s margin-block:s margin-block-end:LP margin-block-start:LP
margin-bottom:LP=l margin-inline:s margin-inline-end:LP
margin-inline-start:LP margin-left:LP=l margin-right:LP=l margin-top:LP=l
margin-trim marker:s marker-end:u=2 marker-mid:u=2 marker-start:u=2 mask:s
mask-clip mask-composite mask-image:u mask-mode mask-origin mask-position:s
mask-repeat mask-size:lpm mask-type=27 math-depth:Ni math-shift=28
math-style=28 max-block-size:LP+=2 max-height:LP+=2 max-inline-size:LP+=2
max-width:LP+=2 min-block-size:LP+ min-height:LP+ min-inline-size:LP+
min-width:LP+ mix-blend-mode=29 navigation> negative> object-fit=2a
object-position:O object-view-box=2 offset:s offset-anchor:O=l
offset-distance:LP offset-path:u=2 offset-position:O=2b offset-rotate:A=2c
opacity:PN order:Ni orphans:N+i1 outline:s outline-color:c=g outline-offset:L
outline-style=2d outline-width:L+=n overflow:s overflow-anchor=2e
overflow-block overflow-clip-margin:,l overflow-inline overflow-wrap=2f
overflow-x=2g overflow-y=2g overlay=a override-colors> overscroll-behavior:s
overscroll-behavior-block overscroll-behavior-inline overscroll-behavior-x=2h
overscroll-behavior-y=2h pad> padding:s padding-block:s padding-block-end:LP+
padding-block-start:LP+ padding-bottom:LP+ padding-inline:s
padding-inline-end:LP+ padding-inline-start:LP+ padding-left:LP+
padding-right:LP+ padding-top:LP+ page=8 page-break-after>break-after
page-break-before>break-before page-break-inside>break-inside
page-orientation paint-order=2i perspective:L+=2 perspective-origin:O
place-content:s place-items:s place-self:s pointer-events=2j position=2k
position-anchor=1i position-area=2 position-try:s position-try-fallbacks=2
position-try-order=2l position-visibility=2m prefix> print-color-adjust
quotes=a r:LP+n range> reading-flow=2n reading-order:Ni resize=2o right:LP=l
rotate:a row-gap:LP+=11 row-rule:s row-rule-break=12 row-rule-color=g
row-rule-style=m row-rule-width:L=n ruby-align ruby-overhang ruby-position
rule:s rule-break:s rule-color:s rule-style:s rule-width:s rx:LP+n=l
ry:LP+n=l scale:np scroll-axis-lock=a scroll-behavior=2p
scroll-initial-target scroll-margin:s scroll-margin-block:s
scroll-margin-block-end:L scroll-margin-block-start:L scroll-margin-bottom:L
scroll-margin-inline:s scroll-margin-inline-end:L
scroll-margin-inline-start:L scroll-margin-left:L scroll-margin-right:L
scroll-margin-top:L scroll-marker-group=2q scroll-padding:s
scroll-padding-block:s scroll-padding-block-end:LP+=l
scroll-padding-block-start:LP+=l scroll-padding-bottom:LP+=l
scroll-padding-inline:s scroll-padding-inline-end:LP+=l
scroll-padding-inline-start:LP+=l scroll-padding-left:LP+=l
scroll-padding-right:LP+=l scroll-padding-top:LP+=l scroll-snap-align=2r
scroll-snap-stop=2s scroll-snap-type=2t scroll-target-group=a
scroll-timeline:s scroll-timeline-axis:, scroll-timeline-name:,
scrollbar-color scrollbar-gutter=2u scrollbar-width=2v
shape-image-threshold:Np shape-margin:LP+ shape-outside:I=2 shape-rendering=l
size:lm size-adjust> speak speak-as> src> stop-color:c=g stop-opacity:PN
stroke:cu stroke-dasharray:lnpm=2 stroke-dashoffset:LPn stroke-linecap=2w
stroke-linejoin=2x stroke-miterlimit:N+ stroke-opacity:PN stroke-width:LP+n
suffix> symbols> syntax> system> tab-size:LN+i table-layout=2y text-align=2z
text-align-last=30 text-anchor=31 text-autospace=11 text-box:s text-box-edge
text-box-trim=32 text-combine-upright=3 text-decoration:s
text-decoration-color:c=g text-decoration-inset:LPm=l text-decoration-line=33
text-decoration-skip-ink=34 text-decoration-style=35
text-decoration-thickness:LP=36 text-emphasis:s text-emphasis-color:c=g
text-emphasis-position text-emphasis-style:q text-fit text-indent:LP
text-justify=37 text-orientation=38 text-overflow:q=39 text-rendering=l
text-shadow:m=2 text-size-adjust:P=a text-spacing-trim=3a text-transform=3b
text-underline-offset:LP=l text-underline-position=3c text-wrap:s
text-wrap-mode=3d text-wrap-style=3e timeline-scope:, timeline-trigger:s
timeline-trigger-activation-range:s timeline-trigger-activation-range-end:,lp
timeline-trigger-activation-range-start:,lp timeline-trigger-active-range:s
timeline-trigger-active-range-end:,lp timeline-trigger-active-range-start:,lp
timeline-trigger-name:, timeline-trigger-source:,=a top:LP=l touch-action=3f
transform:X=2 transform-box=3g transform-origin:lpm transform-style=3h
transition:s transition-behavior:,=3i transition-delay:T,
transition-duration:T, transition-property=2 transition-timing-function:,=b
translate:lpm trigger-scope=3 types> unicode-bidi=3j unicode-range>
user-select=3k vector-effect=3l vertical-align:LP=3m view-timeline:s
view-timeline-axis:, view-timeline-inset:,lpm view-timeline-name:,
view-transition-class:wm=2 view-transition-group=3n view-transition-name=a
view-transition-scope=3 visibility=3o white-space:s white-space-collapse=3p
widows:N+i1 width:LP+=1z will-change:w=l window-drag word-break=3q
word-spacing:LP=11 word-wrap>overflow-wrap writing-mode=3r x:LPn y:LPn
z-index:Ni=l zoom:np
`;

const KEYWORDS = `
auto currentcolor|
auto baseline alphabetic ideographic middle central mathematical text-before-edge text-after-edge hanging|
none|none all|add replace accumulate|
normal reverse alternate alternate-reverse|none both forwards backwards|
infinite|*|running paused|none auto|
ease ease-in ease-out ease-in-out linear jump-start jump-end jump-none jump-both step-start step-end|
visible hidden|fixed scroll local|
normal multiply screen overlay darken lighten color-dodge color-burn hard-light soft-light difference exclusion hue saturation color luminosity|
text border-box content-box padding-box border-area|currentcolor|
border-box content-box padding-box|auto contain cover|baseline sub super|
auto first last|auto|
none hidden solid double dotted dashed groove ridge inset outset|
thin medium thick|separate collapse|repeat space round stretch|
border-box content-box|
auto right left avoid avoid-page page recto verso avoid-column column|
auto avoid avoid-page avoid-column|top bottom|auto manual|
auto block bar underscore|none both right left inline-start inline-end|
none border-box content-box margin-box padding-box fill-box stroke-box view-box|
nonzero evenodd|auto srgb|auto balance|normal|none normal|auto wrap nowrap|
none content strict size inline-size layout style paint|
normal size inline-size scroll-state|auto visible hidden|
none auto text default move copy context-menu help pointer progress wait cell crosshair vertical-text alias no-drop not-allowed e-resize n-resize ne-resize nw-resize s-resize se-resize sw-resize w-resize ew-resize ns-resize nesw-resize nwse-resize col-resize row-resize all-scroll zoom-in zoom-out grab grabbing|
ltr rtl|
none inline block math ruby contents flow flow-root table flex grid table-row-group table-header-group table-footer-group table-row table-cell table-column-group table-column table-caption ruby-text inline-block inline-table inline-flex inline-grid list-item -webkit-box -webkit-inline-box|
auto alphabetic ideographic middle central mathematical text-before-edge text-after-edge hanging|
no-limit standard constrained|show hide|content fixed|
auto content min-content max-content fit-content|
column row row-reverse column-reverse|wrap balance nowrap wrap-reverse|
none right left inline-start inline-end|none auto normal|normal light dark|
xx-small x-small small medium large x-large xx-large xxx-large larger smaller -webkit-xxx-large|
none ex-height cap-height ch-width ic-width ic-height from-font|
normal ultra-condensed extra-condensed condensed semi-condensed semi-expanded expanded extra-expanded ultra-expanded|
normal italic oblique|
normal small-caps all-small-caps petite-caps all-petite-caps unicase titling-caps|
normal ruby full-width jis78 jis83 jis90 jis04 simplified traditional proportional-width|
text normal emoji unicode|
none normal common-ligatures no-common-ligatures contextual no-contextual discretionary-ligatures no-discretionary-ligatures historical-ligatures no-historical-ligatures|
normal ordinal slashed-zero lining-nums oldstyle-nums diagonal-fractions stacked-fractions proportional-nums tabular-nums|
normal sub super|normal bolder lighter bold|none auto preserve-parent-color|
auto content-width content-height content-block-size content-inline-size|
auto min-content max-content|column row|
auto min-content max-content fit-content|none auto manual|
auto crisp-edges pixelated -webkit-optimize-contrast|auto inert|
numeric-only allow-keywords|auto isolate|auto normal strict loose anywhere|
inside outside|luminance alpha|normal compact|
normal plus-lighter multiply screen overlay darken lighten color-dodge color-burn hard-light soft-light difference exclusion hue saturation color luminosity|
none fill contain cover scale-down|auto normal|auto reverse|
none auto hidden solid double dotted dashed groove ridge inset outset|
none auto visible|normal anywhere break-word|
auto visible hidden clip scroll overlay|none auto contain|
fill stroke normal markers|none auto fill stroke all visible painted|
fixed static relative absolute sticky|
normal most-width most-height most-block-size most-inline-size|
always anchors-visible no-overflow|
normal source-order flex-visual flex-flow grid-rows grid-columns grid-order|
none auto both inline block horizontal vertical|auto smooth|none after before|
none start end center|normal always|
none proximity mandatory both inline block x y|auto stable both-edges|
none auto thin|round butt square|round miter bevel|auto fixed|
start end right left center justify -webkit-center -webkit-left -webkit-right|
auto start end right left center justify|start end middle|
none trim-start trim-end trim-both|
none blink underline overline line-through spelling-error grammar-error|
none auto all|solid double dotted dashed wavy|auto from-font|
none auto inter-character inter-word|mixed upright sideways|clip ellipsis|
normal trim-start space-all space-first|
none capitalize uppercase lowercase full-width full-size-kana math-auto|
auto right left from-font under|wrap nowrap|auto balance stable pretty|
none auto pan-x pan-left pan-right pan-y pan-up pan-down pinch-zoom manipulation|
border-box content-box fill-box stroke-box view-box|flat preserve-3d|
normal allow-discrete|
normal isolate embed bidi-override isolate-override plaintext|
none auto text all|none non-scaling-stroke|
baseline middle sub super text-bottom text-top|normal contain nearest|
visible hidden collapse|collapse preserve preserve-breaks break-spaces|
normal break-word break-all keep-all auto-phrase|
horizontal-tb vertical-rl vertical-lr sideways-rl sideways-lr
`;

const WIDE = new Set(["inherit", "initial", "unset", "revert", "revert-layer"]);

const LETTERS: Record<string, string> = {
  length: "L",
  percent: "P",
  number: "N",
  angle: "A",
  time: "T",
  flex: "F",
  resolution: "D",
};

const MATH_FUNCTIONS = new Set(["calc", "-webkit-calc", "min", "max", "clamp"]);

type Property = {
  name: string;
  custom: boolean;
  shorthand: boolean;
  flags: string;
  keywords: Set<string>;
};

const KEYWORD_SETS = KEYWORDS.replaceAll("\n", "")
  .split("|")
  .map((set) => new Set(set.trim().split(" ")));

const KNOWN_KEYWORDS = new Set([
  ...WIDE,
  ...KEYWORD_SETS.flatMap((set) => [...set]).filter((word) => word !== "*"),
]);

const CATALOG = new Map(
  PROPERTIES.trim()
    .split(/\s+/)
    .map((entry) => catalogEntry(entry)),
);

function catalogEntry(entry: string): [string, Property | string] {
  const alias = /^([^>]+)>(.*)$/.exec(entry);
  if (alias != null) {
    const [, name = "", target = ""] = alias;
    return [name, target === "" ? name.replace(/^-webkit-/, "") : target];
  }
  const [, name = "", flags = "", index] =
    /^([^:=]+)(?::([^=]*))?(?:=(\w+))?$/.exec(entry) ?? [];
  const keywords =
    index == null ? null : KEYWORD_SETS[Number.parseInt(index, 36)];
  return [
    name,
    {
      name,
      custom: false,
      shorthand: flags === "s",
      flags,
      keywords: keywords ?? new Set(),
    },
  ];
}

function resolve(name: string): Property | null {
  if (name.startsWith("--"))
    return name.length > 2
      ? { name, custom: true, shorthand: false, flags: "", keywords: new Set() }
      : null;
  let found = CATALOG.get(name.toLowerCase());
  while (typeof found === "string") found = CATALOG.get(found);
  return found ?? null;
}

knownKeywords.has = (keyword) => KNOWN_KEYWORDS.has(keyword);

function hasFlag(property: Property, flag: string): boolean {
  return property.flags.includes(flag);
}

function isAnyKeyword(property: Property): boolean {
  return property.keywords.has("*");
}

function quoted(text: string): string {
  return `"${text.replaceAll(/["\\]/g, String.raw`\$&`)}"`;
}

function tokenText(token: Token): string {
  switch (token.type) {
    case "space": {
      return " ";
    }
    case "comma": {
      return ",";
    }
    case "number": {
      return token.raw;
    }
    case "hash": {
      return `#${token.value}`;
    }
    case "string": {
      return quoted(token.value);
    }
    case "url": {
      return `url(${token.value})`;
    }
    case "function": {
      return `${token.name}(${serialize(token.args)})`;
    }
    case "block": {
      return `${token.open}${serialize(token.args)}${CLOSE[token.open] ?? ""}`;
    }
    default: {
      return token.value;
    }
  }
}

function serialize(tokens: Array<Token>): string {
  return tokens.map((token) => tokenText(token)).join("");
}

function trim(tokens: Array<Token>): Array<Token> {
  let start = 0;
  let end = tokens.length;
  while (start < end && tokens[start]?.type === "space") start += 1;
  while (end > start && tokens[end - 1]?.type === "space") end -= 1;
  return tokens.slice(start, end);
}

function isVariable(token: Token): boolean {
  return token.type === "function" && token.name.toLowerCase() === "var";
}

function hasVariable(tokens: Array<Token>): boolean {
  return tokens.some(
    (token) =>
      isVariable(token) ||
      ((token.type === "function" || token.type === "block") &&
        hasVariable(token.args)),
  );
}

function reference(token: Token): CSSVariableReferenceValue | null {
  if (token.type !== "function") return null;
  const comma = token.args.findIndex((item) => item.type === "comma");
  const head = comma === -1 ? token.args : token.args.slice(0, comma);
  const [name, extra] = significant(head);
  if (extra != null || name?.type !== "ident" || !name.value.startsWith("--"))
    return null;
  const rest = comma === -1 ? [] : token.args.slice(comma + 1);
  return new CSSVariableReferenceValue(
    name.value,
    rest.length === 0 ? undefined : unparsed(rest),
  );
}

function unparsed(tokens: Array<Token>): CSSUnparsedValue {
  const members: Array<string | CSSVariableReferenceValue> = [];
  const push = (text: string): void => {
    const last = members.at(-1);
    if (typeof last === "string") members[members.length - 1] = last + text;
    else members.push(text);
  };
  const walk = (list: Array<Token>): void => {
    for (const token of list) {
      const variable = isVariable(token) ? reference(token) : null;
      if (variable != null) members.push(variable);
      else if (token.type === "function" || token.type === "block") {
        push(token.type === "function" ? `${token.name}(` : token.open);
        walk(token.args);
        push(token.type === "function" ? ")" : (CLOSE[token.open] ?? ""));
      } else push(tokenText(token));
    }
  };
  walk(tokens);
  return new CSSUnparsedValue(members);
}

function isInRange(property: Property, value: number, unit: string): boolean {
  if (value < 0 && hasFlag(property, "+")) return false;
  if (unit !== "number") return true;
  if (Math.trunc(value) !== value && hasFlag(property, "i")) return false;
  if (value < 1 && hasFlag(property, "1")) return false;
  return !(value > 1000 && hasFlag(property, "k"));
}

function isFraction(property: Property, unit: string): boolean {
  return (
    unit === "percent" &&
    hasFlag(property, "N") &&
    hasFlag(property, "P") &&
    !hasFlag(property, "L")
  );
}

function numberValue(
  property: Property,
  token: Extract<Token, { type: "number" }>,
): CSSStyleValue | null {
  const { value, unit } = token;
  const category = categoryOf(unit);
  const letter = category == null ? null : LETTERS[category];
  if (letter == null) return null;
  const isZeroLength =
    value === 0 && unit === "number" && !hasFlag(property, "N");
  if (isZeroLength && hasFlag(property, "L")) return new CSSUnitValue(0, "px");
  if (isZeroLength && hasFlag(property, "l"))
    return unsupported(token.raw, property.name);
  if (isFraction(property, unit))
    return isInRange(property, value, "number")
      ? new CSSUnitValue(value / 100, "number")
      : null;
  if (hasFlag(property, letter))
    return isInRange(property, value, unit)
      ? new CSSUnitValue(value, unit)
      : null;
  return hasFlag(property, letter.toLowerCase())
    ? unsupported(token.raw, property.name)
    : null;
}

function numericValue(
  property: Property,
  value: CSSNumericValue,
): CSSStyleValue | null {
  const base = baseOf(value);
  const letter = base == null ? null : LETTERS[base];
  if (letter != null && hasFlag(property, letter)) return value;
  if (base == null && isLengthOrPercent(value))
    return hasFlag(property, "L") && hasFlag(property, "P") ? value : null;
  return letter != null && hasFlag(property, letter.toLowerCase())
    ? unsupported(cssomText(value), property.name)
    : null;
}

function urlOf(token: Token): string | null {
  if (token.type === "url") return token.value;
  if (token.type !== "function" || token.name.toLowerCase() !== "url")
    return null;
  const [text, extra] = significant(token.args);
  return extra == null && text?.type === "string" ? text.value : null;
}

function urlValue(property: Property, url: string): CSSStyleValue | null {
  const text = `url(${quoted(url)})`;
  if (hasFlag(property, "I")) return imageValue(text);
  return hasFlag(property, "u") ? unsupported(text, property.name) : null;
}

function identValue(property: Property, ident: string): CSSStyleValue | null {
  const lower = ident.toLowerCase();
  if (isAnyKeyword(property)) return new CSSKeywordValue(ident);
  if (property.keywords.has(lower)) return new CSSKeywordValue(lower);
  return hasFlag(property, "w") || hasFlag(property, "c")
    ? unsupported(ident, property.name)
    : null;
}

function functionValue(property: Property, token: Token): CSSStyleValue | null {
  if (token.type !== "function") return null;
  if (MATH_FUNCTIONS.has(token.name.toLowerCase())) {
    const value = parseMath(token);
    return value == null ? null : numericValue(property, value);
  }
  return hasFlag(property, "X")
    ? null
    : unsupported(tokenText(token), property.name);
}

function single(property: Property, token: Token): CSSStyleValue | null {
  const url = urlOf(token);
  if (url != null) return urlValue(property, url);
  if (token.type === "number") return numberValue(property, token);
  if (token.type === "ident") return identValue(property, token.value);
  if (token.type === "function") return functionValue(property, token);
  const flag = { string: "q", hash: "c" }[token.type as string];
  return flag != null && hasFlag(property, flag)
    ? unsupported(tokenText(token), property.name)
    : null;
}

function numeric(token: Token | undefined): CSSNumericValue | null {
  if (token?.type === "number")
    return categoryOf(token.unit) == null
      ? null
      : new CSSUnitValue(token.value, token.unit);
  return token == null ? null : parseMath(token);
}

function zero(
  value: CSSNumericValue | null,
  unit: string,
): CSSNumericValue | null {
  return value instanceof CSSUnitValue &&
    value.unit === "number" &&
    value.value === 0
    ? new CSSUnitValue(0, unit)
    : value;
}

function factor(value: CSSNumericValue | null): CSSNumericValue | null {
  return value instanceof CSSUnitValue && value.unit === "percent"
    ? new CSSUnitValue(value.value / 100, "number")
    : value;
}

function matrixArgs(values: Array<CSSNumericValue | null>): Array<number> {
  return values.map((value) => {
    if (!(value instanceof CSSUnitValue) || value.unit !== "number")
      throw new TypeError("Invalid matrix");
    return value.value;
  });
}

function component(token: Token): CSSTransformComponent | null {
  if (token.type !== "function") return null;
  const args = splitArgs(token.args).map((arg) => {
    const [only, extra] = significant(arg);
    return extra == null ? only : undefined;
  });
  const count = args.length;
  const raw = args.map((arg) => numeric(arg));
  const px = (index: number): CSSNumericValue | null =>
    zero(raw[index] ?? null, "px");
  const deg = (index: number): CSSNumericValue | null =>
    zero(raw[index] ?? null, "deg");
  const num = (index: number): CSSNumericValue | null =>
    factor(raw[index] ?? null);
  const none = new CSSUnitValue(0, "px");
  const one = new CSSUnitValue(1, "number");
  const nothing = new CSSUnitValue(0, "number");
  const build: Record<string, [Array<number>, () => CSSTransformComponent]> = {
    translate: [
      [1, 2],
      () => new CSSTranslate(px(0), count === 2 ? px(1) : none),
    ],
    translatex: [[1], () => new CSSTranslate(px(0), none)],
    translatey: [[1], () => new CSSTranslate(none, px(0))],
    translatez: [[1], () => new CSSTranslate(none, none, px(0))],
    translate3d: [[3], () => new CSSTranslate(px(0), px(1), px(2))],
    rotate: [[1], () => new CSSRotate(deg(0))],
    rotatex: [[1], () => new CSSRotate(one, nothing, nothing, deg(0))],
    rotatey: [[1], () => new CSSRotate(nothing, one, nothing, deg(0))],
    rotatez: [[1], () => new CSSRotate(nothing, nothing, one, deg(0))],
    rotate3d: [[4], () => new CSSRotate(num(0), num(1), num(2), deg(3))],
    scale: [[1, 2], () => new CSSScale(num(0), num(count === 2 ? 1 : 0))],
    scalex: [[1], () => new CSSScale(num(0), one)],
    scaley: [[1], () => new CSSScale(one, num(0))],
    scalez: [[1], () => new CSSScale(one, one, num(0))],
    scale3d: [[3], () => new CSSScale(num(0), num(1), num(2))],
    skew: [
      [1, 2],
      () =>
        new CSSSkew(deg(0), count === 2 ? deg(1) : new CSSUnitValue(0, "deg")),
    ],
    skewx: [[1], () => new CSSSkewX(deg(0))],
    skewy: [[1], () => new CSSSkewY(deg(0))],
    perspective: [
      [1],
      () => {
        const [arg] = args;
        return new CSSPerspective(
          arg?.type === "ident" ? new CSSKeywordValue(arg.value) : px(0),
        );
      },
    ],
    matrix: [[6], () => new CSSMatrixComponent(new DOMMatrix(matrixArgs(raw)))],
    matrix3d: [
      [16],
      () => new CSSMatrixComponent(new DOMMatrix(matrixArgs(raw))),
    ],
  };
  const entry = build[token.name.toLowerCase()];
  if (entry == null || args.includes(undefined) || !entry[0].includes(count))
    return null;
  try {
    return entry[1]();
  } catch {
    return null;
  }
}

function transformValue(tokens: Array<Token>): CSSTransformValue | null {
  const list: Array<CSSTransformComponent> = [];
  for (const token of tokens) {
    const item = component(token);
    if (item == null) return null;
    list.push(item);
  }
  return list.length === 0 ? null : new CSSTransformValue(list);
}

const EDGES: Record<string, [string, number]> = {
  left: ["x", 0],
  right: ["x", 100],
  top: ["y", 0],
  bottom: ["y", 100],
  center: ["center", 50],
};

type Edge = { axis: string; percent: number; offset: CSSNumericValue | null };

const CENTER: Edge = { axis: "center", percent: 50, offset: null };

function offset(token: Token | undefined): CSSNumericValue | null {
  const value = zero(numeric(token), "px");
  return value != null && isLengthOrPercent(value) ? value : null;
}

function edgeValue(edge: Edge): CSSNumericValue {
  const { offset: length, percent } = edge;
  if (length == null) return new CSSUnitValue(percent, "percent");
  if (percent === 0) return length;
  return new CSSMathSum(
    new CSSUnitValue(100, "percent"),
    length instanceof CSSUnitValue
      ? new CSSUnitValue(-length.value, length.unit)
      : new CSSMathNegate(length),
  );
}

function readEdges(tokens: Array<Token>): Array<Edge> | null {
  const edges: Array<Edge> = [];
  for (const token of tokens) {
    const word =
      token.type === "ident" ? EDGES[token.value.toLowerCase()] : undefined;
    const length = word == null ? offset(token) : null;
    const last = edges.at(-1);
    if (word != null)
      edges.push({ axis: word[0], percent: word[1], offset: null });
    else if (length == null) return null;
    else if (
      tokens.length > 2 &&
      last?.offset === null &&
      last.axis !== "center"
    )
      last.offset = length;
    else edges.push({ axis: "value", percent: 0, offset: length });
  }
  return edges;
}

function positionValue(tokens: Array<Token>): CSSPositionValue | null {
  const [first, second, extra] = readEdges(tokens) ?? [];
  if (first == null || extra != null) return null;
  const pair =
    second == null
      ? first.axis === "y"
        ? [CENTER, first]
        : [first, CENTER]
      : [first, second];
  const [x, y] =
    pair[0]?.axis === "y" || pair[1]?.axis === "x" ? pair.toReversed() : pair;
  if (x == null || y == null || x.axis === "y" || y.axis === "x") return null;
  try {
    return new CSSPositionValue(edgeValue(x), edgeValue(y));
  } catch {
    return null;
  }
}

function parseItem(
  property: Property,
  tokens: Array<Token>,
): CSSStyleValue | null {
  const list = significant(tokens);
  const [first, second] = list;
  if (first == null) return null;
  if (
    hasFlag(property, "X") &&
    list.every((token) => token.type === "function")
  )
    return transformValue(list);
  const position = hasFlag(property, "O") ? positionValue(list) : null;
  if (position != null) return position;
  if (second == null) return single(property, first);
  const text = serialize(tokens);
  const isTyped = /[LPNATFDIXO]/.test(property.flags);
  if (!hasFlag(property, "m"))
    return isTyped ? null : unsupported(text, property.name);
  const isPair =
    isTyped && list.length === 2 && tokenText(first) === tokenText(second);
  return isPair ? single(property, first) : unsupported(text, property.name);
}

function parseValues(
  property: Property,
  text: string,
): Array<CSSStyleValue> | null {
  const tokens = tokenize(text);
  const trimmed = tokens == null ? [] : trim(tokens);
  if (trimmed.length === 0) return null;
  if (property.custom) return [unparsed(trimmed)];
  if (hasVariable(trimmed))
    return [
      property.shorthand
        ? unsupported(serialize(trimmed), property.name)
        : unparsed(trimmed),
    ];
  const [only, extra] = significant(trimmed);
  const word = only?.type === "ident" ? only.value.toLowerCase() : "";
  if (extra == null && WIDE.has(word)) return [new CSSKeywordValue(word)];
  if (property.shorthand)
    return [unsupported(serialize(trimmed), property.name)];
  const items = hasFlag(property, ",")
    ? splitArgs(trimmed).map((item) => trim(item))
    : [trimmed];
  const out: Array<CSSStyleValue> = [];
  for (const item of items) {
    const value = parseItem(property, item);
    if (value == null) return null;
    out.push(value);
  }
  return out;
}

function reify(property: Property, text: string): Array<CSSStyleValue> {
  return parseValues(property, text) ?? [unsupported(text, property.name)];
}

function isSole(value: CSSStyleValue): boolean {
  return (
    value instanceof CSSUnparsedValue ||
    (value instanceof CSSKeywordValue && WIDE.has(value.value.toLowerCase()))
  );
}

function keywordText(
  property: Property,
  value: CSSKeywordValue,
): string | null {
  const lower = value.value.toLowerCase();
  if (WIDE.has(lower)) return lower;
  if (property.custom || property.shorthand) return null;
  if (isAnyKeyword(property)) return value.toString();
  return property.keywords.has(lower) ? lower : null;
}

function numericText(
  property: Property,
  value: CSSNumericValue,
): string | null {
  const base =
    value instanceof CSSUnitValue ? categoryOf(value.unit) : baseOf(value);
  const letter = base == null ? null : LETTERS[base];
  if (letter == null || !hasFlag(property, letter)) return null;
  if (!(value instanceof CSSUnitValue)) return cssomText(value);
  const text = value.toString();
  return isInRange(property, value.value, value.unit) ? text : `calc(${text})`;
}

const VALUE_FLAGS: Array<
  [abstract new (...args: Array<never>) => object, string]
> = [
  [CSSImageValue, "I"],
  [CSSTransformValue, "X"],
  [CSSPositionValue, "O"],
];

function typedText(property: Property, value: CSSStyleValue): string | null {
  if (value instanceof CSSUnparsedValue) return value.toString();
  if (value instanceof CSSKeywordValue) return keywordText(property, value);
  const owner = ownerOf(value);
  if (owner != null) return owner === property.name ? value.toString() : null;
  if (property.custom || property.shorthand) return null;
  if (value instanceof CSSNumericValue) return numericText(property, value);
  const flag = VALUE_FLAGS.find(([type]) => value instanceof type)?.[1];
  return flag != null && hasFlag(property, flag) ? value.toString() : null;
}

function itemsFor(
  property: Property,
  values: Array<unknown>,
): Array<CSSStyleValue> | null {
  const out: Array<CSSStyleValue> = [];
  for (const value of values) {
    if (value instanceof CSSStyleValue) {
      out.push(value);
      continue;
    }
    if (typeof value !== "string" && property.custom) return null;
    const parsed = parseValues(property, String(value));
    if (parsed == null) return null;
    out.push(...parsed);
  }
  const isList = hasFlag(property, ",") && out.every((item) => !isSole(item));
  return isList || out.length <= 1 ? out : null;
}

function textsFor(
  property: Property,
  items: Array<CSSStyleValue>,
): string | null {
  const texts: Array<string> = [];
  for (const item of items) {
    const text = typedText(property, item);
    if (text == null) return null;
    texts.push(text);
  }
  return texts.length === 0 ? null : texts.join(", ");
}

function textFor(property: Property, values: Array<unknown>): string | null {
  const [only, extra] = values;
  if (typeof only === "string" && extra === undefined && property.custom)
    return only.trim() === "" ? null : only.trim();
  const items = itemsFor(property, values);
  return items == null ? null : textsFor(property, items);
}

const TOKEN = Symbol("style-map");
const styles = new WeakMap<object, CSSStyleDeclaration>();
const maps = new WeakMap<object, StylePropertyMap>();

function styleOf(map: unknown): CSSStyleDeclaration {
  const style = typeof map === "object" && map != null ? styles.get(map) : null;
  if (style == null) throw new TypeError("Illegal invocation");
  return style;
}

function named(
  context: string,
  name: unknown,
  word = "propertyName",
): Property {
  const property = resolve(String(name));
  if (property == null)
    throw new TypeError(
      `Failed to ${context}: Invalid ${word}: ${String(name)}`,
    );
  return property;
}

function entriesOf(
  style: CSSStyleDeclaration,
): Array<[string, Array<CSSStyleValue>]> {
  const out = new Map<string, Array<CSSStyleValue>>();
  for (const name of style) {
    const property = resolve(name);
    if (property != null && !out.has(property.name))
      out.set(property.name, reify(property, style.getPropertyValue(name)));
  }
  return [...out];
}

function readOnly(method: string): string {
  return `execute '${method}' on 'StylePropertyMapReadOnly'`;
}

function current(
  style: CSSStyleDeclaration,
  property: Property,
): Array<CSSStyleValue> {
  const text = style.getPropertyValue(property.name);
  return text === "" ? [] : reify(property, text);
}

function lookup(
  map: unknown,
  method: string,
  args: Array<unknown>,
): Array<CSSStyleValue> {
  const style = styleOf(map);
  const context = readOnly(method);
  if (args.length === 0) throw missing(context, 1, 0);
  return current(style, named(context, args[0]));
}

const iterators = new WeakMap<
  object,
  { items: Array<unknown>; index: number }
>();

const ITERATOR_PROTOTYPE = Object.create(
  Reflect.getPrototypeOf(Reflect.getPrototypeOf([][Symbol.iterator]()) ?? {}),
  {
    next: {
      configurable: true,
      enumerable: true,
      writable: true,
      value: function next(this: unknown): { done: boolean; value: unknown } {
        const state =
          typeof this === "object" && this != null ? iterators.get(this) : null;
        if (state == null) throw new TypeError("Illegal invocation");
        if (state.index >= state.items.length)
          return { done: true, value: undefined };
        const value = state.items[state.index];
        state.index += 1;
        return { done: false, value };
      },
    },
    [Symbol.toStringTag]: {
      configurable: true,
      value: "StylePropertyMapReadOnly Iterator",
    },
  },
) as object;

function iterator(items: Array<unknown>): object {
  const result = Object.create(ITERATOR_PROTOTYPE) as object;
  iterators.set(result, { items, index: 0 });
  return result;
}

export class StylePropertyMapReadOnly {
  constructor(...args: Array<unknown>) {
    const [token, element, style] = args;
    if (token !== TOKEN || !(element instanceof Object))
      throw new TypeError(
        `Failed to construct '${new.target.name}': Illegal constructor`,
      );
    styles.set(
      this,
      (style ?? Reflect.get(element, "style")) as CSSStyleDeclaration,
    );
  }

  get size(): number {
    return entriesOf(styleOf(this)).length;
  }

  get(...args: Array<unknown>): CSSStyleValue | undefined {
    return lookup(this, "get", args)[0];
  }

  getAll(...args: Array<unknown>): Array<CSSStyleValue> {
    return lookup(this, "getAll", args);
  }

  has(...args: Array<unknown>): boolean {
    return lookup(this, "has", args).length > 0;
  }

  entries(): object {
    return iterator(entriesOf(styleOf(this)));
  }

  keys(): object {
    return iterator(entriesOf(styleOf(this)).map(([name]) => name));
  }

  values(): object {
    return iterator(entriesOf(styleOf(this)).map(([, values]) => values));
  }

  forEach(...args: Array<unknown>): void {
    const style = styleOf(this);
    const context = readOnly("forEach");
    if (args.length === 0) throw missing(context, 1, 0);
    const [callback, thisArg] = args;
    if (typeof callback !== "function")
      throw new TypeError(
        `Failed to ${context}: parameter 1 is not of type 'Function'.`,
      );
    for (const [name, values] of entriesOf(style))
      Reflect.apply(callback, thisArg, [values, name, this]);
  }
}

function writing(method: string): string {
  return `execute '${method}' on 'StylePropertyMap'`;
}

function failure(context: string, message: string): TypeError {
  return new TypeError(`Failed to ${context}: ${message}`);
}

function appendable(
  context: string,
  property: Property,
  existing: Array<CSSStyleValue>,
): void {
  const [head] = existing;
  if (property.custom)
    throw failure(context, "Appending to custom properties is not supported");
  if (property.shorthand || !hasFlag(property, ","))
    throw failure(context, "Property does not support multiple values");
  if (head instanceof CSSUnparsedValue)
    throw failure(
      context,
      "Cannot append to a list containing a variable reference",
    );
  if (head != null && isSole(head))
    throw failure(context, "Cannot append to something that is not a list");
}

export class StylePropertyMap extends StylePropertyMapReadOnly {
  set(...args: Array<unknown>): void {
    const style = styleOf(this);
    const context = writing("set");
    if (args.length === 0) throw missing(context, 1, 0);
    const property = named(context, args[0]);
    const text = textFor(property, args.slice(1));
    if (text == null) throw failure(context, "Invalid type for property");
    style.setProperty(property.name, text);
  }

  append(...args: Array<unknown>): void {
    const style = styleOf(this);
    const context = writing("append");
    if (args.length === 0) throw missing(context, 1, 0);
    const property = named(context, args[0]);
    const values = args.slice(1);
    if (values.length === 0) return;
    const existing = current(style, property);
    appendable(context, property, existing);
    const items = itemsFor(property, values);
    const text =
      items == null || items.some((item) => isSole(item))
        ? null
        : textsFor(property, [...existing, ...items]);
    if (text == null) throw failure(context, "Invalid type for property");
    style.setProperty(property.name, text);
  }

  delete(...args: Array<unknown>): void {
    const style = styleOf(this);
    const context = writing("delete");
    if (args.length === 0) throw missing(context, 1, 0);
    style.removeProperty(named(context, args[0], "property name").name);
  }

  clear(): void {
    const style = styleOf(this);
    if (style.length > 0) style.cssText = "";
  }
}

webIdl(StylePropertyMapReadOnly, "StylePropertyMapReadOnly", 0, {
  get: 1,
  getAll: 1,
  has: 1,
  forEach: 1,
});
webIdl(StylePropertyMap, "StylePropertyMap", 0, {
  append: 1,
  delete: 1,
  set: 1,
});
Object.defineProperty(StylePropertyMapReadOnly.prototype, Symbol.iterator, {
  configurable: true,
  writable: true,
  value: Reflect.get(StylePropertyMapReadOnly.prototype, "entries"),
});

function parseWith(method: string, args: Array<unknown>): unknown {
  const context = `execute '${method}' on 'CSSStyleValue'`;
  if (args.length < 2) throw missing(context, 2, args.length);
  const [name, text] = args.map(String);
  const property = resolve(name ?? "");
  if (property == null) throw failure(context, "Invalid property name");
  const values = parseValues(property, text ?? "");
  if (values == null)
    throw failure(
      context,
      `The value provided ('${text}') could not be parsed as a '${name}'.`,
    );
  return method === "parse" ? values[0] : values;
}

const PARSERS = {
  parse(...args: Array<unknown>): unknown {
    return parseWith("parse", args);
  },
  parseAll(...args: Array<unknown>): unknown {
    return parseWith("parseAll", args);
  },
};

for (const [method, run] of Object.entries(PARSERS))
  Object.defineProperty(CSSStyleValue, method, {
    configurable: true,
    enumerable: true,
    writable: true,
    value: Object.defineProperty(run, "length", { value: 2 }),
  });

const computedMaps = new WeakMap<object, StylePropertyMapReadOnly>();

export function installStyleMaps(
  computed: (element: SNElement) => CSSStyleDeclaration,
): Record<string, unknown> {
  Object.defineProperty(SNElement.prototype, "computedStyleMap", {
    configurable: true,
    enumerable: true,
    writable: true,
    value: function computedStyleMap(this: unknown): StylePropertyMapReadOnly {
      if (!(this instanceof SNElement))
        throw new TypeError("Illegal invocation");
      let map = computedMaps.get(this);
      if (map == null) {
        map = new StylePropertyMapReadOnly(TOKEN, this, computed(this));
        computedMaps.set(this, map);
      }
      return map;
    },
  });
  for (const name of ["HTMLElement", "SVGElement", "MathMLElement"]) {
    const type = interfaces.named(name);
    const getter = function (this: unknown): StylePropertyMap {
      if (!(this instanceof type)) throw new TypeError("Illegal invocation");
      let map = maps.get(this);
      if (map == null) {
        map = new StylePropertyMap(TOKEN, this);
        maps.set(this, map);
      }
      return map;
    };
    Object.defineProperty(getter, "name", { value: "get attributeStyleMap" });
    Object.defineProperty(type.prototype, "attributeStyleMap", {
      configurable: true,
      enumerable: true,
      get: getter,
    });
  }
  return { StylePropertyMapReadOnly, StylePropertyMap, ...typedOmGlobals };
}
