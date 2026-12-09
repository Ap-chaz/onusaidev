# Onusaidev

Implement exactly the screenshot and nothing else

This project was built with [Lovable](https://lovable.dev).

**Live app**: https://onusaidev.lovable.app

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/8ec2f128-c8ac-49f6-982d-82f250ae09e5).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```

## Study modules (frontend-only)

Onus AI ships an admin console (overview, corpus, flags, eval history, users, usage limits, institutions, audit log; open it from the profile menu or /app/admin), tutor (5 modes), a Moot Court page (`/app/moot`), briefs and citation graph, practice (IRAC, quizzes, past papers), revision (flashcards, progress, notes), study groups, lecturer portal, settings (M-Pesa STK, Low-Data, data export/delete) and admin (corpus, eval, flagged queue, users, usage). All calls go through `src/services/api.ts` and the DTOs in `src/types/api.ts`. With `VITE_USE_MOCK_API=true` (default) a demo corpus answers locally and notes, flashcards, offline packs and chats persist in localStorage. Demo excerpts are summaries, not verbatim law; the study aid is not legal advice.
