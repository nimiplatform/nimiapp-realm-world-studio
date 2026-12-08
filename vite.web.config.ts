import { defineConfig, loadEnv, mergeConfig, type PluginOption } from 'vite';
import path from 'node:path';
import { nimiAppVitePlugin } from '@nimiplatform/app-tools/vite';
import base from './vite.config.js';

function stripNimiAppPlugin(plugins: PluginOption[] | undefined): PluginOption[] {
  if (!plugins) return [];
  return plugins.filter((plugin) => {
    if (!plugin || typeof plugin !== 'object' || Array.isArray(plugin) || !('name' in plugin)) return true;
    return plugin.name !== 'nimi-app';
  });
}

export default defineConfig(async (environment) => {
  const config = typeof base === 'function' ? await base(environment) : await base;
  const env = { ...loadEnv(environment.mode, import.meta.dirname, ''), ...process.env };
  const isRelease = environment.mode === 'web-release';
  const baseWithoutNimiApp = {
    ...config,
    plugins: stripNimiAppPlugin(config.plugins),
  };

  return mergeConfig(baseWithoutNimiApp, {
    envPrefix: ['VITE_'],
    build: {
      outDir: path.resolve(import.meta.dirname, 'dist-web'),
      emptyOutDir: true,
      sourcemap: !isRelease,
    },
    plugins: [
      nimiAppVitePlugin({
        root: import.meta.dirname,
        env,
        release: isRelease,
      }),
    ],
  });
});
