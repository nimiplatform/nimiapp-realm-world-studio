import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const shellLayoutSource = () =>
  readFileSync(join(process.cwd(), 'src/shell/renderer/app-shell/shell-layout.tsx'), 'utf8');

const languageSwitcherSource = () =>
  readFileSync(join(process.cwd(), 'src/shell/renderer/app-shell/language-switcher.tsx'), 'utf8');

const rendererStylesSource = () =>
  readFileSync(join(process.cwd(), 'src/shell/renderer/styles.css'), 'utf8');

const rendererEntrySource = () =>
  readFileSync(join(process.cwd(), 'src/shell/renderer/mount-studio.tsx'), 'utf8');

describe('Studio shell kit boundary', () => {
  it('uses governed kit primitives and v7 app-shell pills for shell chrome', () => {
    const source = shellLayoutSource();

    expect(source).toContain('variant="minimal"');
    expect(source).toContain('<nimi-model-pill slot-id="main"');
    expect(source).toContain('<nimi-status-pill');
    expect(source).toContain('LanguageSwitcher');
    expect(source).not.toContain('useNimiAppSession');
    expect(source).not.toContain('@nimiplatform/app-shell/runtime');
  });

  it('uses kit SegmentedControl for the bilingual language switcher', () => {
    const source = languageSwitcherSource();

    expect(source).toContain('SegmentedControl');
    expect(source).toContain("value: 'en'");
    expect(source).toContain("value: 'zh-CN'");
  });

  it('does not keep an app-local account menu state machine', () => {
    const source = shellLayoutSource();

    expect(source).not.toContain('document.addEventListener');
    expect(source).not.toContain('requestAnimationFrame');
    expect(source).not.toContain('ras-avatar-menu--closed');
    expect(source).not.toContain('onTransitionEnd');
  });

  it('exposes creator-world navigation without public showcase tooling', () => {
    const source = shellLayoutSource();

    expect(source).toContain("to: '/worlds'");
    expect(source).toContain("to: '/worlds?tab=drafts'");
    expect(source).not.toContain("to: '/settings'");
    expect(source).not.toContain("to: '/discover'");
    expect(source).not.toContain("to: '/favorites'");
    expect(source).not.toContain("to: '/messages'");
    expect(source).not.toContain("to: '/friends'");
    expect(source).not.toContain("to: '/ai-config'");
    expect(source).not.toContain("to: '/curation/forge-" + "imported-system'");
    expect(source).not.toContain("to: '/portfolio'");
  });

  it('keeps app CSS scoped to shell/product layout rather than kit primitive forks', () => {
    const styles = rendererStylesSource();

    expect(styles).not.toContain('Kit Button tone polyfill');
    expect(styles).not.toContain('Tailwind arbitrary-value polyfills');
    expect(styles).not.toContain('.nimi-action--primary');
    expect(styles).toContain('@import "./world-studio.css"');
  });

  it('does not use a blank renderer-entry lazy fallback', () => {
    const source = rendererEntrySource();

    expect(source).toContain('LoadingSkeleton');
    expect(source).toContain('fallback={<LoadingSkeleton');
    expect(source).not.toContain('fallback={null}');
  });
});
