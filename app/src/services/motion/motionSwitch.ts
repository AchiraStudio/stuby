/*
 * A PostCSS step for the build: turns `@media (prefers-reduced-motion: …)` blocks into rules gated on
 * <html data-motion>, so the app's own Animations setting decides instead of only the device.
 * The gate is wrapped in :where(), which adds no specificity: every rule keeps winning or losing
 * exactly as it did inside the media query.
 */
const QUERY = /^\(\s*prefers-reduced-motion\s*:\s*(no-preference|reduce)\s*\)$/;

export function gateSelector(selector: string, value: 'on' | 'off'): string {
  const gate = `:where([data-motion='${value}'])`;
  for (const root of [':global(:root', ':root', 'html']) {
    if (selector.startsWith(root)) return `${root}${gate}${selector.slice(root.length)}`;
  }
  return `:where(:root[data-motion='${value}']) ${selector}`;
}

interface RuleNode {
  selectors: string[];
  parent?: { type: string; name?: string };
}
interface AtRuleNode {
  params: string;
  nodes?: unknown[];
  walkRules(visit: (rule: RuleNode) => void): void;
  replaceWith(nodes: unknown): void;
}
interface RootNode {
  walkAtRules(name: string, visit: (at: AtRuleNode) => void): void;
}

export const motionSwitch = {
  postcssPlugin: 'stuby-motion-switch',
  OnceExit(root: RootNode) {
    root.walkAtRules('media', (at) => {
      const match = QUERY.exec(at.params.trim());
      if (!match) return;
      const value = match[1] === 'reduce' ? 'off' : 'on';
      at.walkRules((rule) => {
        // The steps of a @keyframes block are not selectors.
        if (rule.parent?.type === 'atrule' && /keyframes$/.test(rule.parent.name ?? '')) return;
        rule.selectors = rule.selectors.map((s) => gateSelector(s, value));
      });
      at.replaceWith(at.nodes);
    });
  },
};
