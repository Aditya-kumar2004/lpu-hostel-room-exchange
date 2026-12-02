# Deployment Guide (Render + Vercel)

This repository is structured for **two-service deployment**:

- **`backend/`** → **Render Web Service** (Django 6.1 + Gunicorn + WhiteNoise) + **Render PostgreSQL**
- **`frontend/`** → **Vercel** (TanStack Start + Nitro + React 19 + Vite 8)

---

## Project Deployment Structure

```text
Project/
├── render.yaml                  # Render Blueprint (Web Service + PostgreSQL)
├── backend/
│   ├── build.sh                 # Render build script (pip + collectstatic + migrate)
│   ├── requirements.txt         # Includes gunicorn, whitenoise, dj-database-url, psycopg
│   └── Project/
│       ├── manage.py
│       ├── .env.example
│       └── Project/
│           ├── settings.py      # Reads DATABASE_URL, CORS_ALLOWED_ORIGINS, CSRF_TRUSTED_ORIGINS
│           └── urls.py          # Includes /api/health/ health check endpoint
└── frontend/
    ├── vercel.json              # Sets {"framework": "tanstack-start"} for Nitro Build Output v3
    ├── .env.example
    └── src/services/api.js      # Reads VITE_API_BASE_URL (trailing-slash safe)
```

---

## Step 1: Deploy Backend & PostgreSQL on Render

### Option A: One-Click Blueprint (`render.yaml`)

1. Push this repository to GitHub.
2. In Render Dashboard, click **New +** → **Blueprint** and connect your GitHub repository.
3. Render reads [`render.yaml`](render.yaml) and creates both:
   - **`lpu-hostel-db`** (PostgreSQL database)
   - **`lpu-hostel-api`** (Python Web Service, automatically linked via `DATABASE_URL`)
4. Wait for deployment to succeed and verify `https://<your-render-service>.onrender.com/api/health/` returns:
   ```json
   {"service": "LPU Hostel Room Exchange API", "status": "ok", "database": "connected"}
   ```

### Option B: Manual Setup on Render

1. Create a **Render PostgreSQL** database and copy its **Internal Database URL** (or External Database URL).
2. Create a **Render Web Service** connected to the GitHub repo with:
   - **Root Directory:** `backend`
   - **Runtime:** `Python 3`
   - **Build Command:** `bash build.sh`
   - **Start Command:** `cd Project && gunicorn Project.wsgi:application --bind 0.0.0.0:$PORT --workers 2 --threads 4 --timeout 120`
   - **Health Check Path:** `/api/health/`
3. Add these **Environment Variables** on Render Web Service:
   - `PYTHON_VERSION`: `3.13.3`
   - `DEBUG`: `False`
   - `SECRET_KEY`: *(long random secret string)*
   - `DATABASE_URL`: *(paste PostgreSQL connection string)*
   - `CORS_ALLOWED_ORIGINS`: *(set after Step 2 to your Vercel URL, e.g. `https://lpu-hostel.vercel.app`)*
   - *(Optional email)* `EMAIL_HOST_USER`, `EMAIL_HOST_PASSWORD`, `DEFAULT_FROM_EMAIL`

---

## Step 2: Deploy Frontend on Vercel

1. In Vercel Dashboard, click **Add New… → Project** and import the same GitHub repository.
2. Under **Configure Project**:
   - **Root Directory:** `frontend`
   - Framework is automatically handled by [`frontend/vercel.json`](frontend/vercel.json) (`"framework": "tanstack-start"`).
   - Keep **Output Directory** empty / default so Nitro's `.vercel/output` Build Output API works automatically.
3. Add **Environment Variables** in Vercel:
   - `VITE_API_BASE_URL` = `https://<your-render-service>.onrender.com` *(no trailing slash)*
   - *(Optional for AI Room Finder SSR)* `OPENAI_API_KEY` = `sk-...`
4. Click **Deploy** and copy your live Vercel URL (e.g. `https://lpu-hostel.vercel.app`).

---

## Step 3: Connect CORS & Create Your First Admin Account

1. Go back to **Render → `lpu-hostel-api` → Environment** and set:
   - `CORS_ALLOWED_ORIGINS` = `https://your-app.vercel.app` *(exact Vercel domain, comma-separated if multiple, no trailing slash)*
   - *(Optional for preview deployments)* `CORS_ALLOWED_ORIGIN_REGEXES` = `^https://your-project-.*\.vercel\.app$`
   - Save changes so Render redeploys cleanly.
2. Open **Render → `lpu-hostel-api` → Shell** and create your Hostel Admin superuser:
   ```bash
   cd Project
   python manage.py createsuperuser
   ```
3. *(Optional)* Create hostels, blocks, rooms, wardens, and students directly from `/admin-hostels`, `/admin-rooms`, and `/admin-users` in your Vercel portal or Django Admin (`https://<your-render-service>.onrender.com/admin/`).

---

## Important Production Notes

- **Render Free Tier Sleep:** Free Render web services spin down after ~15 minutes of inactivity, so the first API request after idle time may take ~30–50 seconds to wake up.
- **No Trailing Slash in `VITE_API_BASE_URL` or `CORS_ALLOWED_ORIGINS`:** `api.js` and `settings.py` automatically strip trailing slashes to prevent double-slash URL or `django-cors-headers` errors.
- **HTTPS Cookies & Django Admin:** `settings.py` automatically trusts `RENDER_EXTERNAL_HOSTNAME` in `ALLOWED_HOSTS` / `CSRF_TRUSTED_ORIGINS` and sets `SECURE_PROXY_SSL_HEADER = ('HTTP_X_FORWARDED_PROTO', 'https')` when `DEBUG=False`.
