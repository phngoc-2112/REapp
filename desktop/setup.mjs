import { existsSync as exists, mkdirSync, writeFileSync, copyFileSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync as run } from 'node:child_process';
import { resolve, join } from 'node:path';
const app = resolve('../REEDIT-AI'),
  py = join(app, 'runtime'),
  cache = resolve('.tools'),
  sdk = join(cache, 'webview');
for (const d of [app, cache, py, sdk, join(app, 'engine'), join(app, 'bin')])
  mkdirSync(d, { recursive: true });
async function download(u, name, sha) {
  const f = join(cache, name);
  if (!exists(f)) {
    const r = await fetch(u, { signal: AbortSignal.timeout(180000) });
    if (!r.ok) throw Error(u + ' ' + r.status);
    const b = Buffer.from(await r.arrayBuffer());
    if (sha && createHash('sha256').update(b).digest('hex') !== sha) throw Error('SHA-256 ' + name);
    writeFileSync(f, b);
  }
  return f;
}
const unzip = (f, d) => run('tar.exe', ['-xf', f, '-C', d]);
if (!exists(join(py, 'python.exe')))
  unzip(
    await download('https://www.python.org/ftp/python/3.12.10/python-3.12.10-embed-amd64.zip', 'python.zip'),
    py,
  );
const pip = (await (await fetch('https://pypi.org/pypi/pip/25.1.1/json')).json()).urls.find((x) =>
  x.filename.endsWith('.whl'),
);
if (!exists(join(cache, 'pip'))) unzip(await download(pip.url, pip.filename, pip.digests.sha256), cache);
const paths = 'python312.zip\n.\nLib/site-packages\n../engine\nimport site\n';
writeFileSync(join(py, 'python312._pth'), paths + cache + '\n');
try {
  run(
    join(py, 'python.exe'),
    [
      '-m',
      'pip',
      'install',
      '-r',
      'requirements.txt',
      '--disable-pip-version-check',
      '--only-binary=:all:',
      '--target',
      join(py, 'Lib/site-packages'),
      '--no-cache-dir',
      '--no-compile',
      '--upgrade',
    ],
    { stdio: 'inherit', env: { ...process.env, TEMP: cache, TMP: cache } },
  );
} finally {
  writeFileSync(join(py, 'python312._pth'), paths);
}
const v = '1.0.3537.50';
if (!exists(join(sdk, 'lib/net462/Microsoft.Web.WebView2.Core.dll')))
  unzip(
    await download(
      'https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/' +
        v +
        '/microsoft.web.webview2.' +
        v +
        '.nupkg',
      'webview.zip',
    ),
    sdk,
  );
for (const name of ['Core', 'WinForms']) {
  const dll = 'Microsoft.Web.WebView2.' + name + '.dll';
  copyFileSync(join(sdk, 'lib/net462', dll), join(app, dll));
}
copyFileSync(join(sdk, 'runtimes/win-x64/native/WebView2Loader.dll'), join(app, 'WebView2Loader.dll'));
for (const [from, name] of [
  ['ffmpeg-static', 'ffmpeg.exe'],
  ['@ffprobe-installer/win32-x64', 'ffprobe.exe'],
])
  copyFileSync(resolve('node_modules', from, name), join(app, 'bin', name));
console.log('Runtime ready', app);
