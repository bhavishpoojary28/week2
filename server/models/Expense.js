import mongoose from "mongoose";

const expenseSchema = new mongoose.Schema(
  {
    description: {
      type: String,
      required: [true, "Description is required."],
      trim: true,
      maxlength: [120, "Description must be 120 characters or fewer."],
    },
    amount: {
      type: Number,
      required: [true, "Amount is required."],
      min: [0.01, "Amount must be greater than 0."],
    },
    paidBy: {
      type: String,
      required: [true, "paidBy is required."],
      trim: true,
    },
    participants: {
      type: [String],
      default: undefined,
    },
    date: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        return ret;
      },
    },
  }
);

export const Expense = mongoose.model("Expense", expenseSchema);
