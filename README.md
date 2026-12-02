<div align="center">

<img src="frontend/src/assets/logos/lpu-wordmark-white.png" alt="Lovely Professional University" width="300" />

# LPU Hostel Room Exchange & Multi-Party Swap Platform

**A simple, safe, and official web portal for Lovely Professional University (LPU) students and hostel staff to swap hostel rooms cleanly without confusion or manual paperwork.**

![Frontend](https://img.shields.io/badge/Frontend-React%2019%20%2B%20TanStack%20Start-61DAFB?logo=react&logoColor=white)
![Styling](https://img.shields.io/badge/Styling-Tailwind%20CSS%20v4-38B2AC?logo=tailwind-css&logoColor=white)
![Backend](https://img.shields.io/badge/Backend-Django%206.1%20%2B%20DRF-092E20?logo=django&logoColor=white)
![Database](https://img.shields.io/badge/Database-PostgreSQL-4169E1?logo=postgresql&logoColor=white)

</div>

---

## What This Project Does

Swapping hostel rooms through WhatsApp groups or paper forms often creates mistakes, broken occupancy records, and missing approvals.

This portal fixes that by handling the whole room swap in **one official place**:

1. **Checks Rules First:** Makes sure a student has cleared fees, has no disciplinary hold, waited the cooling-off days, and follows hostel gender rules.
2. **Finds Direct & Group Swaps:** Finds **2-student swaps** (A ↔ B) as well as **3, 4, or 5-student rotation rings** (A → B → C → A).
3. **Needs Everyone's "Yes":** Every student in the swap gets a proposal. If even one person declines or forgets before the deadline, the whole match cancels safely and no beds change.
4. **Staff Approval:** Same-hostel swaps go to that hostel's **Warden**. Cross-hostel or escalated swaps go to the **Chief Warden**.
5. **Updates Rooms Together:** PostgreSQL database locking updates all beds in one atomic step — either every bed moves together, or nothing changes. Every student gets a downloadable transfer receipt.

---

## How a Room Swap Works

```mermaid
flowchart LR
    S1["1. Student Creates Swap Request"] --> E["2. Eligibility & Match Engine"]
    E --> M["3. Graph Match Found (2 to 5 Students)"]
    M --> P["4. All Students Accept Proposal"]
    P -->|"Same Hostel"| W["5a. Hostel Warden Approves"]
    W --> CW["6. Chief Warden Final Approval"]
    P -->|"Cross-Hostel"| CW
    CW --> DB["7. Rooms Updated + Notifications + Receipt"]
```

---

## The 4 User Roles

| Role | What They Can Do |
| --- | --- |
| **Student** (`STUDENT`) | Check room & eligibility, create/edit/withdraw exchange requests, inspect matches, accept or decline proposals, receive Chief Warden approval alerts & automatic room updates, and download transfer receipts. |
| **Warden** (`WARDEN`) | View live occupancy, residents, and student exchange requests in **only their assigned hostel**, approve intra-hostel swaps to forward to Chief Warden (or reject/escalate with remarks), and inspect full approval history & notifications. |
| **Chief Warden** (`CHIEF_WARDEN`) | Monitor campus-wide occupancy, give final approval/rejection on Warden-approved and cross-hostel swaps, track warden decision activity, and inspect analytics. |
| **Hostel Admin** (`HOSTEL_ADMIN`) | Create/manage user accounts across all 4 roles, add hostels/blocks/rooms, assign or release beds, configure exchange rules (cooling-off days, max cycle 3–5, fee/disciplinary checks), trigger matching, and read audit logs. |

---

## Main Features Included

- **Security & Auth:** Email + registration-number login, JWT access/refresh tokens with server-side logout blacklisting, 6-digit email OTP verification on sign-up and password reset, OTP failed-attempt lockout, and login/OTP rate limiting.
- **Student Workflow:** Student dashboard, AI Room Finder (`/recommendations`), eligibility status checker, create/edit/withdraw requests, live match finder, multi-party proposal acceptance, notifications + email alerts, and transfer PDF/HTML/CSV receipts.
- **Staff & Admin Tools:** Role-scoped dashboards, occupancy ledger, approval queue + approval history, cross-hostel manager, warden decision monitor, live 7-day & cycle analytics charts, CSV exports, user/hostel/room CRUD, and immutable audit logs.
- **Contact & Account Settings:** Contact page (`/contact`) sending inquiries directly to Chief Warden and Hostel Admin dashboards + branded emails, plus full Account Settings (`/settings`) where users edit contact info, change passwords, and save email notification preferences in PostgreSQL.

---

## Tech Stack

| Part | Tools Used |
| --- | --- |
| **Frontend** | React 19, Vite 8, TanStack Start & Router, TanStack Query, Zustand, Tailwind CSS v4, Axios, Sonner |
| **Backend** | Python 3.13+, Django 6.1, Django REST Framework, SimpleJWT (`token_blacklist`) |
| **Database** | PostgreSQL (`psycopg` with row-level `select_for_update` locks) |
| **Testing** | Django `APITestCase` & `TransactionTestCase` (40 tests), Vitest (6 tests), ESLint, Prettier |

---

## Project Folders

```text
Project/
├── backend/
│   ├── Project/
│   │   ├── Project/          # Django settings, URLs, WSGI/ASGI
│   │   ├── accounts/         # Custom User, 4 roles, JWT auth, OTP reset, user settings
│   │   ├── hostels/          # Hostels, blocks, rooms, bed allocations & locking
│   │   ├── policies/         # Global rules (cycle length, cooling-off, holds)
│   │   ├── notifications/    # In-app inbox, contact inquiry emails & alerts
│   │   ├── exchanges/        # Eligibility, cycle matching engine, approvals, transfers, audit logs
│   │   ├── .env.example      # Sample environment file
│   │   └── manage.py
│   └── requirements.txt
├── frontend/
│   ├── src/
│   │   ├── components/       # Landing, auth, dashboards, exchange UI & shared components
│   │   ├── config/           # Brand logos and role routes
│   │   ├── lib/              # Helpers, CSV export, auth profile sync, AI finder
│   │   ├── routes/           # App pages (/student, /warden, /chief-warden, /admin, /settings, etc.)
│   │   ├── services/         # Axios REST API calls to Django
│   │   ├── store/            # Persisted auth store
│   │   └── test/             # Vitest route checks
│   └── package.json
└── README.md
```

---

## How to Run Locally

### 1. Start the Backend (Django + PostgreSQL)

Open a terminal inside `backend/`:

```powershell
python -m venv venv
.\venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

Copy `backend/Project/.env.example` to `backend/Project/.env` and fill in your PostgreSQL password and `SECRET_KEY` (leave `EMAIL_HOST_USER` empty if you just want OTP/alerts printed in the terminal):

```env
SECRET_KEY=change-this-to-a-long-random-secret
DEBUG=True
DB_NAME=hostel_exchange
DB_USER=postgres
DB_PASSWORD=your_postgres_password
DB_HOST=localhost
DB_PORT=5432
```

Run database setup and start Django (`http://localhost:8000`):

```powershell
cd Project
python manage.py migrate
python manage.py createsuperuser
python manage.py runserver
```

### 2. Start the Frontend (React + Vite)

Open a second terminal inside `frontend/`:

```powershell
npm install
npm run dev
```

Open `http://localhost:8080` in your browser.
*(If your backend runs on a different URL, set `VITE_API_BASE_URL` inside `frontend/.env`.)*

---

## Running Tests & Checks

### Backend Tests (from `backend/Project/`)

```powershell
..\venv\Scripts\python.exe manage.py check
..\venv\Scripts\python.exe manage.py test accounts hostels notifications policies exchanges --verbosity=2
```

Includes security/OTP tests, 4-role permission checks, 2–5 student cycle matching (`< 5s` benchmark over 2,000 requests), atomic rollback, and multi-threaded concurrent approval tests (`40` tests total).

### Frontend Checks (from `frontend/`)

```powershell
npm run build
npm run lint
npm test
```

---

## Cloud Deployment (Vercel + Render)

This repository is pre-configured for split production hosting:

- **Frontend → Vercel** (`frontend/vercel.json`, TanStack Start + Nitro Build Output API v3)
- **Backend + Database → Render** (`render.yaml`, `backend/build.sh`, Gunicorn, WhiteNoise, `dj-database-url`, `/api/health/`)

See **[DEPLOYMENT.md](DEPLOYMENT.md)** for the full step-by-step setup guide, environment variables, and post-deploy instructions.

---

## Quick Portal Pages Reference

- **Public:** `/` (Home), `/contact`, `/login`, `/register`, `/forgot-password`
- **Student:** `/student`, `/my-room`, `/create-request`, `/student-requests`, `/matches`, `/proposals`, `/exchange-history`, `/transfer-records`, `/recommendations`
- **Warden:** `/warden`, `/approvals`, `/occupancy`, `/approval-history`, `/transfer-records`
- **Chief Warden:** `/chief-warden`, `/cross-hostel`, `/approvals`, `/warden-activity`, `/analytics`
- **Hostel Admin:** `/admin`, `/policies`, `/admin-hostels`, `/admin-rooms`, `/admin-users`, `/admin-settings`
- **Shared Account Pages:** `/notifications`, `/profile`, `/settings`
