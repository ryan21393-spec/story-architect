import test from 'node:test';
import assert from 'node:assert/strict';
import { loadEnvConfig } from '../config/env.js';

test('loadEnvConfig defaults to gemini-3.5-flash-lite and gemini-3.1-flash-lite-image', () => {
  const config = loadEnvConfig({});
  assert.equal(config.geminiTextModel, 'gemini-3.5-flash-lite');
  assert.equal(config.geminiImageModel, 'gemini-3.1-flash-lite-image');
});

test('loadEnvConfig respects GEMINI_MODEL and GEMINI_IMAGE_MODEL overrides', () => {
  const config = loadEnvConfig({
    GEMINI_MODEL: 'gemini-3.8-flash',
    GEMINI_IMAGE_MODEL: 'gemini-3.1-flash-image',
  });
  assert.equal(config.geminiTextModel, 'gemini-3.8-flash');
  assert.equal(config.geminiImageModel, 'gemini-3.1-flash-image');
});
