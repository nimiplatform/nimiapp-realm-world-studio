import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('studio platform runtime auth boundary', () => {
  it('uses the Desktop-supervised local-app shell without renderer-owned identity or Runtime authority', () => {
    const studioPlatformSource = readFileSync(
      join(process.cwd(), 'src/shell/renderer/app-shell/studio-platform.ts'),
      'utf8',
    );
    const bootstrapSource = readFileSync(
      join(process.cwd(), 'src/shell/renderer/main.tsx'),
      'utf8',
    );
    const appSource = readFileSync(
      join(process.cwd(), 'src/shell/renderer/App.tsx'),
      'utf8',
    );
    const indexHtmlSource = readFileSync(
      join(process.cwd(), 'src/shell/renderer/index.html'),
      'utf8',
    );
    const appIdentitySource = readFileSync(
      join(process.cwd(), 'src/shell/app-identity.ts'),
      'utf8',
    );
    const viteConfigSource = readFileSync(
      join(process.cwd(), 'vite.config.ts'),
      'utf8',
    );
    const stylesSource = readFileSync(
      join(process.cwd(), 'src/shell/renderer/styles.css'),
      'utf8',
    );
    const combined = `${studioPlatformSource}\n${bootstrapSource}\n${appSource}\n${appIdentitySource}`;

    expect(studioPlatformSource).toContain('return scope.client');
    expect(bootstrapSource).toContain('mountStudio');
    expect(bootstrapSource).not.toContain('createDesktopNimiAppSession');
    expect(indexHtmlSource).toContain('<nimi-shell></nimi-shell>');
    expect(appSource).toContain('waitForNimiShell');
    expect(combined).not.toContain('@nimiplatform/app-shell/runtime');
    expect(appIdentitySource).toContain("'nimi.realm-world-studio'");
    expect(studioPlatformSource).toContain('world-studio-operation-not-in-app-access');
    expect(studioPlatformSource).not.toContain('readInstalledNimiAppLaunchBinding');
    expect(studioPlatformSource).not.toContain('createStudioRealmBridgeOptions');
    expect(studioPlatformSource).not.toContain('realmBaseUrl');
    expect(studioPlatformSource).not.toContain('new Runtime');
    expect(studioPlatformSource).not.toContain('createInstalledNimiAppBootstrap');
    expect(studioPlatformSource).not.toContain('getAccountSessionStatus');
    expect(appIdentitySource).not.toContain('bundled-with-nimi');
    expect(appIdentitySource).not.toContain('.desktop-installed');
    expect(studioPlatformSource).not.toContain('createNimiLocalFirstPartyRuntimeAccountCaller');
    expect(studioPlatformSource).not.toContain('createNimiRuntimeAppSessionMetadataProvider');
    expect(studioPlatformSource).not.toContain('createNimiRuntimeFullAppRegistration');
    expect(studioPlatformSource).not.toContain('createNimiDeveloperRegisteredRuntimeAccountCaller');
    expect(studioPlatformSource).not.toContain('getAccessToken');
    expect(studioPlatformSource).not.toContain('createRealmFetchTransport');
    expect(studioPlatformSource).not.toContain('authorization: `Bearer');
    expect(studioPlatformSource).not.toContain('local-developer');
    expect(combined).not.toContain('DEFAULT_REALM_BASE_URL');
    expect(combined).not.toContain('localhost:3002');
    expect(combined).not.toContain('VITE_NIMI_REALM_BASE_URL');
    expect(combined).not.toContain('VITE_REALM_BASE_URL');
    expect(combined).not.toContain('NIMI_REALM_URL');
    expect(combined).not.toContain('resolveStudioRealmBaseUrl');
    expect(bootstrapSource).not.toContain('getStudioRuntimeDefaults');
    expect(bootstrapSource).not.toContain('runtimeDefaults.realm?.realmBaseUrl');
    expect(viteConfigSource).not.toMatch(/nimiSdkSourceRoot|nimiKitSourceRoot|nimiRepoRoot/);
    expect(viteConfigSource).toContain('nimiAppVitePlugin');
    expect(viteConfigSource).toContain('exclude: [');
    expect(viteConfigSource).toContain("'@nimiplatform/app-shell'");
    expect(viteConfigSource).toContain("'@nimiplatform/sdk/runtime'");
    expect(viteConfigSource).toContain("'@nimiplatform/kit/shell/renderer/bootstrap'");
    expect(viteConfigSource).not.toMatch(/include:\s*\[[^\]]*'@nimiplatform\/sdk\/runtime'/);
    expect(viteConfigSource).not.toMatch(/include:\s*\[[^\]]*'@nimiplatform\/kit\/shell\/renderer\/bootstrap'/);
    expect(stylesSource).toContain('@source "../../../node_modules/@nimiplatform/kit/dist/**/*.{js,mjs}";');
  });
});
