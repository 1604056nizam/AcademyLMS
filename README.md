# GEQ Academy

A full-stack academy management and real-time communication platform built with **Next.js (App Router, TypeScript, Tailwind CSS)**, **Node.js 24 LTS (Express + Socket.IO)**, **MongoDB**, and **Docker**—designed to run on **100% free hosting** ($0/month).

---

## Core Features

- **4 Account Roles**:
  - **Master Admin (1 singleton account)**: Full power over the platform, creates/manages Admins, and dynamically toggles each Admin's granular permissions.
  - **Admins**: Powers individually controlled by Master Admin (`canApproveUsers`, `canManageTeachers`, `canManageStudents`, `canAssignTeacherStudent`, `canCreateMeetLinks`, `canAuditChats`, `canResetPasswords`).
  - **Teachers**: View assigned students, chat 1-on-1 with assigned students & admins, and create/share Google Meet links.
  - **Students**: View assigned teachers, chat 1-on-1 **only** with assigned teachers & admins (student-to-student chat is strictly blocked server-side), and join shared Google Meet links (cannot create Meet links).
- **100% Free WhatsApp-Number Signup & Approval**:
  - Users sign up with their **WhatsApp number (E.164 format, e.g., `+8801712345678`) + password**.
  - Accounts start as `pending` until approved by Master Admin or an authorized Admin (no paid WhatsApp OTP APIs needed).
  - Free password recovery via Admin-issued one-time temporary passwords (`mustChangePassword`).
- **Many-to-Many Teacher–Student Assignments**:
  - Assign multiple teachers to one student and multiple students to one teacher.
- **Real-Time 1-on-1 Chat, Strict Number Masking & Read-Only Chat Audit**:
  - Powered by Socket.IO + REST fallback with live online presence, typing indicators, unread badges, and embedded Google Meet invitation cards.
  - **Strict Phone-Number Masking**: Teachers never see students' WhatsApp numbers and students never see teachers' WhatsApp numbers anywhere in the API or UI (only Master Admin and authorized Admins view full numbers).
  - **100% Free Web Push Alerts (No App Install)**: Standard VAPID Web Push notifications (auto-generated and stored in MongoDB) deliver instant browser & Android lock-screen alerts for new messages and Google Meet class links, plus in-app sound & unread tab counters.
  - Master Admin and Admins with `canAuditChats` can inspect teacher–student threads in read-only mode (every audit view is logged).
- **Free Google Meet Auto-Creation (OAuth Only)**:
  - Master Admin, permitted Admins, and Teachers connect their free Google account once via Google OAuth 2.0 + Calendar API and auto-generate real `meet.google.com/xxx-xxxx-xxx` links in one click to share directly into permitted chats.
  - Manual Meet link paste is disabled; students cannot connect Google or create meetings (they only click Join Meet).

---

## Quick Start with Docker (Recommended)

Make sure **Docker Desktop** is running, then from the project root:

```bash
docker compose up --build
```

Services started:
- **Frontend (Next.js)**: http://localhost:3000
- **Backend API + Socket.IO (Node.js 24)**: http://localhost:5001/api/health
- **MongoDB 7**: `mongodb://localhost:27017/geq_academy`

### Default Local Master Admin Credentials
(Configured via `docker-compose.yml` or `backend/.env` — **change immediately in production!**)
- **WhatsApp Number**: `+8801700000000`
- **Password**: `MasterAdmin@123`

---

## Local Development (Without Docker)

1. Copy environment templates:
   ```bash
   cp backend/.env.example backend/.env
   cp frontend/.env.example frontend/.env.local
   ```
2. Start MongoDB locally (or point `MONGODB_URI` in `backend/.env` to a free MongoDB Atlas M0 cluster).
3. Run Backend (Node.js 24+):
   ```bash
   cd backend
   npm install
   npm run dev
   ```
4. Run Frontend:
   ```bash
   cd frontend
   npm install
   npm run dev
   ```
5. Run Automated Backend Tests:
   ```bash
   cd backend
   npm test
   ```

---

## Pushing to GitHub (with CI Enabled)

This repository includes `.github/workflows/ci.yml`, which automatically runs backend typechecks, automated tests, Next.js production builds, and Docker image build verification on every push and pull request.

```bash
git add .
git commit -m "Initial GEQ Academy full-stack implementation"
git branch -M main
git remote add origin https://github.com/<your-username>/geq-academy.git
git push -u origin main
```

---

## 100% Free Production Hosting Guide ($0/month)

