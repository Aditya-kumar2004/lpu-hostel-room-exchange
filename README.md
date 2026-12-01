<div align="center">

<img src="frontend/src/assets/logos/lpu-wordmark.png" alt="Lovely Professional University" width="300" />

# LPU Hostel Room Exchange & Multi-Party Swap Platform

**An official, policy-validated portal for hostel room exchanges, multi-party rotations (3–5 students), warden approvals, and atomic bed occupancy updates.**

[![Frontend](https://img.shields.io/badge/Frontend-React%2019%20%2B%20TanStack%20Start-61DAFB?logo=react&logoColor=white)](#tech-stack)
[![Styling](https://img.shields.io/badge/UI-Tailwind%20CSS%20v4-38B2AC?logo=tailwind-css&logoColor=white)](#tech-stack)
[![Backend](https://img.shields.io/badge/Backend-Django%206.1%20%2B%20DRF-092E20?logo=django&logoColor=white)](#tech-stack)
[![Database](https://img.shields.io/badge/Database-PostgreSQL-4169E1?logo=postgresql&logoColor=white)](#tech-stack)
[![Auth](https://img.shields.io/badge/Auth-SimpleJWT%20%2B%20Token%20Blacklist-F97316)](#backend-backendproject)

</div>

---

## Overview

In university hostels, post-allocation room swaps often happen informally through chat groups and manual desk visits — causing occupancy records to drift out of date, eligibility rules to be skipped, and transfer histories to go unrecorded.

This platform provides **one auditable channel** for **Lovely Professional University (LPU)** hostel room exchanges:
- **Students** submit exchange requests with room preferences and respond to swap proposals.
- **Eligibility & Policy Engine** validates cooling-off periods, fee/disciplinary holds, and gender-block rules before matching.
- **Matching Engine** detects both direct (`2-way`) swaps and multi-party (`3–5` student) rotation chains.
- **Wardens & Chief Warden** review and approve accepted chains (intra-hostel vs cross-hostel).
- **PostgreSQL Atomic Execution** locks beds in primary-key order and updates occupancy with an auditable transfer record.

---

## System Architecture

```mermaid
flowchart LR
    UI["React + TanStack Start UI (Port 8080)"]
    API["Django REST Framework API (Port 8000)"]
    AUTH["accounts app (JWT Auth + OTP Reset)"]
    HOSTELS["hostels app (Hostels, Blocks, Rooms, Allocations)"]
    EXCH["exchanges app (Policy, Cycle Engine, Atomic Swap) [Planned]"]
    DB[("PostgreSQL (ACID + select_for_update)")]
    CELERY["Celery Beat (Proposal Expiry Sweep) [Planned]"]

    UI -->|"HTTPS / JSON + Bearer JWT"| API
    API --> AUTH
    API --> HOSTELS
    API --> EXCH
    AUTH --> DB
    HOSTELS --> DB
    EXCH --> DB
    CELERY --> EXCH
```

---

## Current Progress (What Is Built So Far)

### Frontend (`frontend/`)
- **Landing Page (`/`):** Hero carousel, How It Works, Features, Roles & Permissions overview, Stats, FAQ accordion, Contact form, Navbar, and Footer.
- **Authentication & Account Recovery:**
  - `/login`: Role-aware Sign In (`Student`, `Warden`, `Chief Warden`, `Hostel Admin`, `Dean`), email or registration-number login, password toggle, and demo quick-fill.
  - `/register`: Create Account page with a 3-image right-to-left campus/hostel carousel, synchronized motivational quotes, role-aware Hostel/Room validation, and Terms & Privacy drawer.
  - `/forgot-password`: 4-step Account Recovery (`Email` → `6-digit OTP` with paste & resend countdown → `New Password` with live strength indicators → `Done`).
- **Role-Guarded Dashboard Shells & Common Pages:**
  - `/student`, `/warden`, `/chief-warden`, `/admin`, `/dean` protected by `DashboardLayout` and persisted Zustand auth store (`src/store/auth.js`).
  - `/recommendations`: AI Room Finder powered by a TanStack Start server function (`src/lib/recommend.functions.js`) with pre-LLM gender-block filtering.
  - `/profile`, `/notifications`, `/settings`, and `/unauthorized`.
  - Configurable `USE_MOCK` API layer (`src/services/api.js`, `src/services/authService.js`) ready to switch between mock data and Django REST endpoints.

### Backend (`backend/Project/`)
- **Core Setup (`Project/`):** PostgreSQL configuration via `.env` (`python-dotenv`), CORS configured for `http://localhost:8080`, DRF + SimpleJWT with `token_blacklist`, and console email backend for local OTP testing.
- **`accounts` App:**
  - Custom `User` model (`email` login, `reg_no`, `role`, `phone_number`, `hostel`, `room`) and `PasswordResetOTP` model.
  - Endpoints aligned with frontend auth payloads (`fullName`, `regNo`, `identifier`, JWT `access`/`refresh`, `user.name`):
    - `POST /api/auth/register/`
    - `POST /api/auth/login/` (email or `reg_no` + role check)
    - `POST /api/auth/logout/` (refresh token blacklisting)
    - `GET /api/auth/profile/`
    - `POST /api/auth/password-reset/`, `POST /api/auth/password-reset/verify-otp/`, `POST /api/auth/password-reset/confirm/`
  - Django Admin registration, initial migration (`0001_initial.py`), and `APITestCase` unit tests.
- **`hostels` App:**
  - Models: `Hostel` (`gender_policy`: `BOYS`/`GIRLS`/`COED`), `Block`, `Room`, and `RoomAllocation` (enforcing `one_active_room_per_student` partial unique constraint and room capacity limits).
  - Role-based permissions (`hostels/permissions.py`), nested display serializer fields, query filtering (`?hostel=`, `?hostel_code=`, `?block=`, `?room_type=`, `?status=`, `?is_active=`), detail endpoints, initial migration (`0001_initial.py`), and `APITestCase` tests:
    - `GET/POST /api/hostels/` & `GET/PATCH/DELETE /api/hostels/<id>/`
    - `GET/POST /api/blocks/` & `GET/PATCH/DELETE /api/blocks/<id>/`
    - `GET/POST /api/rooms/` & `GET/PATCH/DELETE /api/rooms/<id>/`
    - `GET/POST /api/allocations/` & `GET/PATCH/DELETE /api/allocations/<id>/`

---

## User Roles & Permissions

| Role | Code | Responsibilities |
| --- | --- | --- |
| **Student** | `STUDENT` | Create/withdraw exchange requests, accept or decline swap proposals, view personal allocations & transfer records |
| **Warden** | `WARDEN` | Manage room allocations and approve/reject intra-hostel exchange proposals with remarks |
| **Chief Warden** | `CHIEF_WARDEN` | Oversee and approve cross-hostel exchange chains and monitor warden approvals |
| **Hostel Admin** | `HOSTEL_ADMIN` | Configure hostels, blocks, rooms, policies (cooling-off, proposal validity, chain length), and user roles |
| **Dean of Student Welfare** | `DEAN` | Read-only analytics on exchange volume, match rates, turnaround time, and approval patterns |

---

## Tech Stack

| Layer | Technologies |
| --- | --- |
| **Frontend** | React 19, TanStack Start, TanStack Router, TanStack Query, Zustand, React Hook Form, Zod, Axios, Tailwind CSS v4, Lucide Icons |
| **Backend** | Python 3.13, Django 6.1, Django REST Framework, SimpleJWT (`token_blacklist`), `django-cors-headers`, `python-dotenv` |
| **Database** | PostgreSQL (`psycopg` + `psycopg-binary`) |
| **Async / Testing** | Vitest, ESLint, Prettier (Frontend); Django `APITestCase` / `TransactionTestCase`, Celery Beat *(planned for expiry sweep)* |

---

## Repository Structure

```text
Project/
├── backend/
│   ├── Project/
│   │   ├── Project/          # Django settings, root URLs, ASGI/WSGI
│   │   ├── accounts/         # Custom User, JWT auth, OTP password reset, tests
│   │   ├── hostels/          # Hostel, Block, Room, RoomAllocation APIs, permissions, tests
│   │   ├── .env.example      # Environment variable template
│   │   └── manage.py
│   └── requirements.txt
├── frontend/
│   ├── src/
│   │   ├── assets/           # LPU logos, campus & hostel images
│   │   ├── components/       # Landing, auth, dashboard, and UI primitives
│   │   ├── config/           # Brand configuration
│   │   ├── lib/              # Utilities & AI recommendation server function
│   │   ├── mocks/            # Mock users and exchange listings
│   │   ├── routes/           # File-based TanStack routes
│   │   ├── services/         # API client & auth service (USE_MOCK switch)
│   │   ├── store/            # Persisted Zustand auth store
│   │   └── test/             # Vitest routing tests
│   ├── AGENTS.md
│   └── package.json
└── README.md
```

---

## Getting Started

### Prerequisites
- **Node.js** & **npm**
- **Python 3.13+**
- **PostgreSQL** (running locally)

### 1. Backend Setup (`backend/`)

```cmd
cd backend
python -m venv venv
venv\Scripts\activate
pip install -r requirements.txt
```

Create `backend/Project/.env` (use `backend/Project/.env.example` as a template) with your PostgreSQL credentials:

```env
DB_NAME=hostel_exchange
DB_USER=postgres
DB_PASSWORD=your_postgres_password
DB_HOST=localhost
DB_PORT=5432
```

Run migrations and start the Django server:

```cmd
cd Project
python manage.py migrate
python manage.py createsuperuser
python manage.py runserver
```

The backend API will run at `http://localhost:8000`.

### 2. Frontend Setup (`frontend/`)

```cmd
cd frontend
npm install
npm run dev
```

The frontend will run at `http://localhost:8080`.

- By default, the frontend runs with `USE_MOCK = true` (demo credentials shown on `/login`).
- To connect to the live Django API, create `frontend/.env`:

```env
VITE_USE_MOCK=false
VITE_API_BASE_URL=http://localhost:8000
```

### 3. Running Checks & Tests

```cmd
# Frontend (from frontend/)
npm run lint
npm test
npm run build

# Backend (from backend/Project/)
python manage.py check
python manage.py test accounts hostels
```

---

## Roadmap

### Phase 1 — Foundation, Branding & Authentication *(Completed)*
- [x] Landing page, LPU brand tokens (`styles.css`), and responsive navigation
- [x] `/login`, `/register` (3-image right-to-left carousel + motivational quotes), and 4-step `/forgot-password` OTP flow
- [x] Role-guarded dashboard shells (`/student`, `/warden`, `/chief-warden`, `/admin`, `/dean`) and AI Room Finder (`/recommendations`)
- [x] Django `accounts` app (`User`, JWT login/register/logout/profile, OTP password reset, CORS, PostgreSQL config)

### Phase 2 — Hostel Inventory & Occupancy Core *(Completed)*
- [x] `Hostel`, `Block`, `Room`, and `RoomAllocation` models with gender-policy and active-allocation constraints
- [x] Role-based CRUD permissions, query filters, capacity checks, and unit tests in `hostels`

### Phase 3 — Exchange Requests & Policy Validation *(Next)*
- [ ] Create `exchanges` app with `PolicyRule` and `ExchangeRequest` models (M1 & M2)
- [ ] Eligibility validation service: cooling-off period, fee clearance, disciplinary holds, and gender-block enforcement
- [ ] Request creation, editing, withdrawal, and filtering APIs (`/api/exchange-requests/`)

### Phase 4 — Cycle Matching Engine & Multi-Party Proposals *(Planned)*
- [ ] Directed request-graph cycle detection bounded to length 2–5 (`< 5s` over `2,000` open requests) (M3)
- [ ] `ExchangeProposal` & `ProposalParticipant` models with all-or-nothing acceptance (`/api/proposals/`, `/api/proposals/:id/respond/`) (M4)
- [ ] Celery Beat periodic task to auto-expire stale proposals using `expires_at`

### Phase 5 — Approval Workflow & Atomic Occupancy Swap *(Planned)*
- [ ] `Approval`, `TransferRecord`, and `AuditEntry` models (M5, M6, M7)
- [ ] Warden (intra-hostel) and Chief Warden (cross-hostel) approval workflow (`/api/proposals/:id/approve/`, `/api/transfers/`)
- [ ] Deadlock-free atomic swap using `transaction.atomic()` + `select_for_update()` sorted by primary key
- [ ] Multi-threaded `TransactionTestCase` concurrency tests proving zero occupancy corruption on overlapping approvals

### Phase 6 — Full Dashboard Integration & Analytics *(Planned)*
- [ ] Connect Student (`Create Request`, `My Requests`, `Matches`, `Proposals`, `Transfers`), Warden (`Approval Queue`, `Occupancy`), Admin (`Policies`, `Hostels/Rooms`), and Dean (`Analytics`, `Reports`) pages to live Django APIs (`VITE_USE_MOCK=false`)
- [ ] Notifications & email alerts for proposal matches, countdowns, approvals, and completed transfers
