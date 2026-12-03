# SVF Exports Management System

React + TypeScript + Vite management application using Supabase Auth and PostgreSQL.

## Modules in the current build

- Dashboard and master records: Contractors, Employees, Drivers, Suppliers, Vehicles
- Attendance and payroll: Shift Master, Shift Assignments, Attendance Register (manual/admin-approved entries), Employee Advances, Contractor Advances, Payroll Runs, Payroll Details, Contractor Settlements
- Materials and operations: Raw Material Measurements, Supplier Bills, Outgoing Loads, Incoming Loads, Coir Cake Weight Entry
- Vehicle Maintenance and Device Register

The application supports record creation/editing for the implemented screens, search, CSV export, calculated measurement/bill totals, payroll item calculations, contractor settlement balances and approval status updates.

## Local development

```bash
npm install
cp .env.example .env.local
npm run dev
```

Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` in `.env.local`.

## Build and deploy

```bash
npm run build
npm run deploy
```

`npm run deploy` builds the Vite app and publishes the static assets as a Cloudflare Worker using `wrangler.jsonc`.

## Cloudflare Workers Builds settings

Connect this GitHub repository to a new Cloudflare Worker:

- Repository: `007selva/CRM`
- Production branch: `main`
- Build command: `npm run build`
- Deploy command: `npx wrangler deploy`
- Build-time variables:
  - `VITE_SUPABASE_URL` = your Supabase project URL
  - `VITE_SUPABASE_PUBLISHABLE_KEY` = your Supabase publishable key

The Wrangler configuration uses `dist` as the asset directory and enables single-page application fallback for React routes.

## Security

Never put a Supabase service-role key in browser code or Workers Builds variables exposed to the client. Use only the publishable key in the frontend and keep Row Level Security enabled. Demo mode uses sample data and does not write to the live database. Real company records require an authenticated administrator session.

## Important implementation boundaries

Manual attendance entry is available; camera-based face verification, liveness/anti-spoofing, offline Android kiosk sync, automatic shift rotation and fully attendance-derived payroll calculation are not yet implemented. Payroll detail and settlement screens provide the current manual entry/calculation workflow; confirm statutory, attendance and incentive rules before operational payroll use.
