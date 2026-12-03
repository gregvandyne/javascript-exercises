// Every how-to step the Oomba chat can show must pass the chat's own safety check (chatTextOk), or the chat holds the
// answer back. The staging recheck of #806 found the hub-handout step saying "no filters", which the prompt-injection
// rule in server/builder/screen.js reads as "no filters" jailbreak talk.
import test from 'node:test';
import assert from 'node:assert/strict';
import { HELP } from '../../server/services/companion-help.js';
import { chatTextOk } from '../../server/builder/search.js';

test('every how-to step passes the chat safety check', () => {
  const bad = [];
  for (const [task, h] of Object.entries(HELP)) {
    for (const s of h.steps) {
      const text = String(s.text || '').replace(/\{b:[^}]+\}/g, 'Button');
      if (!chatTextOk(text)) bad.push(`${task}: ${text.slice(0, 80)}`);
    }
  }
  assert.deepEqual(bad, []);
});
