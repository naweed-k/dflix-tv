// Shared test helpers. Fixtures are real dflix pages saved locally (gitignored: see .gitignore).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export var FIXTURES = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'fixtures');

export function hasFixture(name) {
  return fs.existsSync(path.join(FIXTURES, name));
}

export function fixture(name) {
  return fs.readFileSync(path.join(FIXTURES, name), 'utf8');
}

// For test options: skip with a reason when a fixture isn't saved on this machine.
export function needs() {
  for (var i = 0; i < arguments.length; i++) {
    if (!hasFixture(arguments[i])) return { skip: 'fixture missing: ' + arguments[i] };
  }
  return {};
}
