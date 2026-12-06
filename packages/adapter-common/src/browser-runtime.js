/* global process, console */
import { accessSync, constants, statSync } from 'node:fs';
import { delimiter, isAbsolute, join, resolve, sep } from 'node:path';

const BROWSER_NAMES = {
  linux: ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge', 'microsoft-edge-stable', 'chrome'],
  darwin: ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge', 'chrome'],
  win32: ['chrome.exe', 'msedge.exe', 'chromium.exe'],
};

const APP_BUNDLES = {
  darwin: [
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
  ],
};

function isRunnable(filePath, platform) {
  try {
    const flags = platform === 'win32' ? constants.F_OK : constants.X_OK;
    accessSync(filePath, flags);
    return statSync(filePath).isFile();
  } catch {
    return false;
  }
}

function findOnPath(name, env, platform) {
  const pathDelimiter = platform === 'win32' ? ';' : delimiter;
  for (const directory of (env.PATH || '').split(pathDelimiter).filter(Boolean)) {
    const candidate = join(directory, name);
    if (isRunnable(candidate, platform)) return resolve(candidate);
  }
  return undefined;
}

function resolveConfiguredPath(value, env, platform) {
  const requested = value.trim();
  const looksLikePath = isAbsolute(requested) || requested.includes('/') || requested.includes('\\') || requested.includes(sep);
  const found = looksLikePath ? resolve(requested) : findOnPath(requested, env, platform);
  if (!found || !isRunnable(found, platform)) {
    throw new Error(`Configured system browser is missing or not executable: ${requested}`);
  }
  return found;
}

/**
 * Find a usable system Chrome/Chromium/Edge executable. An explicit path or
 * WEB_CLONE_BROWSER_PATH/CHROME_PATH takes precedence over PATH discovery.
 *
 * @param {string | undefined} [explicitPath]
 * @param {Record<string, string | undefined>} [env=process.env]
 * @param {string} [platform=process.platform]
 * @returns {string | undefined}
 */
export function resolveSystemBrowserExecutable(explicitPath, env = process.env, platform = process.platform) {
  const configured = explicitPath?.trim() || env.WEB_CLONE_BROWSER_PATH?.trim() || env.CHROME_PATH?.trim();
  if (configured) return resolveConfiguredPath(configured, env, platform);

  for (const candidate of APP_BUNDLES[platform] || []) {
    if (isRunnable(candidate, platform)) return candidate;
  }

  if (platform === 'win32') {
    const roots = [env.PROGRAMFILES, env['PROGRAMFILES(X86)'], env.LOCALAPPDATA].filter(Boolean);
    const windowsCandidates = roots.flatMap((root) => [
      join(root, 'Google', 'Chrome', 'Application', 'chrome.exe'),
      join(root, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    ]);
    for (const candidate of windowsCandidates) {
      if (isRunnable(candidate, platform)) return candidate;
    }
  }

  for (const name of BROWSER_NAMES[platform] || BROWSER_NAMES.linux) {
    const found = findOnPath(name, env, platform);
    if (found) return found;
  }
  return undefined;
}

/**
 * Launch with an explicitly configured or discovered system browser first. If
 * the automatically discovered browser is incompatible with the automation
 * package, retry once using that package's managed browser.
 *
 * @template TResult
 * @param {(executablePath: string | undefined) => Promise<TResult>} launch
 * @param {string | undefined} [explicitPath]
 * @param {Record<string, string | undefined>} [env=process.env]
 * @returns {Promise<TResult>}
 */
export async function launchWithSystemBrowser(launch, explicitPath, env = process.env) {
  const configured = explicitPath?.trim() || env.WEB_CLONE_BROWSER_PATH?.trim() || env.CHROME_PATH?.trim();
  const systemBrowser = resolveSystemBrowserExecutable(configured, env);
  if (!systemBrowser) return launch(undefined);
  if (configured) return launch(systemBrowser);

  try {
    return await launch(systemBrowser);
  } catch (systemError) {
    try {
      const browser = await launch(undefined);
      console.warn(`[web-clone] System browser could not launch; using the automation package's managed browser.`);
      return browser;
    } catch (managedError) {
      throw new AggregateError(
        [systemError, managedError],
        'Could not launch either the system browser or the managed browser.',
        { cause: managedError },
      );
    }
  }
}
