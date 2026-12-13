---
name: Technical Companion
colors:
  surface: '#101116'
  surface-dim: '#090a0d'
  surface-container: '#14161b'
  surface-container-high: '#191b21'
  on-surface: '#e7e2d8'
  on-surface-variant: '#aaa69d'
  outline: '#3a3e47'
  outline-variant: '#282b33'
  primary: '#c9a85e'
  on-primary: '#13100b'
  secondary: '#a9823d'
  error: '#ffb4ab'
  success: '#a8d997'
  background: '#090a0d'
  on-background: '#e7e2d8'
typography:
  headline-xl: { fontFamily: Dignitary Grandeur, fontSize: 32px, fontWeight: '600', lineHeight: 40px, letterSpacing: -0.02em }
  headline-xl-mobile: { fontFamily: Dignitary Grandeur, fontSize: 24px, fontWeight: '600', lineHeight: 32px, letterSpacing: -0.01em }
  headline-lg: { fontFamily: Inter, fontSize: 22px, fontWeight: '600', lineHeight: 28px, letterSpacing: -0.015em }
  headline-md: { fontFamily: Inter, fontSize: 16px, fontWeight: '600', lineHeight: 22px, letterSpacing: -0.01em }
  body-lg: { fontFamily: Inter, fontSize: 15px, fontWeight: '400', lineHeight: 22px }
  body-md: { fontFamily: Inter, fontSize: 13px, fontWeight: '400', lineHeight: 18px }
  body-sm: { fontFamily: Inter, fontSize: 12px, fontWeight: '400', lineHeight: 16px }
  code-lg: { fontFamily: JetBrains Mono, fontSize: 14px, fontWeight: '500', lineHeight: 20px }
  code-md: { fontFamily: JetBrains Mono, fontSize: 12px, fontWeight: '400', lineHeight: 18px }
  code-sm: { fontFamily: JetBrains Mono, fontSize: 11px, fontWeight: '400', lineHeight: 15px }
  label-md: { fontFamily: JetBrains Mono, fontSize: 11px, fontWeight: '500', lineHeight: 14px, letterSpacing: 0.04em }
  label-sm: { fontFamily: JetBrains Mono, fontSize: 10px, fontWeight: '500', lineHeight: 12px, letterSpacing: 0.06em }
rounded:
  sm: 0.125rem
  DEFAULT: 0.25rem
  md: 0.375rem
  lg: 0.5rem
  xl: 0.75rem
spacing:
  gutter: 1rem
  gutter-desktop: 1.25rem
  margin: 1rem
  margin-desktop: 1.5rem
  space-xs: 0.25rem
  space-sm: 0.5rem
  space-md: 0.75rem
  space-lg: 1.25rem
  space-xl: 1.75rem
---

## Brand & Style

Regexile is a zero-noise utility for second-monitor use during Path of Exile 2 play. Its visual language combines developer-tool precision with subtle grim-fantasy editorial discipline. Geometry is crisp and measured, surfaces stay close to charcoal black, and a single muted antique-gold accent handles interaction, value, and structural anchors.

Avoid synthetic sci-fi HUD styling, faux telemetry, excessive glow, ornate fantasy treatment, glassmorphism, consumer-app pills, and decorative shadows.

## Colors

Use the CSS custom properties in `app/globals.css` as the implementation reference. Gold carries primary actions and selection. Keep danger and success tints subtle and pair each with a text label. Use the brighter error and success colors from `app/tools.css` for text. Muted metadata uses #969187 on charcoal.

## Typography

Inter drives navigation, descriptions, and controls. Dignitary Grandeur is self-hosted in regular and bold for primary headings and farm names. Keep [the bundled license](public/fonts/dignitary-grandeur-LICENSE.txt) with the original font files. It permits web and app use and requires keeping the notice on redistribution. Cormorant Garamond and Georgia provide fallbacks. JetBrains Mono is reserved for regexes, modifier text, counts, keybindings, and technical metadata. Short micro-labels may use uppercase with modest tracking.

## Layout & Spacing

Use a strict 4px baseline. At desktop widths, use a fixed 280–320px sidebar with a fluid workspace and 20px gutters. Between 768px and 1279px, compress outer margins to 16px. At the 54.6875rem breakpoint and below, use a single-column stream and an accessible slide-over navigation drawer.

Use 4px and 8px spacing within compact reference controls, 8px for related metadata, and 20px between logical blocks. Density should favor rapid scanning without reducing readability.

## Elevation & Depth

Establish depth through tonal layers and 1px structural lines. Primary cards and rows have no shadow. Overlays may use `0 8px 24px -4px rgba(0, 0, 0, 0.65)`. Focus uses a restrained antique-gold outline or inset ring.

## Shapes

Inputs, buttons, chips, and rows use a 4px radius. Structural panes use 6px. Code badges may use 3px. Avoid fully rounded pills.

## Components

### Buttons

Use antique gold and dark text for the primary action. Secondary actions use charcoal with a structural border. Keep a visible focus ring and allow 44px for touch actions on narrow screens.

### Text Inputs & Regex Pattern Bars

Use a 34px inset surface with a 1px border and 4px radius. Regex typography is monospaced and antique gold. Focus changes the border to gold. Long expressions wrap visually with pre-wrap and overflow-wrap. Copy uses the original string. Wide comparison tables scroll inside their own containers. The document must fit the viewport at 320 CSS pixels.

### Reference Chips & Filter Tags

Use 11px monospaced labels, 22px height, 3px radius, a secondary surface, and a structural border. Active and value states use a restrained gold tint.

### Scannable Reference Lists

Use compact header bands, thin row separators, and tonal hover states. Copy indicators change to success green after activation.

### Segmented Selectors

Use a canvas container with 2px internal padding. Active items use the elevated surface, off-white text, and a structural border.

### Cards & Group Panels

Use the primary surface, a 1px structural border, and a 4px radius. Header bands may use an internal bottom border and 8px by 12px padding.

### Inspection and navigation

The native modal dialog opens from an explicit control, keeps the close action visible and restores focus on dismissal. Use a bottom sheet on narrow screens. A brief hover hint can duplicate visible content. Controls belong in the inspector. The passive map has keyboard controls and a searchable list. Missing icons use plain markers.

Catalog and guide search share aliases and deep links into matching sections. Public filter choices belong in browser history. Private workspace search stays in memory. Keyboard shortcuts yield to editing fields, open dialogs and navigation drawers.

### Private tools

Keep snapshots, candidate choices and plan changes in compact rows. Label the source context and show known, missing and partial results in text. Keep comparison columns aligned. Stack swap fields on phones and let long names wrap. Large tree files, farm planning and regex composition load on demand. Avoid movement when reduced motion is requested.

Keep the selected build and the active assistant context distinguishable. Show a compact heading and the human-readable skill name beside a custom group label. Use tabular numerals, explicit signs for differences and a named change column. Preserve readable four-column results for short numbers at 320 CSS pixels and allow local table scrolling for longer values. Highlight unmet requirements in text. In the passive map, use a dashed ring for allocations outside the active weapon set and expose the same assignment in the searchable list.
