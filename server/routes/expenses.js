import express from "express";
import mongoose from "mongoose";
import { Expense } from "../models/Expense.js";
import { Person } from "../models/Person.js";

const router = express.Router();
const MAX_AMOUNT = 10_000_000_000;

function parsePositiveAmount(value) {
  if (typeof value === "boolean" || value === null || value === undefined || value === "") {
    return null;
  }
  const num = typeof value === "number" ? value : Number(String(value).trim());
  if (!Number.isFinite(num) || num <= 0 || num > MAX_AMOUNT) {
    return null;
  }
  const rounded = Math.round(num * 100) / 100;
  return rounded > 0 ? rounded : null;
}

function parseDateValue(value) {
  if (value === undefined) return { provided: false, value: undefined };
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return { provided: true, error: "Invalid date." };
  }
  return { provided: true, value: parsed };
}

async function resolvePersonMap() {
  const people = await Person.find().sort({ createdAt: 1, _id: 1 });
  const byLower = new Map(people.map(person => [person.name.toLowerCase(), person.name]));
  return { people, byLower };
}

function resolveParticipants(rawParticipants, byLower) {
  if (!Array.isArray(rawParticipants) || rawParticipants.length === 0) {
    return { error: "Select at least one participant." };
  }
  const resolved = [];
  for (const item of rawParticipants) {
    if (typeof item !== "string" || !item.trim()) {
      return { error: "Each participant must be a valid person name." };
    }
    const match = byLower.get(item.trim().toLowerCase());
    if (!match) {
      return { error: `Unknown participant "${item.trim()}".` };
    }
    if (!resolved.includes(match)) resolved.push(match);
  }
  return { participants: resolved };
}

router.get("/", async (_req, res, next) => {
  try {
    const expenses = await Expense.find().sort({ date: -1, createdAt: -1, _id: -1 });
    res.status(200).json(expenses);
  } catch (error) {
    next(error);
  }
});

router.post("/", async (req, res, next) => {
  try {
    const body = req.body ?? {};
    const rawDescription = body.description;
    if (typeof rawDescription !== "string" || !rawDescription.trim() || rawDescription.trim().length > 120) {
      return res.status(400).json({ error: "Enter a description of 1-120 characters." });
    }
    const description = rawDescription.trim();

    const amount = parsePositiveAmount(body.amount);
    if (amount === null) {
      return res.status(400).json({ error: "Amount must be a number greater than 0." });
    }

    if (typeof body.paidBy !== "string" || !body.paidBy.trim()) {
      return res.status(400).json({ error: "paidBy is required." });
    }

    const { people, byLower } = await resolvePersonMap();
    const canonicalPayer = byLower.get(body.paidBy.trim().toLowerCase());
    if (!canonicalPayer) {
      return res.status(400).json({ error: `Unknown person "${body.paidBy.trim()}". Add them first.` });
    }

    let participants;
    if (body.participants !== undefined) {
      const result = resolveParticipants(body.participants, byLower);
      if (result.error) {
        return res.status(400).json({ error: result.error });
      }
      participants = result.participants;
    } else {
      participants = people.map(person => person.name);
    }

    const parsedDate = parseDateValue(body.date);
    if (parsedDate.error) {
      return res.status(400).json({ error: parsedDate.error });
    }

    const expense = await Expense.create({
      description,
      amount,
      paidBy: canonicalPayer,
      participants,
      ...(parsedDate.provided ? { date: parsedDate.value } : {}),
    });

    return res.status(201).json(expense);
  } catch (error) {
    next(error);
  }
});

router.put("/:id", async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(404).json({ error: "Expense not found." });
    }

    const existing = await Expense.findById(id);
    if (!existing) {
      return res.status(404).json({ error: "Expense not found." });
    }

    const body = req.body ?? {};
    const hasUpdates = ["description", "amount", "paidBy", "date", "participants"].some(
      field => body[field] !== undefined
    );
    if (!hasUpdates) {
      return res.status(400).json({ error: "Provide at least one field to update." });
    }

    if (body.description !== undefined) {
      if (typeof body.description !== "string" || !body.description.trim() || body.description.trim().length > 120) {
        return res.status(400).json({ error: "Enter a description of 1-120 characters." });
      }
      existing.description = body.description.trim();
    }

    if (body.amount !== undefined) {
      const amount = parsePositiveAmount(body.amount);
      if (amount === null) {
        return res.status(400).json({ error: "Amount must be a number greater than 0." });
      }
      existing.amount = amount;
    }

    const needsPeople = body.paidBy !== undefined || body.participants !== undefined;
    const { byLower } = needsPeople ? await resolvePersonMap() : { byLower: new Map() };

    if (body.paidBy !== undefined) {
      if (typeof body.paidBy !== "string" || !body.paidBy.trim()) {
        return res.status(400).json({ error: "paidBy is required." });
      }
      const canonicalPayer = byLower.get(body.paidBy.trim().toLowerCase());
      if (!canonicalPayer) {
        return res.status(400).json({ error: `Unknown person "${body.paidBy.trim()}". Add them first.` });
      }
      existing.paidBy = canonicalPayer;
    }

    if (body.participants !== undefined) {
      const result = resolveParticipants(body.participants, byLower);
      if (result.error) {
        return res.status(400).json({ error: result.error });
      }
      existing.participants = result.participants;
    }

    const parsedDate = parseDateValue(body.date);
    if (parsedDate.error) {
      return res.status(400).json({ error: parsedDate.error });
    }
    if (parsedDate.provided) {
      existing.date = parsedDate.value;
    }

    await existing.save();
    return res.status(200).json(existing);
  } catch (error) {
    next(error);
  }
});

router.delete("/:id", async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(404).json({ error: "Expense not found." });
    }

    const deleted = await Expense.findByIdAndDelete(id);
    if (!deleted) {
      return res.status(404).json({ error: "Expense not found." });
    }

    return res.status(200).json({
      message: "Expense deleted.",
      expense: deleted,
    });
  } catch (error) {
    next(error);
  }
});

export default router;
