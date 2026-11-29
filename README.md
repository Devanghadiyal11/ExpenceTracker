# SplitMate — Friends & Group Expense Manager

SplitMate is a full-stack, production-ready shared expense management platform built with **Next.js (App Router, TypeScript)**, **Tailwind CSS**, and **MongoDB Atlas**.

## Key Features

- **Mobile-Number Authentication**: Register and sign in using your mobile number (normalized to E.164 via `libphonenumber-js`) and password (`bcryptjs` cost 12). Email is optional. Server-side revocable sessions stored in HTTP-only cookies with brute-force lockout and rate limiting.
- **Friends & Direct 1-on-1 Expenses**: Search users by mobile number or name, send/accept/reject friend requests, prevent duplicate relationships, and track direct expenses between two friends without creating a group.
- **Groups & Permissions**: Create groups for trips, room rent, household bills, parties, or shopping. Role-based access (`admin` / `member`), member invitations, ownership transfer, and historical transaction preservation when a member is removed.
- **Expense Engine (4 Split Methods + Multiple Payers)**:
  - **Equal Split** (deterministic integer-paise division)
  - **Unequal Split**
  - **Percentage Split** (basis-point Hamilton largest-remainder rounding)
  - **Exact Amount Split**
  - **Multiple Payers** on a single expense (e.g., Devang paid ₹1,200 + Amit paid ₹800 = ₹2,000)
- **Who Pays Whom & Settlement Engine**:
  - Integer-paise arithmetic (`₹100 = 10000 paise`) to prevent floating-point drift.
  - Authoritative net balance calculation: `Net = Paid - Share + Settlements Paid - Settlements Received`.
  - Exact-match + greedy settlement optimizer to minimize transaction count.
  - Full & partial settlement recording (UPI, Cash, Bank Transfer, Other) with permanent history and audit logs.
- **Recurring Expenses**: Schedule weekly, monthly, or yearly bills (rent, electricity, Wi-Fi, water) processed idempotently via `/api/cron/recurring` (configured in `vercel.json`).
- **Reports & Analytics**: Interactive Chart.js visualizations (monthly spending, category breakdown, group comparison), date/group/category filters, and **CSV** / **PDF** exports.
- **In-App Notifications & Audit Logs**: Real-time notifications for friend requests, group invites, expenses, and settlements.

---

## Project Structure

```text
src/
  app/
    (auth)/           # Login, Signup, Forgot Password
    (dashboard)/      # Dashboard, Groups, Friends, Expenses, Balances, Settlements, Reports, Notifications, Settings
    api/              # Next.js Route Handlers (Auth, Users, Friends, Groups, Expenses, Balances, Settlements, Reports, Recurring, Cron)
  components/         # Reusable UI primitives, AppShell, AddExpenseModal, SettleUpModal
  lib/
    auth/             # Password hashing, session management, rate limiting
    calculations/     # Integer-paise split calculators & Who-Pays-Whom settlement optimizer
    mongodb/          # MongoDB singleton client, transactions (withTransaction), indexes
    permissions/      # Server-side group & resource authorization checks
    utilities/        # Money/paise helpers, E.164 phone normalization, API error handler
    validations/      # Zod schemas
  services/           # Business logic layer (user, friend, group, expense, balance, settlement, recurring, notification, report, audit)
  types/              # TypeScript domain models
tests/
  unit/               # 17 unit tests covering all 18 financial calculation scenarios
  integration/        # End-to-end MongoDB replica-set transaction & acceptance tests
```

---

## Local Setup & Installation

1. **Install dependencies**:
   ```bash
   npm install
   ```

2. **Configure environment variables**:
   Copy `.env.example` to `.env.local` and fill in your values:
   ```bash
   cp .env.example .env.local
   ```
   Required variables:
   - `MONGODB_URI`: Your MongoDB Atlas connection string (must be a replica-set cluster for transactions).
   - `MONGODB_DB_NAME`: Database name (e.g. `splitmate`).
   - `SESSION_SECRET`: A strong random 64-char hex string.
   - `CRON_SECRET`: A strong random secret used to authorize `/api/cron/recurring`.

3. **Run development server**:
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000).

---

## Running Automated Tests

SplitMate includes unit tests for all financial calculations and an end-to-end integration test suite backed by `mongodb-memory-server` (wiredTiger replica set with real MongoDB transactions):

```bash
npm test
```

---

## MongoDB Atlas Setup Guide

1. Create a free or dedicated cluster at [MongoDB Atlas](https://www.mongodb.com/atlas).
2. Create a database user with **Read and write to any database** permissions.
3. Under **Network Access**, allow your local IP (for development) or `0.0.0.0/0` (for Vercel serverless functions).
4. Copy the **Node.js Driver** SRV connection string (`mongodb+srv://...`) into `MONGODB_URI`.
5. Indexes (unique `normalizedMobile`, sparse unique `normalizedEmail`, TTL `sessions`, `groupMembers`, `expenses`, `settlements`, `notifications`, `auditLogs`) are created automatically on first connection via `ensureIndexes()`.

---

## Vercel Deployment Guide

1. Push this repository to GitHub/GitLab/Bitbucket.
2. Import the project into [Vercel](https://vercel.com).
3. Add all environment variables from `.env.example` in **Project Settings → Environment Variables**.
4. Deploy. `vercel.json` automatically configures the daily Vercel Cron job at `/api/cron/recurring` (`0 6 * * *`) using `CRON_SECRET`.
