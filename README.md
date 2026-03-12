# TaskFlow — Smart Task Management (Supabase Edition)

> Full-stack productivity app with a GitHub-inspired UI.  
> **Node.js · Express · Supabase (PostgreSQL) · Vanilla JS**

![TaskFlow](https://img.shields.io/badge/TaskFlow-v2.0-238636?style=flat-square)
![Node](https://img.shields.io/badge/Node.js-18%2B-339933?style=flat-square&logo=node.js)
![Supabase](https://img.shields.io/badge/Supabase-PostgreSQL-3ecf8e?style=flat-square&logo=supabase)

---

## ✨ Features

| Feature | Details |
|---|---|
| **Full CRUD** | Create, read, update, delete tasks with subtasks |
| **Kanban Board** | Drag-and-drop across To Do / In Progress / Done |
| **Calendar View** | Monthly view with colour-coded task pills |
| **Analytics** | Charts for completions, priority, category, weekly trends |
| **Dark / Light mode** | Toggleable, persisted per user |
| **Offline mode** | Frontend falls back to localStorage if backend is unavailable |
| **Subtasks** | Nested subtasks in a separate DB table with progress bar |
| **Filters & Search** | Filter by status, priority, category; global search |
| **Bulk actions** | Select multiple tasks → delete or update |
| **Achievements** | Gamified badges + streak tracking |
| **Recurring tasks** | Stored as JSONB recurrence object |
| **JWT Auth** | Register / login with bcrypt-hashed passwords |

---

## 🗂 Project Structure

```
taskflow/
├── README.md
├── database/
│   └── schema.sql              ← PostgreSQL schema for Supabase
├── frontend/
│   ├── index.html              ← App shell (all views)
│   ├── styles.css              ← Full stylesheet (dark + light themes)
│   └── js/
│       ├── api.js              ← HTTP client + localStorage fallback
│       ├── store.js            ← Central state store
│       ├── ui.js               ← Shared DOM helpers
│       ├── tasks.js            ← Task CRUD, modal, filters
│       ├── kanban.js           ← Drag-and-drop Kanban
│       ├── calendar.js         ← Calendar view
│       ├── analytics.js        ← Chart.js charts + achievements
│       └── app.js              ← Router, init, theme, sidebar
└── backend/
    ├── server.js               ← Express entry point (no Mongoose)
    ├── db.js                   ← Supabase client singleton
    ├── package.json
    ├── .env.example
    ├── middleware/
    │   ├── auth.js             ← JWT verify → Supabase user lookup
    │   └── errorHandler.js
    ├── routes/
    │   ├── auth.js
    │   ├── tasks.js
    │   ├── categories.js
    │   └── analytics.js
    └── controllers/
        ├── authController.js       ← bcrypt + JWT, no Supabase Auth
        ├── taskController.js       ← Full CRUD with subtasks join
        ├── categoryController.js
        └── analyticsController.js
```

---

## 🚀 Setup Guide

### Step 1 — Create a Supabase project

1. Go to [https://supabase.com](https://supabase.com) and sign in (free tier is enough)
2. Click **New project**, choose a name, region, and database password
3. Wait ~2 minutes for the project to provision

### Step 2 — Apply the database schema

1. In your Supabase project, open the **SQL Editor** (left sidebar)
2. Click **New query**
3. Copy the entire contents of **`database/schema.sql`** and paste it in
4. Click **Run** (▶️)
5. You should see: *Success. No rows returned.*

This creates all 5 tables (`users`, `categories`, `tasks`, `subtasks`, `notifications`),
indexes, triggers, and RLS policies in one shot.

### Step 3 — Get your API keys

In your Supabase project → **Project Settings** → **API**:

| Key | Where to find it | Used for |
|-----|-----------------|---------|
| **Project URL** | "Project URL" | `SUPABASE_URL` |
| **service_role** (secret) | "Project API Keys" → service_role | `SUPABASE_SERVICE_ROLE_KEY` |

> ⚠️ The `service_role` key bypasses RLS. **Never expose it to the browser.**  
> Only use it server-side (in your `.env` file).

### Step 4 — Configure the backend

```bash
cd taskflow/backend
cp .env.example .env
```

Edit `.env`:
```env
PORT=5000
NODE_ENV=development
FRONTEND_URL=http://localhost:5000

SUPABASE_URL=https://your-project-id.supabase.co
SUPABASE_SERVICE_ROLE_KEY=eyJhbGc...your_service_role_key...

JWT_SECRET=a_long_random_string_at_least_32_characters_long
JWT_EXPIRE=7d
```

### Step 5 — Install & run

```bash
cd taskflow/backend
npm install
npm run dev          # nodemon — auto-reloads on changes
# or
npm start            # production
```

Open [http://localhost:5000](http://localhost:5000)

The first user to register gets 5 default categories seeded automatically (Work, Personal, Health, Learning, Finance).

---

## 🔌 API Reference

Base URL: `http://localhost:5000/api`

All routes except `POST /auth/register` and `POST /auth/login` require:
```
Authorization: Bearer <jwt_token>
```

### Auth

| Method | Endpoint | Body | Description |
|--------|----------|------|-------------|
| `POST` | `/auth/register` | `{ name, email, password }` | Register new user |
| `POST` | `/auth/login` | `{ email, password }` | Login → returns JWT |
| `GET`  | `/auth/me` | — | Get current user |
| `PUT`  | `/auth/profile` | `{ name?, avatar?, theme? }` | Update profile |

### Tasks

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET`    | `/tasks` | List tasks (paginated, filtered) |
| `POST`   | `/tasks` | Create task + subtasks |
| `GET`    | `/tasks/:id` | Single task with category + subtasks |
| `PUT`    | `/tasks/:id` | Full update (replaces subtasks if provided) |
| `DELETE` | `/tasks/:id` | Delete (subtasks CASCADE) |
| `PATCH`  | `/tasks/bulk` | Bulk delete/complete/pin/archive |
| `PATCH`  | `/tasks/:id/subtasks/:subtaskId` | Toggle subtask completed |
| `POST`   | `/tasks/:id/duplicate` | Clone a task |

**Query parameters for `GET /tasks`:**

| Param | Type | Example |
|-------|------|---------|
| `status` | string | `?status=todo` |
| `priority` | string | `?priority=high` |
| `category_id` | UUID | `?category_id=abc-123` |
| `sort_by` | string | `?sort_by=due_date` |
| `order` | `asc`\|`desc` | `?order=asc` |
| `search` | string | `?search=meeting` |
| `due_today` | `true` | `?due_today=true` |
| `overdue` | `true` | `?overdue=true` |
| `pinned` | `true` | `?pinned=true` |
| `page` | number | `?page=2` |
| `limit` | number | `?limit=25` |

**Example `POST /tasks` body:**
```json
{
  "title": "Review pull request #42",
  "description": "Check the auth refactor branch",
  "priority": "high",
  "status": "todo",
  "category_id": "uuid-of-work-category",
  "due_date": "2025-12-31T17:00:00Z",
  "tags": ["code-review", "sprint-3"],
  "is_pinned": false,
  "recurrence": { "frequency": "weekly", "interval": 1 },
  "subtasks": [
    { "title": "Read the diff", "completed": false },
    { "title": "Leave inline comments", "completed": false }
  ]
}
```

### Categories

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET`    | `/categories` | List with task counts |
| `POST`   | `/categories` | Create (`{ name, color, icon? }`) |
| `PUT`    | `/categories/:id` | Update |
| `DELETE` | `/categories/:id` | Delete (tasks set to uncategorised) |

### Analytics

```
GET /api/analytics
→ { summary, weekly, priorityBreakdown, categoryBreakdown, recentCompleted, streak }
```

### Health

```
GET /api/health
→ { status: "ok", database: "supabase", timestamp: "..." }
```

---

## 🗄 Database Schema

### Entity Relationship

```
users
  ├── categories (user_id FK)
  └── tasks (user_id FK)
        ├── categories (category_id FK → nullable)
        └── subtasks (task_id FK, CASCADE delete)
```

### Key Decisions

| Decision | Reason |
|----------|--------|
| Subtasks as a **separate table** | Relational model — easier to query, index, and count |
| **JSONB** for recurrence | Flexible schema for frequency/interval/endDate without extra columns |
| **TEXT[]** for tags | Native Postgres array — queryable with `@>` operator |
| **RLS enabled** | Defence-in-depth; service_role key bypasses it server-side |
| **Triggers** for `updated_at` | Consistent, automatic, never forgotten |
| **Trigger** for `completed_at` | Auto-set/clear when status changes — no app logic needed |
| **bcrypt + our own JWT** | Simple, self-contained; doesn't require Supabase Auth configuration |

---

## ⌨️ Keyboard Shortcuts

| Key | Action |
|-----|--------|
| `N` | New task |
| `1–6` | Navigate views |
| `⌘K` / `Ctrl+K` | Focus global search |
| `Esc` | Close modal |

---

## 🛠 Tech Stack

| Layer | Tech |
|-------|------|
| Frontend | HTML5 · CSS3 (Grid/Flexbox) · Vanilla JS |
| Charts | Chart.js 4 (CDN) |
| Backend | Node.js 18+ · Express 4 |
| Database | **Supabase** (PostgreSQL 15) |
| ORM/Client | `@supabase/supabase-js` v2 |
| Auth | `bcryptjs` + `jsonwebtoken` (custom JWT layer) |
| Security | `helmet` · `express-rate-limit` · `express-validator` |

---

## 🔧 Troubleshooting

**"SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set"**  
→ Copy `.env.example` to `.env` and fill in both values from your Supabase dashboard.

**"relation 'users' does not exist"**  
→ The schema hasn't been applied yet. Run `database/schema.sql` in the Supabase SQL Editor.

**JWT errors on every request**  
→ Make sure `JWT_SECRET` in `.env` is at least 32 characters and matches what was used to sign tokens.

**CORS errors in browser**  
→ Set `FRONTEND_URL=http://localhost:3000` (or wherever your frontend is served) in `.env`.

**App works without a backend**  
→ That's intentional — `frontend/js/api.js` detects backend unavailability and transparently falls back to `localStorage` with demo data.
