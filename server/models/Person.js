import mongoose from "mongoose";

const personSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, "Name is required."],
      trim: true,
      maxlength: [30, "Name must be 30 characters or fewer."],
    },
    normalizedName: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        delete ret.normalizedName;
        delete ret.__v;
        return ret;
      },
    },
  }
);

export const Person = mongoose.model("Person", personSchema);
