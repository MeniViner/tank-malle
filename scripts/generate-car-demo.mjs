// Invoked only by the qaDebug assets task. Never write the demo into public/ or src/main/.
import { mkdir, rename, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { runnerImport } from 'vite';

const { module: { carDemo } } = await runnerImport(resolve('scripts/car-demo.ts'), { configFile: false, envDir: false });
const directory = resolve('android/app/build/generated/carDemo/assets');
const file = resolve(directory, 'car-demo.json');
const json = JSON.stringify(carDemo(new Date()));
await mkdir(directory, { recursive: true });
const temporary = resolve(directory, '..', 'car-demo-' + process.pid + '.tmp');
await writeFile(temporary, json);
await rename(temporary, file);
