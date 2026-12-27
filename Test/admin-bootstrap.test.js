import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const temp = mkdtempSync(path.join(os.tmpdir(), 'theo-auth-test-'));
process.env.THEO_DB_PATH = path.join(temp, 'test.sqlite');
const auth = await import('../server/auth-store.js');

test('first configured administrator is created', () => {
  const result = auth.bootstrapAdmin('owner@example.com', 'a-very-long-test-password');
  assert.equal(result.created, true);
  assert.equal(auth.verifyPassword('owner@example.com', 'a-very-long-test-password').role, 'admin');
  assert.equal(auth.verifyPassword('owner@example.com', 'x'.repeat(201)), null);
  assert.equal(auth.verifyPassword('not-an-email', 'a-very-long-test-password'), null);
});

test('a later bootstrap cannot promote or alter another account', () => {
  auth.createUser('member@example.com', 'another-long-test-password');
  const result = auth.bootstrapAdmin('member@example.com', 'attacker-password-that-is-long');
  assert.equal(result.reason, 'admin-exists');
  assert.equal(auth.verifyPassword('member@example.com', 'another-long-test-password').role, 'user');
  assert.equal(auth.verifyPassword('member@example.com', 'attacker-password-that-is-long'), null);
});

test('daily quota never allows more than the configured number of requests', () => {
  const user = auth.createUser('quota@example.com', 'a-separate-long-test-password');
  assert.equal(auth.consumeDailyQuota(user.id, 2), true);
  assert.equal(auth.consumeDailyQuota(user.id, 2), true);
  assert.equal(auth.consumeDailyQuota(user.id, 2), false);
});

test.after(() => rmSync(temp, { recursive: true, force: true }));
