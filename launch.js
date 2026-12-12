import { spawn } from 'node:child_process';
const address = 'http://127.0.0.1:4317/';
async function running() {
  try {
    return (await (await fetch(address, { signal: AbortSignal.timeout(1000) })).text()).includes(
      '<title>Khung Studio',
    );
  } catch {
    return false;
  }
}
if (!(await running())) {
  process.env.PORT = '4317';
  await import('./server.js');
  console.log('Giu cua so nay khi dung Khung Studio. Nhan Ctrl+C de dung.');
}
spawn('explorer.exe', [address], { windowsHide: true, stdio: 'ignore' }).unref();
