// node --no-warnings scripts/check-confirm.mjs
import assert from "node:assert/strict";
import { createConfirmRegistry } from "../src/main/confirm-registry.ts";

const options = {
  tone: "question",
  message: "Back up?",
  buttons: ["A", "B", "Cancel"],
  defaultId: 0,
  cancelId: 2,
};
const reg = createConfirmRegistry();

// An answer resolves the right question once
const one = reg.ask(7, options);
const two = reg.ask(7, options);
assert.notEqual(one.request.id, two.request.id);
assert.equal(reg.answer(one.request.id, 1), true);
assert.equal(await one.answer, 1);
assert.equal(reg.answer(one.request.id, 0), false);

// A response outside the buttons counts as cancel
assert.equal(reg.answer(two.request.id, 9), true);
assert.equal(await two.answer, 2);

// A closed or reloaded window cancels only its own questions
const a = reg.ask(1, options);
const b = reg.ask(2, options);
reg.cancelAll(1);
assert.equal(await a.answer, 2);
assert.equal(reg.pending(), 1);
reg.answer(b.request.id, 0);
assert.equal(await b.answer, 0);
assert.equal(reg.pending(), 0);
