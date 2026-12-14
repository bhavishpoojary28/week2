import assert from "node:assert/strict";
import test from "node:test";
import {
  formatExpenseDate, loadWorkspace, memberError, paiseToAmountString, parseAmount,
  removalError, rupeesToPaise, saveWorkspace, settle, sortExpensesByDate,
  splitShares, storageKey, summarize,
} from "../src/expenses.ts";

const members = ["Aman", "Riya", "Karan"];
const expense = (id, description, amountPaise, paidBy, participants = members) =>
  ({ id, description, amountPaise, paidBy, participants });

const dinner = expense("dinner", "Dinner", 90000, "Aman");
const snacks = expense("snacks", "Snacks", 30000, "Riya");

test("official internship example and settlement", () => {
  const result = summarize({ members, expenses: [dinner, snacks] });
  assert.equal(result.total, 120000);
  assert.equal(result.average, 40000);
  assert.deepEqual(result.balances.map(member => member.net), [50000, -10000, -40000]);
  assert.deepEqual(settle(result.balances), [
    { from: "Karan", to: "Aman", paise: 40000 },
    { from: "Riya", to: "Aman", paise: 10000 },
  ]);
});

test("custom split excludes nonparticipants and remains fixed as the group grows", () => {
  const custom = expense("cab", "Cab", 101, "Aman", ["Riya", "Karan"]);
  const result = summarize({ members: [...members, "Neha"], expenses: [custom] });
  assert.deepEqual(result.balances.map(member => member.net), [101, -51, -50, 0]);
  assert.deepEqual(summarize({ members, expenses: [custom] }).balances, result.balances.slice(0, 3));
});

test("expense deletion recalculates balances and settles an empty group ledger", () => {
  const expenses = [dinner, snacks].filter(item => item.id !== dinner.id);
  const result = summarize({ members, expenses });
  assert.equal(result.total, 30000);
  assert.deepEqual(result.balances.map(member => member.net), [-10000, 20000, -10000]);
  assert.deepEqual(settle(summarize({ members, expenses: [] }).balances), []);
});

test("validates names, group capacity and removing payers or participants", () => {
  assert.ok(memberError(members, " "));
  assert.ok(memberError(members, " aman "));
  assert.ok(memberError([...members, "A", "B", "C"], "D"));
  assert.equal(memberError(members, "Neha"), "");
  assert.ok(removalError({ members: members.slice(0, 2), expenses: [] }, "Aman"));
  const workspace = { members, expenses: [expense("x", "Cab", 100, "Aman", ["Riya"])] };
  assert.ok(removalError(workspace, "Aman"));
  assert.ok(removalError(workspace, "Riya"));
  assert.equal(removalError(workspace, "Karan"), "");
});

test("parses currency and assigns remainder paise deterministically", () => {
  assert.equal(parseAmount("10.01"), 1001);
  assert.equal(parseAmount("0.01"), 1);
  for (const invalid of ["", "-1", "0", "1e3", "0.001", "Infinity"]) assert.equal(parseAmount(invalid), 0);
  assert.deepEqual(splitShares(1001, members).map(item => item.paise), [334, 334, 333]);
  assert.deepEqual(splitShares(1, members).map(item => item.paise), [1, 0, 0]);
  assert.deepEqual(splitShares(10, []), []);
});

test("migrates legacy storage, reloads custom splits and tolerates malformed entries", () => {
  const values = new Map([
    ["spliteasy-friends", JSON.stringify([...members, " aman ", null])],
    ["spliteasy-expenses", JSON.stringify([{ id: 1, description: "Dinner", amount: 900, paidBy: "Aman" }, {}])],
  ]);
  const storage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  const migrated = loadWorkspace(storage);
  assert.deepEqual(migrated, { members, expenses: [expense("1", "Dinner", 90000, "Aman")] });
  const updated = { members: [...members, "Neha"], expenses: [...migrated.expenses, expense("2", "Cab", 101, "Neha", ["Riya"])] };
  saveWorkspace(storage, updated);
  assert.deepEqual(loadWorkspace(storage), updated);
  values.set(storageKey, "{malformed");
  assert.deepEqual(loadWorkspace(storage), migrated);
  assert.deepEqual(loadWorkspace({ getItem() { throw new Error("Storage blocked"); } }), { members, expenses: [] });
});

test("settlement clears multiple creditors and debtors and prioritizes an exact match", () => {
  const balances = [
    { name: "A", net: -8 }, { name: "B", net: -5 }, { name: "C", net: -2 },
    { name: "D", net: 10 }, { name: "E", net: 5 },
  ];
  const payments = settle(balances);
  assert.deepEqual(payments[0], { from: "B", to: "E", paise: 5 });
  const remaining = new Map(balances.map(({ name, net }) => [name, net]));
  for (const { from, to, paise } of payments) {
    remaining.set(from, remaining.get(from) + paise);
    remaining.set(to, remaining.get(to) - paise);
  }
  assert.equal(payments.length, 3);
  assert.ok([...remaining.values()].every(net => net === 0));
});

test("converts rupees to paise, formats dates and sorts expenses by date", () => {
  assert.equal(rupeesToPaise(250.5), 25050);
  assert.equal(paiseToAmountString(90000), "900");
  assert.equal(paiseToAmountString(25050), "250.50");
  assert.ok(formatExpenseDate("2026-12-13T10:00:00.000Z").includes("2026"));

  const items = [
    { id: "1", date: "2026-12-01T10:00:00.000Z" },
    { id: "2", date: "2026-12-13T10:00:00.000Z" },
  ];
  assert.deepEqual(sortExpensesByDate(items, "newest").map(i => i.id), ["2", "1"]);
  assert.deepEqual(sortExpensesByDate(items, "oldest").map(i => i.id), ["1", "2"]);
});
