import { visit } from 'unist-util-visit';

const CALLOUT_REGEX = /^(NOTE|TIP|INSIGHT|THEOREM|WARNING|FACT(?:\s+\d+)?)(?:\s*\(([^)]+)\))?[:.]\s*/i;

/**
 * Upgrades textbook-style blockquotes starting with `NOTE:`, `TIP:`, `WARNING:`, `THEOREM:`,
 * `INSIGHT:`, or `Fact 1 (...).` into structured editorial marginalia callouts while leaving
 * standard literary quotes as classic book blockquotes.
 */
export function remarkEditorialCallouts() {
  return (tree) => {
    visit(tree, 'blockquote', (node) => {
      const firstChild = node.children?.[0];
      if (!firstChild || firstChild.type !== 'paragraph' || !firstChild.children?.length) {
        return;
      }

      const firstInline = firstChild.children[0];
      if (!firstInline || firstInline.type !== 'text') {
        return;
      }

      const match = firstInline.value.match(CALLOUT_REGEX);
      if (!match) {
        return;
      }

      const rawKind = match[1].toUpperCase();
      const subtitle = match[2] ? match[2].trim() : '';
      const normalizedKind = rawKind.startsWith('FACT')
        ? 'theorem'
        : rawKind.toLowerCase();

      firstInline.value = firstInline.value.slice(match[0].length);
      const labelText = subtitle ? `${rawKind} · ${subtitle}` : rawKind;

      node.data = {
        ...node.data,
        hProperties: {
          ...(node.data?.hProperties ?? {}),
          className: ['editorial-callout', `editorial-callout--${normalizedKind}`],
          'data-callout-label': labelText,
        },
      };
    });
  };
}
