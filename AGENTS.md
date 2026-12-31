# smartphone-spec

Platform spesifikasi smartphone sekelas GSMArena — Next.js 15, React 19, TypeScript, Prisma, PostgreSQL.

## Overview

- SmartSpec — Platform Spesifikasi Smartphone
- Platform spesifikasi smartphone sekelas GSMArena. Dibangun dengan **Next.js 15
- (App Router) + React 19 + TypeScript**, **PostgreSQL 16 + Prisma**, **CSS Modules

## Stack

- Languages: TypeScript, Python, JavaScript
- Framework: next

## Commands

- test: `npm test`
- build: `npm run build`
- dev: `npm run dev`

## Structure

- `backups/`
- `certs/`
- `prisma/`
- `projects-proof/`
- `public/`
- `scripts/`
- `src/`
- `tasks/`
- `tests/`
- `defined.txt`
- `DESIGN.md`
- `dev.db`
- `next-env.d.ts`
- `next.config.mjs`
- `package-lock.json`
- `package.json`
- `PRD.md`
- `README.md`
- `ROADMAP.md`
- `RULES.md`

## Conventions

- Next.js 15 App Router (Server Components + Server Actions), React 19, TypeScript strict.
- Prisma 6 with PostgreSQL 16; schema in `prisma/schema.prisma`.
- CSS Modules + CSS variables from `DESIGN.md`; UI responsive 320px+ and WCAG 2.1 AA.
- Workspace rules live in `.livechat/RULES.md` (keep each file under 4,000 bytes).
- Project docs: `README.md`, `PRD.md`, `DESIGN.md`, `ROADMAP.md`.

## Notes for the Agent

- Read this file before starting work in this project.
- This file is project context (what this repo is). Agent identity lives in SOUL.md.
