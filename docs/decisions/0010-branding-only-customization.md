# ADR 0010: Storefront customization is branding basics only

- **Status:** Accepted
- **Decision date:** 2026-12-07

## Context

Storefronts could be themed deeply (page builder, custom layouts, CSS themes)
or limited to basic branding. Design surface competes directly with catalog
and commerce work.

## Decision

V1 storefront customization is limited to branding basics: store name, slug,
logo, and colors. Custom domains, page builders, and theme editing are
deferred.

## Rationale

- Keeps effort on catalog flexibility and commerce behavior (product principle:
  start focused).
- The storefront renders merchant-defined attributes generically, so branding
  tokens cover most differentiation needs.

## Consequences and mitigations

### Costs

- All v1 stores share one default layout and will look similar.
- Merchants with strong design requirements may churn or ask for CSS access.

### Mitigations

- Make the default theme clean and clearly driven by the store's branding
  tokens.
- Keep the rendering layer isolated so a theme system can be added later
  without touching catalog logic.

## Alternatives not selected

### Drag-and-drop page builder

Large standalone effort with its own data model; explicitly a post-MVP
non-goal.

### Full CSS/theme file editing

Powerful but conflicts with hosted rendering, safety, and support burden.

## Revisit this decision if

- Design differentiation becomes a repeated blocker in merchant interviews.
