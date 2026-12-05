# Collab AI

**Collaborations just made easy and trustworthy.**

Collab AI is an AI-assisted creator-brand collaboration platform built to connect brands with emerging **micro and nano content creators**. It provides a centralized workspace for creator discovery, campaign management, deliverable reviews, and milestone-based payment tracking.

**Live Demo:** [View Live Deployment on Vercel](https://collab-ai-six.vercel.app/)

---

## Table of Contents

1. [Problems We Are Solving](#problems-we-are-solving)
2. [Our Solution](#our-solution)
3. [Technology Stack](#technology-stack)
4. [Key Features](#key-features)
5. [Product Screenshots](#product-screenshots)
6. [Project Architecture](#project-architecture)
7. [Project Folder Structure](#project-folder-structure)
8. [Installation and Setup](#installation-and-setup)
9. [Environment Variables](#environment-variables)
10. [Testing](#testing)
11. [CI/CD Pipeline](#cicd-pipeline)
12. [Future Enhancements](#future-enhancements)
13. [Contributing](#contributing)
14. [License](#license)

---

## Problems We Are Solving

1. **Fragmented Communication:** Brands and creators frequently coordinate campaigns across WhatsApp, Instagram DMs, and email threads. Key requirements, rates, and deliverables end up scattered across disconnected channels.
2. **Payment Delays and Uncertainty:** Emerging creators often face unclear payment timelines or delayed compensation after completing campaign deliverables.
3. **Creator Discovery Challenges:** Micro and nano creators with strong niche communities are often overlooked when discovery relies primarily on raw follower counts instead of niche relevance and audience fit.
4. **Lack of Structured Collaboration:** Without a dedicated workspace, managing campaign briefs, applications, content submissions, and payment records becomes error-prone for both sides.

---

## Our Solution

Collab AI addresses these gaps by bringing brands and creators into one structured, role-based platform:

- **AI-Assisted Creator Discovery (Client-Side Heuristic Scoring):** Currently implemented in `components/brand-dashboard-content.tsx` (`handleAIMatching`) using weighted niche matching (60%) and creator rating signals (40%) to rank top creator matches. LLM-based semantic search, RAG, and autonomous AI agents are **planned** and not yet implemented.
- **Dedicated Role Experiences:** Separate, tailored workspaces for **Brands** and **Creators** backed by Supabase Row-Level Security (RLS).
- **Centralized Collaboration Management:** Consolidates campaign creation, creator applications, active partnerships, deliverable uploads, and feedback in one place.
- **50/50 Milestone-Based Payment Structure (Product Model vs. Current Implementation):** Designed around a 50% upfront / 50% upon deliverable approval workflow to improve clarity between both parties.
  - **Implemented:** Payment record and status tracking (`Pending`, `Completed`, `Failed`) in the Supabase `payments` table, payment/checkout UI (`components/payment-modal.tsx`, `app/checkout/page.tsx`), and PDF invoice generation (`components/invoice-modal.tsx`).
  - **Planned:** Actual third-party escrow custody, automated milestone fund holds, and automated payment settlement/release are **not yet operational** (though `@stripe/stripe-js` and `stripe` packages are installed in `package.json`).

---

## Technology Stack

### Frontend
- **Framework:** Next.js 15 (App Router)
- **UI Library:** React 19
- **Language:** TypeScript 5
- **Styling:** Tailwind CSS v4 (`@tailwindcss/postcss`, `tw-animate-css`)
- **Component System:** shadcn/ui (built on Radix UI primitives) for accessible dialogs, tables, tabs, sidebars, forms, cards, and inputs
- **Animations:** Framer Motion & GSAP (`ScrollTrigger`) for landing page scroll storytelling and UI micro-interactions
- **Data Visualization & Exports:** Recharts for dashboard analytics charts; `jspdf` for invoice/PDF generation

### Backend and Database
- **BaaS & Database:** Supabase (PostgreSQL)
- **Authentication:** Supabase Auth supporting Email/Password sign-up/login and Google OAuth (`/auth/callback`)
- **Authorization & RBAC:** Role-Based Access Control (`brand`, `creator`, `admin`) stored in `profiles.role`, enforced via PostgreSQL Row-Level Security (RLS) policies, session verification in `proxy.ts`, and role-based dashboard routing (`app/dashboard/page.tsx`)

### DevOps & Hosting
- **Hosting:** Vercel
- **CI Pipeline:** GitHub Actions (`.github/workflows/deploy.yml`)
- **Containerization Support:** `Dockerfile`, `docker-compose.yml`, and `/api/health` endpoint

---

## Key Features

### Brand Features
- **Brand Registration & Auth:** Email/password and Google OAuth onboarding with brand profile setup.
- **Brand Dashboard:** Overview of active campaigns, total spend, campaign count, ROI summary, and reach/engagement charts.
- **Creator Discovery (`Find & Connect`):** Search and filter creators by niche, run AI-assisted matching, and invite creators directly to campaigns.
- **Campaign & Collaboration Management:** Create/edit/delete campaigns, accept or decline incoming creator applications, and review submitted deliverables via signed URLs.
- **Payment Tracking & Analytics:** View payment history and campaign analytics breakdowns.

### Creator Features
- **Creator Registration & Auth:** Email/password and Google OAuth onboarding with social platform, handle, niche, and follower details.
- **Creator Dashboard:** Overview of completed earnings, active collaborations, pending clearance, feedback ratings, and monthly earnings trends.
- **Opportunity Discovery (`Find & Connect`):** Browse and filter active brand campaigns by type (`Paid` / `Barter`) and category, and apply directly.
- **Deliverables & Collaboration Tracking:** View active partnerships and upload deliverable files or links for brand review.
- **Earnings & Feedback:** Track payment statuses (`Pending`, `Completed`) and exchange ratings/feedback with brands.

### AI & Matching Capability Status

| Capability | Status | Details |
| :--- | :--- | :--- |
| Niche & rating weighted creator matching (`handleAIMatching`) | Implemented (Client-Side) | Ranks creators in the Brand Dashboard using niche match (60%), rating (40%), and minor variance. |
| Semantic search / RAG / AI agents | Planned | Not present in the current codebase; scheduled for future backend integration. |

---

## Product Screenshots

Screenshots are reserved under `docs/screenshots/` (add image files locally or via PR to render previews):

| View | Expected Asset Path | Description |
| :--- | :--- | :--- |
| **Landing Page** | `docs/screenshots/landing-page.png` | Public landing page with pinned scroll storytelling, Brand/Creator split, and workflow overview. |
| **Brand Dashboard** | `docs/screenshots/brand-dashboard.png` | Brand KPI summary, campaign management, and collaboration tracking. |
| **Creator Dashboard** | `docs/screenshots/creator-dashboard.png` | Creator earnings overview, active collaborations, and deliverable uploads. |
| **Creator Discovery** | `docs/screenshots/creator-discovery.png` | Niche filtering and AI-assisted creator match scoring interface. |

---

## Project Architecture

```mermaid
flowchart TB
    subgraph Users["Users"]
        B["Brand User"]
        C["Creator User"]
    end

    subgraph Repo["GitHub Repository (main / develop)"]
        GIT["Source Code"]
    end

    subgraph Frontend["Next.js App Router (Deployed Separately on Vercel)"]
        LP["Public Landing Page (/)"]
        AUTH["Auth Pages (/login, /signup, /auth/callback)"]
        PROXY["Session Guard (proxy.ts)"]
        RBAC["Role Router (/dashboard)"]
        BD["Brand Dashboard (/dashboard/brand)"]
        CD["Creator Dashboard (/dashboard/creator)"]
    end

    subgraph Supabase["Supabase Backend"]
        SA["Supabase Auth (Email + Google OAuth)"]
        PG["PostgreSQL + RLS Policies\n(profiles, campaigns, collaborations,\npayments, deliverables, feedback)"]
        ST["Supabase Storage (Deliverable Files)"]
    end

    subgraph CI["GitHub Actions CI (.github/workflows/deploy.yml)"]
        GHA["Lint Job Only\n(pnpm install + pnpm run lint)"]
    end

    GIT -. "Push / PR (main, develop)" .-> GHA
    GIT -. "Vercel Git Integration\n(Independent of GitHub Actions)" .-> Frontend
    B --> LP
    C --> LP
    B --> AUTH
    C --> AUTH
    AUTH --> SA
    B --> PROXY
    C --> PROXY
    PROXY --> SA
    PROXY --> RBAC
    RBAC -->|role = brand| BD
    RBAC -->|role = creator| CD
    BD --> PG
    CD --> PG
    BD --> ST
    CD --> ST
```

---

## Project Folder Structure

```text
collab-ai/
├── .github/
│   └── workflows/
│       └── deploy.yml                  # GitHub Actions CI workflow (linting)
├── app/
│   ├── api/health/route.ts             # Health check endpoint for monitoring/Docker
│   ├── auth/                           # OAuth callback & auth error routes
│   ├── complete-profile/               # Post-OAuth profile completion flow
│   ├── dashboard/
│   │   ├── page.tsx                    # Role-based redirect (/brand, /creator, /admin)
│   │   ├── brand/                      # Brand dashboard layout & page
│   │   ├── creator/                    # Creator dashboard layout & page
│   │   └── admin/                      # Admin dashboard layout & page
│   ├── login/                          # Login page (Email + Google OAuth)
│   ├── signup/                         # Role-aware signup (?role=brand|creator)
│   ├── pricing/                        # Pricing page
│   ├── globals.css                     # Tailwind CSS v4 tokens & dashboard theme
│   ├── layout.tsx                      # Root layout, Inter font, ThemeProvider
│   └── page.tsx                        # Public landing page
├── components/
│   ├── landing/                        # Modular landing page sections
│   │   ├── navbar.tsx
│   │   ├── hero-section.tsx
│   │   ├── problems-section.tsx        # GSAP ScrollTrigger pinned storytelling
│   │   ├── audience-split-section.tsx
│   │   ├── how-it-works-section.tsx
│   │   ├── final-cta-section.tsx
│   │   └── footer.tsx
│   ├── ui/                             # shadcn/ui (Radix) primitive components
│   ├── brand-dashboard-content.tsx     # Brand workspace tabs & views
│   ├── brand-sidebar.tsx               # Brand navigation sidebar
│   ├── influencer-dashboard-content.tsx # Creator workspace tabs & views
│   └── influencer-sidebar.tsx          # Creator navigation sidebar
├── lib/
│   ├── supabase/
│   │   ├── client.ts                   # Browser Supabase client
│   │   ├── server.ts                   # Server Supabase client
│   │   └── queries.ts                  # Database queries & mutations
│   ├── animations.ts                   # Shared Framer Motion variants
│   └── auth.ts                         # Client auth helpers & types
├── public/                             # Static images, avatars, and SVG icons
├── supabase/
│   ├── schema.sql                      # PostgreSQL tables, RLS policies & triggers
│   ├── fix_deliverable_permissions.sql # Storage/deliverable policy updates
│   └── fix_rls_policies.sql            # RLS policy refinements
├── proxy.ts                            # Next.js request session & route guard
├── Dockerfile                          # Container build definition
├── docker-compose.yml                  # Local container orchestration
└── package.json                        # Dependencies and scripts
```

---

## Installation and Setup

### Prerequisites
- **Node.js** 20+ (CI uses Node.js 24)
- **pnpm** (recommended, as `pnpm-lock.yaml` is used)
- A **Supabase** project with the schema from `supabase/schema.sql` applied

### 1. Clone the Repository
```bash
git clone https://github.com/<your-username>/collab-ai.git
cd collab-ai
```

### 2. Install Dependencies
```bash
pnpm install
```

### 3. Configure Environment Variables
Create a `.env.local` file in the project root and add your Supabase project credentials (see [Environment Variables](#environment-variables)).

### 4. Initialize the Database
Open your Supabase Dashboard → **SQL Editor**, and run the SQL scripts in `supabase/schema.sql` (followed by `supabase/fix_rls_policies.sql` and `supabase/fix_deliverable_permissions.sql` if needed).

### 5. Start the Development Server
```bash
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

---

## Environment Variables

| Variable | Scope | Description |
| :--- | :--- | :--- |
| `NEXT_PUBLIC_SUPABASE_URL` | Public (Client & Server) | Your Supabase project URL used by `lib/supabase/client.ts`, `lib/supabase/server.ts`, and `proxy.ts`. |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Public (Client & Server) | Your Supabase anonymous/public API key for client and SSR authentication & RLS-protected queries. |

> Never commit `.env.local` or expose private service-role keys in version control.

---

## Testing

No automated unit, integration, or end-to-end test suite (such as Jest, Vitest, or Playwright) or `test` script is currently configured in `package.json`.

Verification currently relies on the following checks:

```bash
# Run ESLint across the codebase
pnpm run lint

# Run TypeScript type checking
npx tsc --noEmit

# Build the production Next.js bundle
pnpm run build
```

For runtime health verification (e.g., in Docker or monitoring), a health-check endpoint is available at `GET /api/health` (`app/api/health/route.ts`).

---

## CI/CD Pipeline

The repository includes a GitHub Actions workflow at `.github/workflows/deploy.yml`.

### Continuous Integration (CI) — Active
- **Triggers:**
  - `push` to `main` and `develop`
  - `pull_request` targeting `main`
- **Pipeline Steps (`lint` job on `ubuntu-latest`):**
  1. Checks out the repository (`actions/checkout@v4`)
  2. Sets up Node.js 24 (`actions/setup-node@v4`)
  3. Enables Corepack (`corepack enable`)
  4. Installs dependencies (`pnpm install`)
  5. Runs ESLint (`pnpm run lint`)

### Continuous Deployment (CD)
- **Vercel Hosting:** Production deployment is handled via **Vercel** directly from the connected repository. The active GitHub Actions workflow (`deploy.yml`) only runs linting and does **not** trigger or execute Vercel deployments.
- **Docker Build Job:** A commented-out `build` job using Docker Buildx exists in `.github/workflows/deploy.yml` as a template for container registry builds, but automated Docker image building/pushing is not active.

```mermaid
flowchart LR
    A["Push (main / develop) or PR (main)"] --> B["GitHub Actions CI\nCheckout + Node 24 + Corepack"]
    B --> C["pnpm install"]
    C --> D["pnpm run lint"]
    A -. "Separate Vercel Git Integration" .-> E["Vercel Build & Deployment"]
```

---

## Future Enhancements

The following capabilities are **planned** for future iterations and are not yet fully implemented:

- **Advanced AI Recommendations:** Semantic matching and automated creator scoring based on deeper engagement and audience demographics.
- **Automated Payment Gateway & Milestone Escrow:** Live payment gateway settlement (e.g., Stripe) to automate 50% upfront and 50% post-approval payouts.
- **Enhanced Campaign Analytics:** Deeper conversion tracking, post-level performance metrics, and automated reporting.
- **Real-Time Notifications & Messaging:** In-app notification feeds and real-time brand-creator chat within collaboration rooms.
- **AI-Assisted Campaign Workflows:** Automated brief generation and deliverable review assistance.

---

## Contributing

Contributions are welcome. To propose changes:

1. Fork the repository and create a feature branch from `develop` (or `main`).
2. Install dependencies with `pnpm install`.
3. Ensure `pnpm run lint` passes without errors before committing.
4. Open a Pull Request describing your changes and the areas tested.

---

## License

No `LICENSE` file is currently present in this repository; licensing terms are **not yet specified**. All rights remain with the project owner until a license is added.

