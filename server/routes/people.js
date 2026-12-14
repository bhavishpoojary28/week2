import express from "express";
import mongoose from "mongoose";
import { Expense } from "../models/Expense.js";
import { Person } from "../models/Person.js";

const router = express.Router();

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

router.get("/", async (_req, res, next) => {
  try {
    const people = await Person.find().sort({ createdAt: 1, _id: 1 });
    res.status(200).json(people);
  } catch (error) {
    next(error);
  }
});

router.post("/", async (req, res, next) => {
  try {
    const rawName = req.body?.name;
    if (typeof rawName !== "string") {
      return res.status(400).json({ error: "Name is required and must be text." });
    }
    const name = rawName.trim();
    if (!name || name.length > 30) {
      return res.status(400).json({ error: "Enter a name of 1-30 characters." });
    }

    const normalizedName = name.toLowerCase();
    const existing = await Person.findOne({ normalizedName });
    if (existing) {
      return res.status(400).json({ error: `A person named "${existing.name}" already exists.` });
    }

    const person = await Person.create({ name, normalizedName });
    return res.status(201).json(person);
  } catch (error) {
    if (error?.code === 11000) {
      return res.status(400).json({ error: "A person with that name already exists." });
    }
    next(error);
  }
});

router.delete("/:id", async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(404).json({ error: "Person not found." });
    }

    const person = await Person.findByIdAndDelete(id);
    if (!person) {
      return res.status(404).json({ error: "Person not found." });
    }

    const namePattern = new RegExp(`^${escapeRegex(person.name)}$`, "i");
    const deletedExpenses = await Expense.deleteMany({ paidBy: namePattern });

    // Remove the deleted person from participants of any remaining expenses.
    const affectedExpenses = await Expense.find({ participants: namePattern });
    for (const expense of affectedExpenses) {
      const remaining = expense.participants.filter(
        participant => participant.toLowerCase() !== person.name.toLowerCase()
      );
      expense.participants = remaining.length > 0 ? remaining : [expense.paidBy];
      await expense.save();
    }

    return res.status(200).json({
      message: "Person and their expenses deleted.",
      person,
      deletedExpensesCount: deletedExpenses.deletedCount ?? 0,
    });
  } catch (error) {
    next(error);
  }
});

export default router;
