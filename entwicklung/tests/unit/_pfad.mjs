import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const WEB = process.env.MG_WEB ? path.resolve(process.env.MG_WEB) : path.resolve(ROOT, '..');
export const ANDROID = path.resolve(ROOT, '../android');
export const TESTDATEN = path.join(ROOT, 'testdaten');
export const appModul = (name) => import(pathToFileURL(path.join(WEB, 'js', name)).href);
