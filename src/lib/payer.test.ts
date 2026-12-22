import assert from "node:assert/strict";
import { test } from "node:test";
import { cleanPayer, payerOptions, payerSummary } from "./payer";

test("결제자별로 낸 돈과 낼 돈을 나눠 더하고 미지정은 맨 끝", () => {
  const xs = [
    { payer: null, amount: 100, paid: true },
    { payer: "지은", amount: 300, paid: true },
    { payer: "지은", amount: null, paid: false },
    { payer: "부모님", amount: 500, paid: false },
  ];
  const options = payerOptions(["민준", "지은"], xs.map((x) => x.payer));
  assert.deepEqual(options, ["민준", "지은", "공동", "부모님"]);
  assert.deepEqual(payerSummary(xs, options), [
    { name: "지은", count: 2, paid: 300, planned: 0 },
    { name: "부모님", count: 1, paid: 0, planned: 500 },
    { name: "미지정", count: 1, paid: 100, planned: 0 },
  ]);
});

test("빈 이름과 '미지정'은 저장하지 않는다", () => {
  assert.equal(cleanPayer("  "), null);
  assert.equal(cleanPayer("미지정"), null);
  assert.equal(cleanPayer(" 부모님 "), "부모님");
});
