# SplitEasy — Full-Stack Group Expense Tracker

SplitEasy is an INR expense-sharing dashboard built with **MongoDB, Express, React, and Node.js** for Week 2 of the CodGen MERN Full Stack Virtual Internship. People and expenses are persisted in MongoDB so data survives page refreshes.

## Project Structure

```text
.
├── client/          # React + TypeScript + Vite frontend
├── server/          # Express + Mongoose backend API
│   ├── models/      # Person and Expense Mongoose schemas
│   ├── routes/      # /api/people and /api/expenses routes
│   ├── tests/       # API integration tests
│   └── .env.example # Sample environment variables
└── README.md
```

## Prerequisites

- Node.js 24+ and npm
- A MongoDB Atlas cluster (or local MongoDB instance)

## Setup & Running Locally

### 1. Start the Backend (`server/`)

```sh
cd server
npm install
```

Create a `server/.env` file using `server/.env.example` as a template:

```env
PORT=5000
MONGO_URI=mongodb+srv://<username>:<password>@cluster0.example.mongodb.net/spliteasy?retryWrites=true&w=majority
```

> Never commit your `.env` file. It is listed in `.gitignore`.

Start the Express API server:

```sh
npm run dev
```

You should see `Connected to MongoDB` and `Server listening on http://localhost:5000`.

### 2. Start the Frontend (`client/`)

In a separate terminal:

```sh
cd client
npm install
npm run dev
```

Open the URL printed by Vite (by default `http://localhost:5173`). Vite proxies `/api` requests to `http://localhost:5000`. (For production or a custom API host, set `VITE_API_URL` in `client/.env`.)

## API Endpoints

| Method & Path | Description | Success Status |
| --- | --- | --- |
| `GET /api/people` | List all people | `200` |
| `POST /api/people` | Add a person (`{ "name": "Aman" }`), rejects duplicates | `201` |
| `DELETE /api/people/:id` | Remove a person and their expenses | `200` |
| `GET /api/expenses` | List all expenses, newest first | `200` |
| `POST /api/expenses` | Add an expense (`{ "description": "Dinner", "amount": 900, "paidBy": "Aman" }`) | `201` |
| `PUT /api/expenses/:id` | Edit an expense | `200` |
| `DELETE /api/expenses/:id` | Delete an expense | `200` |

Invalid input returns `400` with a clear `{ "error": "..." }` message, and unknown IDs return `404`.

## Tests & Checks

Server API integration tests (uses `TEST_MONGO_URI` or `mongodb://127.0.0.1:27017/spliteasy_test`):

```sh
cd server
npm test
```

Client unit tests, linter, and production build:

```sh
cd client
npm test
npm run lint
npm run build
```
"# week2" 
