# Brainsta AI

Smart English vocabulary trainer with AI-assisted word autofill, quizzes, stories, spaced repetition (Ebbinghaus curve), and Telegram Bot / Mini App authentication.

## Project Structure

- `backend/` — Express + TypeScript + Prisma (PostgreSQL) + Redis + Gemini AI + Telegraf bot
- `frontend/` — Next.js 14 (App Router) + Tailwind CSS + Telegram Mini App integration
- `shared/` — Shared TypeScript types
- `docker-compose.yml` — Local Redis service

## Quick Start

### 1. Start Redis (optional, falls back to in-memory)

```bash
docker compose up -d
```

### 2. Configure Environment Variables

Copy the templates and fill in real values (never commit `.env` or `.env.local`):

- `backend/.env.example` → `backend/.env`
- `frontend/.env.example` → `frontend/.env.local`

### 3. Install Dependencies

```bash
cd backend && npm install
cd ../frontend && npm install
```

### 4. Apply Database Migrations

```bash
cd backend
npx prisma generate
npx prisma migrate deploy
```

### 5. Run Locally

```bash
npm run dev:backend   # http://localhost:5000
npm run dev:frontend  # http://localhost:3001
```

## Production Build

```bash
npm run build
```
