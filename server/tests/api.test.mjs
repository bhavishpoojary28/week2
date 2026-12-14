import assert from "node:assert/strict";
import test from "node:test";
import mongoose from "mongoose";
import { createApp } from "../app.js";
import { Expense } from "../models/Expense.js";
import { Person } from "../models/Person.js";

const TEST_MONGO_URI = process.env.TEST_MONGO_URI || "mongodb://127.0.0.1:27017/spliteasy_test";

let server;
let baseUrl;

test.before(async () => {
  await mongoose.connect(TEST_MONGO_URI);
  await Person.syncIndexes();
  const app = createApp();
  server = app.listen(0);
  await new Promise(resolve => server.once("listening", resolve));
  const address = server.address();
  baseUrl = `http://127.0.0.1:${address.port}`;
});

test.beforeEach(async () => {
  await Promise.all([Person.deleteMany({}), Expense.deleteMany({})]);
});

test.after(async () => {
  if (server) {
    await new Promise(resolve => server.close(resolve));
  }
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

async function request(path, options = {}) {
  const response = await fetch(`${baseUrl}${path}`, {
    headers: { "Content-Type": "application/json", ...options.headers },
    ...options,
  });
  const data = await response.json();
  return { status: response.status, data };
}

test("people routes: list, add, reject duplicates and bad input, and cascade delete", async () => {
  const empty = await request("/api/people");
  assert.equal(empty.status, 200);
  assert.deepEqual(empty.data, []);

  const badBlank = await request("/api/people", {
    method: "POST",
    body: JSON.stringify({ name: "   " }),
  });
  assert.equal(badBlank.status, 400);
  assert.ok(badBlank.data.error);

  const aman = await request("/api/people", {
    method: "POST",
    body: JSON.stringify({ name: "Aman" }),
  });
  assert.equal(aman.status, 201);
  assert.equal(aman.data.name, "Aman");
  assert.ok(aman.data._id);

  const riya = await request("/api/people", {
    method: "POST",
    body: JSON.stringify({ name: "Riya" }),
  });
  assert.equal(riya.status, 201);

  // Case-insensitive duplicate rejection
  const duplicate = await request("/api/people", {
    method: "POST",
    body: JSON.stringify({ name: " aman " }),
  });
  assert.equal(duplicate.status, 400);
  assert.match(duplicate.data.error, /already exists/i);

  // Add expenses for Aman and Riya
  const dinner = await request("/api/expenses", {
    method: "POST",
    body: JSON.stringify({ description: "Dinner", amount: 900, paidBy: "Aman" }),
  });
  assert.equal(dinner.status, 201);

  const snacks = await request("/api/expenses", {
    method: "POST",
    body: JSON.stringify({ description: "Snacks", amount: 300, paidBy: "Riya" }),
  });
  assert.equal(snacks.status, 201);

  // Delete Aman -> should delete Aman and Dinner, keep Riya and Snacks
  const deleted = await request(`/api/people/${aman.data._id}`, { method: "DELETE" });
  assert.equal(deleted.status, 200);
  assert.equal(deleted.data.deletedExpensesCount, 1);

  const peopleAfter = await request("/api/people");
  assert.equal(peopleAfter.status, 200);
  assert.deepEqual(peopleAfter.data.map(p => p.name), ["Riya"]);

  const expensesAfter = await request("/api/expenses");
  assert.equal(expensesAfter.status, 200);
  assert.equal(expensesAfter.data.length, 1);
  assert.equal(expensesAfter.data[0].description, "Snacks");
  assert.deepEqual(expensesAfter.data[0].participants, ["Riya"]);

  // Deleting non-existent person id returns 404
  const missing = await request("/api/people/000000000000000000000000", { method: "DELETE" });
  assert.equal(missing.status, 404);
  const invalidFormat = await request("/api/people/not-a-valid-id", { method: "DELETE" });
  assert.equal(invalidFormat.status, 404);
});

test("expense routes: create, validate, sort newest first, edit, and delete", async () => {
  await request("/api/people", { method: "POST", body: JSON.stringify({ name: "Aman" }) });
  await request("/api/people", { method: "POST", body: JSON.stringify({ name: "Riya" }) });

  // Validation checks -> 400
  const missingDesc = await request("/api/expenses", {
    method: "POST",
    body: JSON.stringify({ description: "  ", amount: 500, paidBy: "Aman" }),
  });
  assert.equal(missingDesc.status, 400);

  const nonPositiveAmount = await request("/api/expenses", {
    method: "POST",
    body: JSON.stringify({ description: "Dinner", amount: 0, paidBy: "Aman" }),
  });
  assert.equal(nonPositiveAmount.status, 400);

  const negativeAmount = await request("/api/expenses", {
    method: "POST",
    body: JSON.stringify({ description: "Dinner", amount: -10, paidBy: "Aman" }),
  });
  assert.equal(negativeAmount.status, 400);

  const unknownPerson = await request("/api/expenses", {
    method: "POST",
    body: JSON.stringify({ description: "Dinner", amount: 900, paidBy: "Ghost" }),
  });
  assert.equal(unknownPerson.status, 400);

  // Create two expenses with explicit dates to verify newest-first ordering
  const older = await request("/api/expenses", {
    method: "POST",
    body: JSON.stringify({
      description: "Breakfast",
      amount: 200,
      paidBy: "Aman",
      date: "2026-12-01T10:00:00.000Z",
    }),
  });
  assert.equal(older.status, 201);
  assert.deepEqual(older.data.participants, ["Aman", "Riya"]);

  const newer = await request("/api/expenses", {
    method: "POST",
    body: JSON.stringify({
      description: "Dinner",
      amount: 900,
      paidBy: "aman",
    }),
  });
  assert.equal(newer.status, 201);
  assert.equal(newer.data.paidBy, "Aman");

  const listed = await request("/api/expenses");
  assert.equal(listed.status, 200);
  assert.deepEqual(listed.data.map(item => item.description), ["Dinner", "Breakfast"]);

  // Edit expense (PUT)
  const edited = await request(`/api/expenses/${older.data._id}`, {
    method: "PUT",
    body: JSON.stringify({ description: "Brunch", amount: 250.5, paidBy: "Riya" }),
  });
  assert.equal(edited.status, 200);
  assert.equal(edited.data.description, "Brunch");
  assert.equal(edited.data.amount, 250.5);
  assert.equal(edited.data.paidBy, "Riya");

  // Edit invalid payload -> 400
  const badEdit = await request(`/api/expenses/${older.data._id}`, {
    method: "PUT",
    body: JSON.stringify({ amount: -5 }),
  });
  assert.equal(badEdit.status, 400);

  // Edit missing id -> 404
  const missingEdit = await request("/api/expenses/000000000000000000000000", {
    method: "PUT",
    body: JSON.stringify({ description: "Nothing" }),
  });
  assert.equal(missingEdit.status, 404);

  // Delete expense -> 200, then 404 on second delete
  const deleted = await request(`/api/expenses/${older.data._id}`, { method: "DELETE" });
  assert.equal(deleted.status, 200);

  const missingDelete = await request(`/api/expenses/${older.data._id}`, { method: "DELETE" });
  assert.equal(missingDelete.status, 404);
});
