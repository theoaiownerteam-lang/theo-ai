import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const temp = mkdtempSync(path.join(os.tmpdir(), 'theo-auth-collision-'));
process.env.THEO_DB_PATH = path.join(temp, 'test.sqlite');
const auth = await import('../server/auth-store.js');

test('an occupied regular account email cannot become the first administrator', () => {
  auth.createUser('claimed@example.com', 'a-long-existing-user-password');
  assert.throws(
    () => auth.bootstrapAdmin('claimed@example.com', 'a-different-long-admin-password'),
    /never promoted automatically/
  );
  assert.equal(auth.verifyPassword('claimed@example.com', 'a-long-existing-user-password').role, 'user');
});

test.after(() => rmSync(temp, { recursive: true, force: true }));
