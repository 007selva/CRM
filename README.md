# SVF Exports Management System

React + TypeScript + Vite business management application connected to the SVF Exports Supabase project.

## Implemented web modules

- **Masters:** Contractors, Employees, Drivers, Suppliers, Vehicles
- **Attendance & payroll:** Shift Master, Shift Rotation Rules, Shift Assignments, Attendance Register (manual/admin-approved), Attendance Status & Leave, Employee Advances, Contractor Advances, Incentives & Allowances, Payroll & Attendance Settings, Payroll Runs, Payroll Details, Contractor Settlements, Contractor Payment Vouchers
- **Materials & billing:** Raw Material Measurements, Supplier Bills with print / Save as PDF
- **Load operations:** Outgoing Load Register, Incoming Load Register
- **Production:** Coir Cake Weight Entry
- **Vehicle maintenance:** Vehicle Maintenance, Vehicle Reminder Settings, dashboard due/overdue reminders
- **Administration:** Contractor Transfer History, Audit History, Reports & Statements with date/employee/contractor filters and CSV export

## Available web workflows

- Organisation-scoped Supabase reads and writes protected by Row Level Security.
- Master record create/edit/search and CSV export.
- Contractor transfer history with effective date and reason.
- Attendance IN/OUT manual entry, alternating punch validation, duplicate check, overnight pair handling, incomplete punch reporting, correction reason and audit entry.
- Fixed and rotational shift calculation for attendance reports.
- Payroll draft generation using approved punches, approved attendance-day overrides, configured divisor / standard hours / overtime multiplier / half-day threshold, approved incentives and employee advance balances. Payroll approval locks the run and its detail rows.
- Contractor settlement calculation using opening advance + advances since previous settlement - net employee payroll. Positive balances carry forward. Negative balances produce a voucher after settlement approval.
- Payment voucher approval and paid status, with print / Save as PDF.
- Raw material area calculation and supplier bill total calculation.
- Outgoing load number and supplier bill number generation when omitted.
- Coir cake expected/actual weight and variance.
- Vehicle service due-date / meter-based reminder panel.

## Local development

```bash
npm install
cp .env.example .env.local
npm run dev
```

Set:
- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_PUBLISHABLE_KEY`

## Build and deployment

```bash
npm run build
npm run deploy
```

Cloudflare Workers configuration is in `wrangler.jsonc`. The Vite build outputs to `dist`, with single-page application routing configured.

Render is the current live hosting platform. Render builds from the `main` branch.

## Security

- The browser application uses only the Supabase publishable key.
- Do not place a service-role key in client code or build variables.
- Row Level Security is enabled for organisation data.
- Audit trigger helper execution is revoked from anon/authenticated RPC roles; table triggers write the audit rows.
- Demo mode contains sample data only and is read-only. Use Admin Login for real company data.
- Face templates belong in the private schema. This web build does not capture/store biometric images.

## Important remaining work / client confirmations

The current web app does **not** yet provide the Android face-recognition kiosk. Camera face matching, liveness / anti-spoofing, offline Android punch queue and sync, device enrollment handshake and automatic face-based driver scans require the separate Android implementation and device testing.

Before operational payroll, the client must confirm and enter the monthly salary divisor / proration rule, paid vs unpaid leave treatment, weekly offs / holidays, overtime threshold and rate / approval, half-day threshold, incentive rules, and approvers. The system intentionally does not invent these policies. Vehicle reminder lead time and coir weight tolerance should also be confirmed and entered.
