import { readFile, mkdir, rename, writeFile, readdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { toSummary } from './summary.mjs';

export { toSummary };

export async function createJsonStore(directory) {
  const dataDirectory = resolve(directory);
  await mkdir(dataDirectory, { recursive: true });

  return {
    async get(id) {
      try {
        return JSON.parse(await readFile(join(dataDirectory, `${id}.json`), 'utf8'));
      } catch (error) {
        if (error.code === 'ENOENT') return null;
        throw error;
      }
    },

    async put(entry) {
      const target = join(dataDirectory, `${entry.id}.json`);
      const temporary = `${target}.${randomUUID()}.tmp`;
      await writeFile(temporary, JSON.stringify(entry, null, 2) + '\n', {
        mode: 0o600,
        flag: 'wx'
      });
      await rename(temporary, target);
    },

    async list() {
      const items = [];
      for (const filename of await readdir(dataDirectory)) {
        if (!/^[a-f0-9-]{36}\.json$/.test(filename)) continue;
        const entry = await this.get(filename.slice(0, -5));
        if (entry) items.push(toSummary(entry));
      }
      return items;
    }
  };
}
