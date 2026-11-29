import { z } from "zod";

export const passwordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .max(128, "Password is too long")
  .regex(/[A-Za-z]/, "Password must contain at least one letter")
  .regex(/[0-9]/, "Password must contain at least one number");

export const signupSchema = z
  .object({
    fullName: z.string().trim().min(2, "Full name must be at least 2 characters").max(80),
    mobileNumber: z.string().trim().min(6, "Valid mobile number is required").max(20),
    email: z
      .string()
      .trim()
      .email("Invalid email address")
      .optional()
      .or(z.literal("")),
    password: passwordSchema,
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

export const loginSchema = z.object({
  mobileNumber: z.string().trim().min(6, "Mobile number is required").max(20),
  password: z.string().min(1, "Password is required"),
  rememberMe: z.boolean().optional().default(false),
});

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "Current password is required"),
    newPassword: passwordSchema,
    confirmNewPassword: z.string(),
  })
  .refine((d) => d.newPassword === d.confirmNewPassword, {
    message: "New passwords do not match",
    path: ["confirmNewPassword"],
  });

export const updateProfileSchema = z.object({
  fullName: z.string().trim().min(2).max(80),
  email: z.string().trim().email("Invalid email").optional().or(z.literal("")),
});

export const groupTypeSchema = z.enum([
  "trip",
  "rent",
  "household",
  "food",
  "party",
  "shopping",
  "general",
  "custom",
]);

export const moduleTypeSchema = z.enum(["TEMPORARY", "MONTHLY"]);

export const createGroupSchema = z.object({
  moduleType: moduleTypeSchema.default("TEMPORARY"),
  name: z.string().trim().min(2, "Group name is required").max(100),
  description: z.string().trim().max(500).optional(),
  groupType: groupTypeSchema.default("general"),
  category: z.string().trim().max(60).optional(),
  location: z.string().trim().max(150).optional(),
  address: z.string().trim().max(250).optional(),
  monthlyStartDay: z.number().int().min(1).max(28).optional(),
  defaultRentRupees: z.union([z.number().nonnegative(), z.string()]).optional(),
  currency: z.string().trim().length(3).default("INR"),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  imageUrl: z.string().url().optional().or(z.literal("")),
  memberIds: z.array(z.string()).optional().default([]),
  inviteFriendIds: z.array(z.string()).optional().default([]),
});

export const updateGroupSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  description: z.string().trim().max(500).optional(),
  groupType: groupTypeSchema.optional(),
  category: z.string().trim().max(60).optional(),
  location: z.string().trim().max(150).optional(),
  address: z.string().trim().max(250).optional(),
  monthlyStartDay: z.number().int().min(1).max(28).optional(),
  startDate: z.string().nullable().optional(),
  endDate: z.string().nullable().optional(),
  status: z.enum(["active", "archived"]).optional(),
});

export const splitTypeSchema = z.enum(["equal", "unequal", "percentage", "exact"]);

export const expenseSchema = z.object({
  groupId: z.string().optional().nullable(),
  title: z.string().trim().min(1, "Expense title is required").max(150),
  description: z.string().trim().max(500).optional(),
  category: z.string().trim().min(1, "Category is required").max(60),
  totalAmountRupees: z.union([z.number().positive(), z.string().min(1)]),
  currency: z.string().trim().length(3).default("INR"),
  expenseDate: z.string().optional(),
  dueDate: z.string().optional(),
  billStatus: z.enum(["pending", "partially_paid", "paid", "overdue"]).optional(),
  notes: z.string().trim().max(1000).optional(),
  attachmentUrl: z.string().max(500).optional().or(z.literal("")),
  splitType: splitTypeSchema,
  paidBy: z
    .array(
      z.object({
        userId: z.string().min(1),
        amountRupees: z.union([z.number().positive(), z.string().min(1)]),
      })
    )
    .min(1, "At least one payer is required"),
  participants: z
    .array(
      z.object({
        userId: z.string().min(1),
        shareRupees: z.union([z.number().nonnegative(), z.string()]).optional(),
        percentage: z.number().min(0).max(100).optional(),
      })
    )
    .min(1, "At least one participant is required"),
});

export const settlementSchema = z.object({
  groupId: z.string().optional().nullable(),
  fromUserId: z.string().min(1, "Payer is required"),
  toUserId: z.string().min(1, "Receiver is required"),
  amountRupees: z.union([z.number().positive(), z.string().min(1)]),
  paymentMethod: z.enum(["cash", "upi", "bank_transfer", "other"]).default("upi"),
  status: z.enum(["pending", "completed"]).default("completed"),
  paidAt: z.string().optional(),
  referenceNumber: z.string().trim().max(120).optional(),
  notes: z.string().trim().max(500).optional(),
});

export const recurringExpenseSchema = z.object({
  groupId: z.string().min(1, "Group is required"),
  title: z.string().trim().min(1, "Title is required").max(150),
  description: z.string().trim().max(500).optional(),
  category: z.string().trim().min(1).max(60),
  amountRupees: z.union([z.number().positive(), z.string().min(1)]),
  currency: z.string().trim().length(3).default("INR"),
  frequency: z.enum(["weekly", "monthly", "quarterly", "yearly"]),
  startDate: z.string().min(1),
  endDate: z.string().optional().nullable(),
  dueDayOfMonth: z.number().int().min(1).max(28).optional(),
  reminderDaysBefore: z.number().int().min(0).max(14).optional(),
  requireReview: z.boolean().optional().default(false),
  splitType: splitTypeSchema,
  paidBy: z
    .array(
      z.object({
        userId: z.string().min(1),
        amountRupees: z.union([z.number().positive(), z.string().min(1)]),
      })
    )
    .min(1),
  participants: z
    .array(
      z.object({
        userId: z.string().min(1),
        shareRupees: z.union([z.number().nonnegative(), z.string()]).optional(),
        percentage: z.number().min(0).max(100).optional(),
      })
    )
    .min(1),
});

export const incomeSchema = z.object({
  sourceName: z.string().trim().min(1, "Income source is required").max(120),
  category: z.enum(["salary", "part_time", "freelance", "business", "other"]),
  amountRupees: z.union([z.number().positive(), z.string().min(1)]),
  frequency: z.enum(["monthly", "weekly", "yearly", "one_time"]).default("monthly"),
  status: z.enum(["expected", "received", "cancelled"]).default("expected"),
  expectedDate: z.string().min(1, "Expected date is required"),
  receivedDate: z.string().optional().nullable(),
  description: z.string().trim().max(500).optional(),
  visibility: z.enum(["private", "shared"]).default("private"),
  sharedWithGroupIds: z.array(z.string()).optional().default([]),
});

export const personalExpenseSchema = z.object({
  title: z.string().trim().min(1, "Title is required").max(150),
  category: z.string().trim().min(1, "Category is required").max(60),
  amountRupees: z.union([z.number().positive(), z.string().min(1)]),
  expenseDate: z.string().min(1),
  isCommitment: z.boolean().optional().default(false),
  notes: z.string().trim().max(500).optional(),
});

export const personalBudgetSchema = z.object({
  month: z.string().regex(/^\d{4}-\d{2}$/, "Month must be YYYY-MM"),
  category: z.string().trim().min(1).max(60),
  limitRupees: z.union([z.number().positive(), z.string().min(1)]),
});
