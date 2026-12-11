/** Shared by the Part B checks: reporting, the fake devices and saved captures. */
import { spawn } from 'node:child_process';
import { Resolver } from 'node:dns/promises';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createCleaner } from './cleaner.mjs';

let failures = 0;
/** A behaviour HoleWatch will rely on. A failure means a new version changed it. */
export function check(question, description, ok, detail = '') {
  if (!ok) failures += 1;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'}  question ${question}: ${description}${detail ? ` (${detail})` : ''}`);
}
/** Something observed that isn't pass or fail. */
export function note(question, description) {
  console.log(`  note  question ${question}: ${description}`);
}
export function finish() {
  console.log(failures ? `\n${failures} check(s) failed.` : '\nAll checks passed.');
  process.exitCode = failures ? 1 : 0;
}

/** Runs a command on one of the fake devices that part-b.sh creates. */
function onDevice(device, ...command) {
  return new Promise((resolve) => {
    const child = spawn('nsenter', [`--net=/run/netns/${device}`, ...command]);
    let output = '';
    child.stdout.on('data', (chunk) => (output += chunk));
    child.on('close', () => resolve(output.trim()));
  });
}
/** A DNS lookup made by the device, sent to the server under test. */
export const askFrom = (device, name) => onDevice(device, process.execPath, import.meta.filename, name);
export const ping = (device, address) => onDevice(device, 'ping', '-c', '1', '-W', '1', address);

const clean = createCleaner();
export async function saveCapture(folder, file, { source, request, question, response }) {
  if (!folder) return;
  await mkdir(folder, { recursive: true });
  const capture = { source, request, question, response: clean(response) };
  await writeFile(join(folder, `${file}.json`), `${JSON.stringify(capture, null, 2)}\n`);
}

// Run directly, this file is the lookup that `askFrom` starts on a device.
if (process.argv[1] === import.meta.filename) {
  const resolver = new Resolver({ timeout: 2000, tries: 2 });
  resolver.setServers(['10.77.0.1:5353']);
  console.log(JSON.stringify(await resolver.resolve4(process.argv[2]).catch((error) => [error.code])));
}
