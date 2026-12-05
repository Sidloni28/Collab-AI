# Collab AI

**Collaborations just made easy and trustworthy.**

Collab AI is an AI-assisted creator-brand collaboration platform focused on **micro and nano creators**. It centralizes creator discovery, campaign management, deliverable reviews, and milestone-based payment tracking in one workspace.

**Live Demo:** [View on Vercel](https://collab-ai-placeholder.vercel.app) *(Placeholder — replace with your Vercel deployment URL; none is stored in repo config.)*

---

## Why Collab AI

| Problem | Collab AI Solution |
| :--- | :--- |
| **Fragmented Communication** across WhatsApp, Instagram DMs, and email | **Centralized Workspace** for campaign briefs, applications, deliverables, and feedback |
| **Payment Uncertainty** and delayed creator payouts | **50/50 Milestone Model** (50% upfront, 50% on deliverable approval) |
| **Micro/Nano Discovery** hidden behind follower-count filters | **AI-Assisted Matching** prioritizing niche relevance and rating signals |
| **Unstructured Workflows** across spreadsheets and chats | **Role-Based Dashboards** tailored separately for Brands and Creators |

> **Implementation Note:** Creator matching (`handleAIMatching` in `components/brand-dashboard-content.tsx`) currently uses client-side weighted scoring (60% niche match, 40% rating). Payment records and statuses (`Pending`, `Completed`, `Failed`) are tracked in Supabase `payments`, with PDF invoices via `jspdf`; automated third-party escrow custody, live gateway settlement, and LLM/RAG matching are **planned**.

---

## Product Screenshots

### Landing Page
![Collab AI Landing Page](docs/screenshots/landing-page.png)

### Product Workflow
![Collab AI Product Workflow](docs/screenshots/product-workflow.png)

### Brand Dashboard
![Collab AI Brand Dashboard](docs/screenshots/Brand-dashboard.png)

### Creator Discovery (Find & Connect)
![Collab AI Creator Discovery](docs/screenshots/find-connect-brand-dashboard.png)

### Creator Dashboard
![Collab AI Creator Dashboard](docs/screenshots/Creator-Dashboard.png)

### Footer & Closing CTA
![Collab AI Footer](docs/screenshots/footer-page.png)

---

## Tech Stack

- **Frontend:** Next.js 15 (App Router), React 19, TypeScript 5, Tailwind CSS v4, shadcn/ui (Radix UI), Framer Motion, GSAP (`ScrollTrigger`), Recharts, `jspdf`
- **Backend & Auth:** Supabase (PostgreSQL with Row-Level Security, Email + Google OAuth via `/auth/callback`, Storage)
- **RBAC:** `brand`, `creator`, and `admin` roles in `profiles.role`, guarded by `proxy.ts` and routed via `app/dashboard/page.tsx`
- **Hosting & CI:** Vercel (hosting), GitHub Actions (`.github/workflows/deploy.yml`), Docker (`Dockerfile`, `docker-compose.yml`)

---

## Key Features

**For Brands (`/dashboard/brand`):**
- Email/password and Google OAuth onboarding
- Campaign CRUD, application review (accept/decline), and deliverable inspection via signed URLs
- Niche-based creator search and client-side AI match scoring (`Find & Connect`)
- Spend, ROI, and payment history tracking

**For Creators (`/dashboard/creator`):**
- Profile onboarding with social platform, handle, niche, and follower count
- Opportunity discovery filtered by type (`Paid` / `Barter`) and category
- Active collaboration tracking and deliverable file/link uploads
- Earnings overview, pending clearance tracking, and brand feedback

---

## Architecture

```mermaid
flowchart LR
    U["Brand & Creator Users"] --> FE["Next.js App Router\n(Vercel)"]
    FE --> Guard["Session & Role Router\n(proxy.ts + /dashboard)"]
    Guard --> SB["Supabase\n(Auth · PostgreSQL RLS · Storage)"]
    Repo["GitHub Repo\n(main / develop)"] -. "Push / PR" .-> CI["GitHub Actions CI\n(pnpm run lint)"]
    Repo -. "Vercel Git Integration" .-> FE
```

---

## Quick Start & Environment Variables

**Prerequisites:** Node.js 20+ (CI uses Node 24), `pnpm`, and a Supabase project.

```bash
git clone https://github.com/<your-username>/collab-ai.git
cd collab-ai
pnpm install
```

Create `.env.local` in the root directory:

| Variable | Scope | Description |
| :--- | :--- | :--- |
| `NEXT_PUBLIC_SUPABASE_URL` | Public (Client & Server) | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Public (Client & Server) | Supabase anonymous/public key |

Apply `supabase/schema.sql` (and `supabase/fix_rls_policies.sql` / `supabase/fix_deliverable_permissions.sql` if needed) in the Supabase SQL Editor, then run:

```bash
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000).

---

## Testing & CI/CD

No automated unit, integration, or E2E test suite is configured in `package.json` yet. Current verification commands:

```bash
pnpm run lint      # ESLint check
npx tsc --noEmit   # TypeScript check
pnpm run build     # Production Next.js build
```

A runtime health endpoint is also available at `GET /api/health`.

- **GitHub Actions CI (`.github/workflows/deploy.yml`):** Runs `pnpm install` and `pnpm run lint` on Node 24 for pushes to `main`/`develop` and PRs to `main`. It does **not** deploy to Vercel (the Docker build job in `deploy.yml` is commented out).
- **Deployment (CD):** Handled independently via **Vercel**.

---

## Future Enhancements (Planned)

- Semantic/LLM-powered creator recommendations and automated campaign workflows
- Automated payment gateway settlement (e.g., Stripe) for 50/50 milestone escrow
- Deeper post-level campaign analytics and real-time in-app messaging

---

## Contributing & License

- **Contributing:** Fork the repo, branch from `develop` or `main`, run `pnpm run lint` before committing, and open a Pull Request.
- **License:** No `LICENSE` file exists in this repository yet (not yet specified).
