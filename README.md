# SVF Exports Management System

React + TypeScript + Vite web application connected to Supabase.

## Local development

```bash
npm install
cp .env.example .env.local
npm run dev
```

Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` in `.env.local`.

## Build

```bash
npm run build
```

The first online version includes authentication, dashboard, and CRUD screens for Contractors, Employees, Drivers, Suppliers, and Vehicles. Additional workflows such as face attendance, payroll, production loads, supplier measurement billing, coir cake weights, and vehicle maintenance are planned modules and are not yet implemented.

Never place a Supabase service-role key in browser code. Use only the publishable key with Row Level Security enabled.
