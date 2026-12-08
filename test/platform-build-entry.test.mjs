import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { build } from 'vite';
import { hostedWebViteConfig } from '@nimiplatform/app-tools/web/release';

const root = fileURLToPath(new URL('../', import.meta.url));
const workspaceYamlPath = path.join(root, 'pnpm-workspace.yaml');
const hasLocalNimiOverrides = existsSync(workspaceYamlPath)
  && /@nimiplatform\/[^\n]*file:/u.test(readFileSync(workspaceYamlPath, 'utf8'));

const EXPECTED_WEB_BUNDLE_MANIFEST = {
  format: 'nimi.web-bundle/v1',
  app_id: 'nimi.realm-world-studio',
  slug: 'realm-world-studio',
  version: '0.1.7',
  client_id: 'nimi.realm-world-studio.web',
  origin: 'https://realm-world-studio.nimi.xyz',
  redirect_uri: 'https://realm-world-studio.nimi.xyz/',
  official_web_url: 'https://nimi.ai',
  realm_environment_id: 'production',
  entry: 'index.html',
  carriers: ['managed-web', 'web'],
  surface_tone: 'auto',
  access_mode: 'auth-required',
  app_access: ['realm.data', 'runtime.consume', 'app.activity'],
  ai_slots: [
    {
      slot_id: 'main',
      capability_contract: 'text.generate',
      label: 'Worldbuilding',
      description: 'World settings, character concepts, and consistency reviews',
      required: true,
    },
  ],
  capability_contract_refs: ['text.generate'],
  shell_bootstrap: {
    appId: 'nimi.realm-world-studio',
    slug: 'realm-world-studio',
    displayName: 'Realm World Studio',
    clientId: 'nimi.realm-world-studio.web',
    officialWebBaseUrl: 'https://nimi.ai',
    realmEnvironmentId: 'production',
    accessMode: 'auth-required',
    surfaceTone: 'auto',
    aiSlots: [
      {
        slotId: 'main',
        capabilityContract: 'text.generate',
        label: 'Worldbuilding',
        description: 'World settings, character concepts, and consistency reviews',
        required: true,
      },
    ],
    remoteAccess: { mode: 'direct' },
  },
};

async function withEnv(overrides, fn) {
  const previous = new Map();
  for (const [key, value] of Object.entries(overrides)) {
    previous.set(key, process.env[key]);
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  try {
    return await fn();
  } finally {
    for (const [key, value] of previous.entries()) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

test('web build uses the unified v7 app-shell entry without bundling shell runtime', async () => {
  const result = await withEnv({ NIMI_DEV_REALM: 'local' }, () =>
    build({
      configFile: path.join(root, 'vite.web.config.ts'),
      mode: 'web',
      logLevel: 'silent',
      build: { write: false, minify: false },
    }),
  );
  const bundles = Array.isArray(result) ? result : [result];
  const output = bundles.flatMap(bundle => bundle.output);
  const modules = output
    .filter(item => item.type === 'chunk')
    .flatMap(chunk => Object.keys(chunk.modules))
    .map(id => id.replaceAll('\\', '/'));
  assert.ok(modules.some(id => id.endsWith('/src/shell/renderer/main.tsx')), 'unified renderer entry was not bundled');
  assert.ok(!modules.some(id => id.includes('@nimiplatform/app-shell/dist/runtime')), 'app-shell runtime leaked into non-native web bundle');
  const htmlAsset = output.find(item => item.type === 'asset' && item.fileName === 'index.html');
  assert.ok(htmlAsset && typeof htmlAsset.source === 'string' && htmlAsset.source.includes('<nimi-shell></nimi-shell>'), 'index.html missing <nimi-shell>');
});

test('web hosted release build enforces published dependencies and projects World Studio v2 bundle identity', async () => {
  if (hasLocalNimiOverrides) {
    await assert.rejects(
      withEnv(
        { NIMI_DEV_REALM: undefined, NIMI_WEB_VERSION: '0.1.7', NIMI_WEB_ARCHIVE: undefined },
        () =>
          build({
            configFile: path.join(root, 'vite.web.config.ts'),
            mode: 'web-release',
            logLevel: 'silent',
            build: { write: false, minify: false },
          }),
      ),
      /Production release preflight requires published Nimi dependencies/,
    );
    const manifestYaml = readFileSync(path.join(root, 'nimi.app.yaml'), 'utf8');
    const releaseConfig = hostedWebViteConfig(manifestYaml, { NIMI_WEB_VERSION: '0.1.7' }, undefined, { production: false });
    assert.equal(releaseConfig.build.assetsDir, '_releases/0.1.7/assets');
    let emitted = null;
    releaseConfig.plugins[0].generateBundle.call({
      emitFile(file) { emitted = file; },
    });
    assert.equal(emitted?.fileName, 'nimi-web-bundle.json');
    assert.deepEqual(JSON.parse(emitted.source), EXPECTED_WEB_BUNDLE_MANIFEST);
    return;
  }

  const result = await withEnv(
    { NIMI_DEV_REALM: undefined, NIMI_WEB_VERSION: '0.1.7', NIMI_WEB_ARCHIVE: undefined },
    () =>
      build({
        configFile: path.join(root, 'vite.web.config.ts'),
        mode: 'web-release',
        logLevel: 'silent',
        build: { write: false, minify: false },
      }),
  );
  const bundles = Array.isArray(result) ? result : [result];
  const output = bundles.flatMap(bundle => bundle.output);
  const modules = output
    .filter(item => item.type === 'chunk')
    .flatMap(chunk => Object.keys(chunk.modules))
    .map(id => id.replaceAll('\\', '/'));
  assert.ok(modules.some(id => id.endsWith('/src/shell/renderer/main.tsx')), 'web-release renderer entry was not bundled');
  assert.ok(!modules.some(id => id.includes('@nimiplatform/app-shell/dist/runtime')), 'app-shell runtime leaked into hosted Web bundle');

  const manifestAsset = output.find(item => item.type === 'asset' && item.fileName === 'nimi-web-bundle.json');
  assert.ok(manifestAsset && typeof manifestAsset.source === 'string', 'nimi-web-bundle.json missing');
  const manifest = JSON.parse(manifestAsset.source);
  assert.deepEqual(manifest, EXPECTED_WEB_BUNDLE_MANIFEST);
  assert.ok(
    output.some(item => item.fileName.startsWith('_releases/0.1.7/assets/') && item.fileName.endsWith('.js')),
    'versioned JS asset missing under _releases/0.1.7/assets/',
  );
});