Because Socket.IO requires persistent WebSockets, the best 100% free architecture splits the database, Docker backend, and Next.js frontend across three forever-free tiers:

### Step 1: Free Database — MongoDB Atlas (M0 Free Tier)
1. Go to [mongodb.com/cloud/atlas](https://www.mongodb.com/cloud/atlas) and sign up (no credit card required).
2. Create a new **M0 Free** cluster in the region closest to your users (e.g., Mumbai `ap-south-1` or Singapore `ap-southeast-1`).
3. Under **Database Access**, create a database user with username & password.
4. Under **Network Access**, add `0.0.0.0/0` (Allow Access from Anywhere) so Render/Koyeb can connect.
5. Click **Connect → Drivers** and copy your connection string:
   ```text
   mongodb+srv://<user>:<password>@<cluster>.mongodb.net/geq_academy?retryWrites=true&w=majority
   ```

### Step 2: (Optional) Free Google Meet Auto-Generation — Google Cloud Console
*(Skip if you only want to use Manual Paste mode; you can add these keys anytime later.)*
1. Go to [console.cloud.google.com](https://console.cloud.google.com/) (free, no billing account required).
2. Create a project named **GEQ Academy**.
3. Go to **APIs & Services → Library**, search **Google Calendar API**, and click **Enable**.
4. Go to **APIs & Services → OAuth consent screen**:
   - Choose **External**, fill in App Name (`GEQ Academy`) and your email.
   - Add scopes: `https://www.googleapis.com/auth/calendar.events` and `https://www.googleapis.com/auth/userinfo.email`.
   - Under **Test users**, add the Gmail addresses of your Admins and Teachers (free up to 100 accounts with zero Google review wait!).
5. Go to **APIs & Services → Credentials → Create Credentials → OAuth client ID → Web application**:
   - Authorized redirect URI: `https://<your-backend-domain>/api/meetings/google/callback`
   - Copy your **Client ID** and **Client Secret**.

### Step 3: Free Docker Backend — Render (or Koyeb)
1. Sign in to [render.com](https://render.com/) with your GitHub account.
2. Click **New + → Web Service** and select your `geq-academy` GitHub repository.
3. Configure:
   - **Root Directory**: `backend`
   - **Runtime**: `Docker` (Render automatically uses `backend/Dockerfile`)
   - **Instance Type**: **Free**
4. Add Environment Variables:
   - `NODE_ENV` = `production`
   - `PORT` = `5001`
   - `MONGODB_URI` = *(your MongoDB Atlas URI from Step 1)*
   - `FRONTEND_URL` = `https://<your-app>.vercel.app` *(update after Step 4)*
   - `JWT_ACCESS_SECRET` = *(generate a 64-character random string)*
   - `JWT_REFRESH_SECRET` = *(generate a different 64-character random string)*
   - `TOKEN_ENCRYPTION_KEY` = *(generate a 64-character random string)*
   - `MASTER_ADMIN_NAME` = `GEQ Master Admin`
   - `MASTER_ADMIN_WHATSAPP` = *(your real WhatsApp number with country code)*
   - `MASTER_ADMIN_PASSWORD` = *(a strong password)*
   - `COOKIE_SECURE` = `true`
   - `COOKIE_SAMESITE` = `none`
   - *(Optional Google OAuth)* `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI` = `https://<your-render-service>.onrender.com/api/meetings/google/callback`
5. Click **Create Web Service**. Verify `https://<your-render-service>.onrender.com/api/health` returns `{"status":"ok","db":"connected"}`.

> **Tip about Render Free Tier:** Free services spin down after 15 minutes of inactivity and wake up in ~30–50 seconds on the next request. Alternatively, [Koyeb](https://www.koyeb.com/) offers a free Docker web service tier as well.

### Step 4: Free Frontend — Vercel (Hobby Free Tier)
1. Sign in to [vercel.com](https://vercel.com/) with GitHub.
2. Click **Add New → Project** and import your `geq-academy` repository.
3. Set **Root Directory** to `frontend`.
4. Add Environment Variables:
   - `NEXT_PUBLIC_API_URL` = `https://<your-render-service>.onrender.com/api`
   - `NEXT_PUBLIC_SOCKET_URL` = `https://<your-render-service>.onrender.com`
5. Click **Deploy**.
6. Copy your live Vercel URL (e.g. `https://geq-academy.vercel.app`) and paste it into `FRONTEND_URL` on Render (Step 3), then let Render redeploy once so CORS allows your live frontend!
