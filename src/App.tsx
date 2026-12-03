import { useEffect, useMemo, useState, type FormEvent } from 'react'
import {
  Activity, ArrowDownToLine, ArrowUpRight, Building2, CarFront, Check, ChevronDown,
  CircleHelp, Clock3, HardDrive, LayoutDashboard, LogOut, Menu, Package, Pencil,
  Plus, Search, Settings, ShieldCheck, Truck, UserRound, Users, X
} from 'lucide-react'
import { isSupabaseConfigured, supabase } from './lib/supabase'

type TableName = 'contractors' | 'employees' | 'drivers' | 'suppliers' | 'vehicles'
type Field = { name: string; label: string; type?: 'text'|'tel'|'number'|'date'|'select'; required?: boolean; options?: { value: string; label: string }[]; placeholder?: string }
type MasterConfig = { title: string; subtitle: string; singular: string; icon: any; columns: {key:string;label:string}[]; fields: Field[] }

const configs: Record<TableName, MasterConfig> = {
  contractors: {
    title:'Contractors', subtitle:'Manage contractor details and employee allocations.', singular:'Contractor', icon:Building2,
    columns:[{key:'contractor_code',label:'Code'},{key:'name',label:'Contractor Name'},{key:'phone',label:'Phone'},{key:'address',label:'Address'},{key:'is_active',label:'Status'}],
    fields:[
      {name:'contractor_code',label:'Contractor Code',placeholder:'e.g. CON-001'},
      {name:'name',label:'Contractor Name',required:true},
      {name:'phone',label:'Phone Number',type:'tel'},
      {name:'address',label:'Address'}
    ]
  },
  employees: {
    title:'Employees', subtitle:'Maintain employee records, contractor mapping and salary details.', singular:'Employee', icon:Users,
    columns:[{key:'employee_code',label:'Employee ID'},{key:'full_name',label:'Employee Name'},{key:'contractor_id',label:'Contractor'},{key:'phone',label:'Phone'},{key:'salary_basis',label:'Salary Basis'},{key:'basic_salary',label:'Basic Salary'},{key:'employment_status',label:'Status'}],
    fields:[
      {name:'employee_code',label:'Employee ID',required:true,placeholder:'e.g. EMP-001'},
      {name:'full_name',label:'Employee Name',required:true},
      {name:'contractor_id',label:'Contractor',type:'select',options:[]},
      {name:'phone',label:'Phone Number',type:'tel'},
      {name:'date_of_joining',label:'Date of Joining',type:'date'},
      {name:'salary_basis',label:'Salary Basis',type:'select',required:true,options:[{value:'monthly',label:'Monthly'},{value:'daily',label:'Daily'},{value:'hourly',label:'Hourly'}]},
      {name:'basic_salary',label:'Basic Salary (₹)',type:'number',required:true},
      {name:'employment_status',label:'Employment Status',type:'select',required:true,options:[{value:'active',label:'Active'},{value:'inactive',label:'Inactive'},{value:'exited',label:'Exited'}]}
    ]
  },
  drivers: {
    title:'Drivers', subtitle:'Register drivers for outgoing and incoming load operations.', singular:'Driver', icon:Truck,
    columns:[{key:'driver_code',label:'Driver ID'},{key:'full_name',label:'Driver Name'},{key:'phone',label:'Phone'},{key:'is_active',label:'Status'}],
    fields:[
      {name:'driver_code',label:'Driver ID',required:true,placeholder:'e.g. DRV-001'},
      {name:'full_name',label:'Driver Name',required:true},
      {name:'phone',label:'Phone Number',type:'tel'}
    ]
  },
  suppliers: {
    title:'Suppliers', subtitle:'Store supplier contact, address and GST information.', singular:'Supplier', icon:Package,
    columns:[{key:'supplier_code',label:'Supplier Code'},{key:'name',label:'Supplier Name'},{key:'phone',label:'Phone'},{key:'gstin',label:'GSTIN'},{key:'address',label:'Address'}],
    fields:[
      {name:'supplier_code',label:'Supplier Code',placeholder:'e.g. SUP-001'},
      {name:'name',label:'Supplier Name',required:true},
      {name:'phone',label:'Phone Number',type:'tel'},
      {name:'gstin',label:'GSTIN'},
      {name:'address',label:'Address'}
    ]
  },
  vehicles: {
    title:'Vehicles', subtitle:'Maintain vehicle details and current odometer or running-hour readings.', singular:'Vehicle', icon:CarFront,
    columns:[{key:'vehicle_code',label:'Vehicle ID'},{key:'name',label:'Vehicle Name'},{key:'registration_number',label:'Registration'},{key:'vehicle_type',label:'Type'},{key:'assigned_person',label:'Assigned To'},{key:'current_reading',label:'Current Reading'},{key:'is_active',label:'Status'}],
    fields:[
      {name:'vehicle_code',label:'Vehicle ID',required:true,placeholder:'e.g. VEH-001'},
      {name:'name',label:'Vehicle Name',required:true},
      {name:'registration_number',label:'Registration Number'},
      {name:'vehicle_type',label:'Vehicle Type',placeholder:'Tractor, Lorry, Van...'},
      {name:'assigned_person',label:'Assigned Person'},
      {name:'current_reading',label:'Current Reading',type:'number',required:true},
      {name:'reading_unit',label:'Reading Unit',type:'select',required:true,options:[{value:'km',label:'Kilometres (km)'},{value:'hours',label:'Running Hours'}]}
    ]
  }
}

const nav: {key:string;label:string;icon:any;table?:TableName}[] = [
  {key:'dashboard',label:'Dashboard',icon:LayoutDashboard},
  {key:'contractors',label:'Contractors',icon:Building2,table:'contractors'},
  {key:'employees',label:'Employees',icon:Users,table:'employees'},
  {key:'drivers',label:'Drivers',icon:Truck,table:'drivers'},
  {key:'suppliers',label:'Suppliers',icon:Package,table:'suppliers'},
  {key:'vehicles',label:'Vehicles',icon:CarFront,table:'vehicles'}
]

const blank = (table:TableName) => Object.fromEntries(configs[table].fields.map(f=>[f.name, f.name==='salary_basis'?'monthly':f.name==='employment_status'?'active':f.name==='reading_unit'?'km':f.name==='basic_salary'||f.name==='current_reading'?'0':'']))
const money = (value: unknown) => '₹' + Number(value || 0).toLocaleString('en-IN', {maximumFractionDigits:2})
const dateText = (value: unknown) => value ? new Date(String(value)+'T00:00:00').toLocaleDateString('en-IN') : '—'

export default function App() {
  const [sessionUser,setSessionUser] = useState<any>(null)
  const [checking,setChecking] = useState(true)
  const [demoMode,setDemoMode] = useState(true)
  const [workspace,setWorkspace] = useState<{id:string;name:string;role:string}|null>(null)
  const [workspaceError,setWorkspaceError] = useState('')
  const [active,setActive] = useState('dashboard')
  const [records,setRecords] = useState<Record<TableName,any[]>>({
    contractors:[
      {id:'demo-con-1',contractor_code:'CON-001',name:'Sample Contractor A',phone:'90000 00001',address:'Pollachi',is_active:true},
      {id:'demo-con-2',contractor_code:'CON-002',name:'Sample Contractor B',phone:'90000 00002',address:'Kinathukadavu',is_active:true}
    ],
    employees:[
      {id:'demo-emp-1',employee_code:'EMP-001',full_name:'Sample Employee One',contractor_id:'demo-con-1',phone:'90000 00101',date_of_joining:'2026-01-10',salary_basis:'monthly',basic_salary:18000,employment_status:'active'},
      {id:'demo-emp-2',employee_code:'EMP-002',full_name:'Sample Employee Two',contractor_id:'demo-con-1',phone:'90000 00102',date_of_joining:'2026-02-15',salary_basis:'monthly',basic_salary:16000,employment_status:'active'},
      {id:'demo-emp-3',employee_code:'EMP-003',full_name:'Sample Employee Three',contractor_id:'demo-con-2',phone:'90000 00103',date_of_joining:'2026-03-01',salary_basis:'daily',basic_salary:650,employment_status:'active'}
    ],
    drivers:[
      {id:'demo-drv-1',driver_code:'DRV-001',full_name:'Sample Driver One',phone:'90000 00201',is_active:true},
      {id:'demo-drv-2',driver_code:'DRV-002',full_name:'Sample Driver Two',phone:'90000 00202',is_active:true}
    ],
    suppliers:[
      {id:'demo-sup-1',supplier_code:'SUP-001',name:'Sample Coir Supplier',phone:'90000 00301',gstin:'',address:'Pollachi'},
      {id:'demo-sup-2',supplier_code:'SUP-002',name:'Sample Raw Material Supplier',phone:'90000 00302',gstin:'',address:'Coimbatore'}
    ],
    vehicles:[
      {id:'demo-veh-1',vehicle_code:'VEH-001',name:'Sample Tractor',registration_number:'TN 41 XX 0001',vehicle_type:'Tractor',assigned_person:'Sample Driver One',current_reading:1250,reading_unit:'hours',is_active:true},
      {id:'demo-veh-2',vehicle_code:'VEH-002',name:'Sample Lorry',registration_number:'TN 41 XX 0002',vehicle_type:'Lorry',assigned_person:'Sample Driver Two',current_reading:42800,reading_unit:'km',is_active:true}
    ]
  })
  const [loading,setLoading] = useState(false)
  const [search,setSearch] = useState('')
  const [modal,setModal] = useState(false)
  const [editing,setEditing] = useState<any>(null)
  const [form,setForm] = useState<Record<string,string>>({})
  const [saving,setSaving] = useState(false)
  const [error,setError] = useState('')
  const [notice,setNotice] = useState('')
  const [email,setEmail] = useState('')
  const [password,setPassword] = useState('')
  const [authBusy,setAuthBusy] = useState(false)
  const [mobileNav,setMobileNav] = useState(false)

  useEffect(()=>{
    if (!supabase) { setChecking(false); setDemoMode(true); return }
    supabase.auth.getSession().then(({data})=>{
      const user=data.session?.user ?? null
      setSessionUser(user)
      setDemoMode(!user)
    }).finally(()=>setChecking(false))
    const {data:{subscription}} = supabase.auth.onAuthStateChange((_event,s)=>{
      const user=s?.user ?? null
      setSessionUser(user)
      setDemoMode(!user)
    })
    return ()=>subscription.unsubscribe()
  },[])

  useEffect(()=>{
    if (!sessionUser || demoMode || !supabase) { setWorkspace(null); return }
    let cancelled=false
    const init=async()=>{
      setWorkspaceError('')
      const {data:membership,error:membershipError}=await supabase!.from('organisation_members').select('organisation_id,role').eq('user_id',sessionUser.id).maybeSingle()
      if (membershipError || !membership) { if(!cancelled)setWorkspaceError(membershipError?.message || 'No organisation access is assigned to this account.'); return }
      const {data:org,error:orgError}=await supabase!.from('organisations').select('id,name').eq('id',membership.organisation_id).single()
      if (cancelled) return
      if (orgError || !org) { setWorkspaceError(orgError?.message || 'Could not load organisation.'); return }
      setWorkspace({id:org.id,name:org.name,role:membership.role})
    }
    init()
    return ()=>{cancelled=true}
  },[sessionUser])

  const refresh = async (orgId:string) => {
    if (!supabase) return
    setLoading(true)
    const tables:TableName[]=['contractors','employees','drivers','suppliers','vehicles']
    const results=await Promise.all(tables.map(t=>supabase!.from(t).select('*').eq('organisation_id',orgId).order('created_at',{ascending:false})))
    const next={} as Record<TableName,any[]>
    let failure=''
    tables.forEach((t,i)=>{ next[t]=results[i].data ?? []; if(results[i].error && !failure)failure=results[i].error!.message })
    setRecords(next)
    setLoading(false)
    if(failure)setError(failure)
  }

  useEffect(()=>{ if(workspace) refresh(workspace.id) },[workspace?.id])

  const current = active as TableName
  const config = configs[current]
  const rows = config ? records[current] : []
  const filtered = useMemo(()=>{
    const q=search.trim().toLowerCase()
    if(!q)return rows
    return rows.filter(row=>Object.values(row).some(v=>String(v??'').toLowerCase().includes(q)))
  },[rows,search])

  const contractorName = (id:string) => records.contractors.find(c=>c.id===id)?.name || '—'
  const showModal = (row?:any) => {
    setEditing(row ?? null)
    const values=blank(current)
    if(row) Object.keys(values).forEach(k=>values[k]=row[k]===null||row[k]===undefined?'':String(row[k]))
    if(current==='contractors'||current==='drivers'||current==='vehicles') { /* status defaults in database */ }
    setForm(values); setError(''); setModal(true)
  }
  const signIn = async (e:FormEvent) => {
    e.preventDefault()
    if(!supabase)return
    setAuthBusy(true);setError('')
    const {error}=await supabase.auth.signInWithPassword({email:email.trim(),password})
    if(error)setError(error.message)
    setAuthBusy(false)
  }
  const signOut = async()=>{
    await supabase?.auth.signOut()
    setWorkspace(null)
    setDemoMode(true)
    setRecords({
      contractors:[
        {id:'demo-con-1',contractor_code:'CON-001',name:'Sample Contractor A',phone:'90000 00001',address:'Pollachi',is_active:true},
        {id:'demo-con-2',contractor_code:'CON-002',name:'Sample Contractor B',phone:'90000 00002',address:'Kinathukadavu',is_active:true}
      ],
      employees:[
        {id:'demo-emp-1',employee_code:'EMP-001',full_name:'Sample Employee One',contractor_id:'demo-con-1',phone:'90000 00101',date_of_joining:'2026-01-10',salary_basis:'monthly',basic_salary:18000,employment_status:'active'},
        {id:'demo-emp-2',employee_code:'EMP-002',full_name:'Sample Employee Two',contractor_id:'demo-con-1',phone:'90000 00102',date_of_joining:'2026-02-15',salary_basis:'monthly',basic_salary:16000,employment_status:'active'},
        {id:'demo-emp-3',employee_code:'EMP-003',full_name:'Sample Employee Three',contractor_id:'demo-con-2',phone:'90000 00103',date_of_joining:'2026-03-01',salary_basis:'daily',basic_salary:650,employment_status:'active'}
      ],
      drivers:[
        {id:'demo-drv-1',driver_code:'DRV-001',full_name:'Sample Driver One',phone:'90000 00201',is_active:true},
        {id:'demo-drv-2',driver_code:'DRV-002',full_name:'Sample Driver Two',phone:'90000 00202',is_active:true}
      ],
      suppliers:[
        {id:'demo-sup-1',supplier_code:'SUP-001',name:'Sample Coir Supplier',phone:'90000 00301',gstin:'',address:'Pollachi'},
        {id:'demo-sup-2',supplier_code:'SUP-002',name:'Sample Raw Material Supplier',phone:'90000 00302',gstin:'',address:'Coimbatore'}
      ],
      vehicles:[
        {id:'demo-veh-1',vehicle_code:'VEH-001',name:'Sample Tractor',registration_number:'TN 41 XX 0001',vehicle_type:'Tractor',assigned_person:'Sample Driver One',current_reading:1250,reading_unit:'hours',is_active:true},
        {id:'demo-veh-2',vehicle_code:'VEH-002',name:'Sample Lorry',registration_number:'TN 41 XX 0002',vehicle_type:'Lorry',assigned_person:'Sample Driver Two',current_reading:42800,reading_unit:'km',is_active:true}
      ]
    })
  }

  const save = async(e:FormEvent) => {
    e.preventDefault()
    if(!supabase||!workspace)return
    setSaving(true);setError('')
    const payload:Record<string,any>={organisation_id:workspace.id}
    configs[current].fields.forEach(f=>{
      const raw=form[f.name]??''
      payload[f.name]=f.type==='number' ? Number(raw||0) : (raw===''?null:raw)
    })
    if(current==='contractors'||current==='drivers'||current==='vehicles')payload.is_active=editing?.is_active ?? true
    if(current==='employees')payload.employment_status=form.employment_status||'active'
    const query=editing
      ? supabase.from(current).update(payload).eq('id',editing.id).eq('organisation_id',workspace.id)
      : supabase.from(current).insert(payload)
    const {error:saveError}=await query
    if(saveError){setError(saveError.message);setSaving(false);return}
    setModal(false);setSaving(false);setNotice(configs[current].singular+' saved successfully.');await refresh(workspace.id)
  }

  const toggleStatus=async(row:any)=>{
    if(!supabase||!workspace)return
    let update:any={}
    if(current==='employees')update={employment_status:row.employment_status==='active'?'inactive':'active'}
    else update={is_active:!row.is_active}
    const {error:e}=await supabase.from(current).update(update).eq('id',row.id).eq('organisation_id',workspace.id)
    if(e)setError(e.message);else{setNotice('Status updated.');await refresh(workspace.id)}
  }

  const cell=(row:any,key:string)=>{
    if(key==='contractor_id')return contractorName(row[key])
    if(key==='basic_salary')return money(row[key])
    if(key==='date_of_joining')return dateText(row[key])
    if(key==='is_active')return <span className={'status '+(row[key]?'on':'off')}>{row[key]?'Active':'Inactive'}</span>
    if(key==='employment_status')return <span className={'status '+(row[key]==='active'?'on':'off')}>{row[key]}</span>
    if(key==='current_reading')return Number(row[key]||0).toLocaleString('en-IN')+' '+(row.reading_unit==='hours'?'hrs':'km')
    return row[key] || '—'
  }

  if(checking) return <div className="loading-screen"><div className="loader"/><p>Opening SVF Exports...</p></div>
  if(!isSupabaseConfigured) return <div className="loading-screen"><div className="login-card"><ShieldCheck size={34}/><h2>Supabase configuration missing</h2><p>Add the project URL and publishable key as VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY environment variables.</p></div></div>
  if(!sessionUser && !demoMode) return <div className="auth-page"><div className="auth-art"><div className="brand-mark"><HardDrive size={24}/></div><div><span className="eyebrow">BUSINESS MANAGEMENT SYSTEM</span><h1>Run your operations<br/>with clarity.</h1><p>One workspace for workforce, loads, materials and vehicle operations.</p></div><div className="auth-bottom">SVF EXPORTS <span>•</span> POLLACHI</div></div><form className="login-card" onSubmit={signIn}><div className="brand-small"><span className="brand-mark"><HardDrive size={20}/></span><span>SVF Exports</span></div><h2>Welcome back</h2><p className="muted">Sign in to access your management workspace.</p><label>Email address<input type="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="name@company.com" required autoComplete="username"/></label><label>Password<input type="password" value={password} onChange={e=>setPassword(e.target.value)} placeholder="Enter your password" required autoComplete="current-password"/></label>{error&&<div className="alert">{error}</div>}<button className="primary full" disabled={authBusy}>{authBusy?'Signing in...':'Sign in'} <ArrowUpRight size={17}/></button><p className="login-foot"><ShieldCheck size={14}/> Secure access to SVF Exports</p><button type="button" className="secondary full" onClick={()=>{setDemoMode(true);setError('')}}>Continue without login · Demo mode</button></form></div>

  return <div className="app-shell">
    <aside className={'sidebar '+(mobileNav?'show':'')}>
      <div className="side-brand"><span className="brand-mark"><HardDrive size={21}/></span><div><strong>SVF EXPORTS</strong><small>MANAGEMENT SYSTEM</small></div><button className="icon-btn mobile-close" onClick={()=>setMobileNav(false)}><X size={18}/></button></div>
      <div className="workspace-label">WORKSPACE</div>
      <div className="org-switch"><span className="org-avatar">S</span><span><b>{workspace?.name||'SVF Exports'}</b><small>{workspace?.role||(demoMode?'Demo preview':'User')}</small></span><ChevronDown size={15}/></div>
      <div className="menu-label">MAIN MENU</div>
      <nav>{nav.map(item=>{const Icon=item.icon;return <button key={item.key} className={'nav-item '+(active===item.key?'selected':'')} onClick={()=>{setActive(item.key);setSearch('');setMobileNav(false);setError('')}}><Icon size={18}/><span>{item.label}</span>{item.key==='dashboard'&&<span className="nav-dot"/>}</button>})}</nav>
      <div className="sidebar-bottom"><div className="help-card"><CircleHelp size={17}/><div><b>Need assistance?</b><small>Contact your system administrator.</small></div></div><div className="profile"><span className="profile-avatar">{(sessionUser?.email||'D').slice(0,1).toUpperCase()}</span><div><b>{sessionUser?.email||'Demo Preview'}</b><small>{workspace?.role||(demoMode?'Sample data':'Account')}</small></div>{sessionUser&&<button className="icon-btn" title="Sign out" onClick={signOut}><LogOut size={17}/></button>}</div></div>
    </aside>
    {mobileNav&&<button className="scrim" onClick={()=>setMobileNav(false)} aria-label="Close navigation"/>}
    <main className="main-area">
      <header className="topbar"><button className="icon-btn mobile-menu" onClick={()=>setMobileNav(true)}><Menu size={20}/></button><div className="crumb">SVF Exports <span>/</span> {config?.title||'Overview'}</div><div className="top-right"><span className="live-indicator"><i/> {demoMode?'Demo preview':'System connected'}</span>{!sessionUser&&<button className="secondary admin-login" onClick={()=>{setDemoMode(false);setError('')}}>Admin login</button>}<div className="top-avatar">{(sessionUser?.email||'D').slice(0,1).toUpperCase()}</div></div></header>
      <div className="page-content">
        {demoMode&&<div className="demo-banner"><ShieldCheck size={16}/><span><b>DEMO MODE</b> Sample data only. Changes are disabled and no live company records are shown.</span></div>}
        {workspaceError&&<div className="alert">{workspaceError}</div>}
        {error&&<div className="alert dismiss"><span>{error}</span><button onClick={()=>setError('')}><X size={15}/></button></div>}
        {notice&&<div className="notice dismiss"><Check size={16}/>{notice}<button onClick={()=>setNotice('')}><X size={15}/></button></div>}
        {active==='dashboard'?<Dashboard records={records} setActive={setActive}/>:config?<>
          <div className="page-heading"><div><span className="eyebrow">MASTER DATA</span><h1>{config.title}</h1><p>{config.subtitle}</p></div>{!demoMode&&<button className="primary" onClick={()=>showModal()}><Plus size={17}/> Add {config.singular}</button>}</div>
          <div className="toolbar"><div className="search-box"><Search size={17}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder={'Search '+config.title.toLowerCase()+'...'}/>{search&&<button onClick={()=>setSearch('')}><X size={14}/></button>}</div><div className="toolbar-meta"><span>{demoMode?'Sample records · View only':filtered.length+' records'}</span>{!demoMode&&<button className="secondary" onClick={()=>workspace&&refresh(workspace.id)}><Activity size={15}/> Refresh</button>}</div></div>
          <div className="table-card"><div className="table-wrap"><table><thead><tr>{config.columns.map(c=><th key={c.key}>{c.label}</th>)}{!demoMode&&<th className="action-col">Actions</th>}</tr></thead><tbody>{loading?<tr><td colSpan={config.columns.length+(demoMode?0:1)} className="empty">Loading records...</td></tr>:filtered.length===0?<tr><td colSpan={config.columns.length+(demoMode?0:1)} className="empty"><span className="empty-icon"><Search size={21}/></span><b>No {config.title.toLowerCase()} found</b><small>{demoMode?'No sample records are available.':'Start by adding your first '+config.singular.toLowerCase()+' record.'}</small>{!demoMode&&<button className="primary small" onClick={()=>showModal()}><Plus size={15}/> Add {config.singular}</button>}</td></tr>:filtered.map(row=><tr key={row.id}>{config.columns.map(c=><td key={c.key}>{cell(row,c.key)}</td>)}{!demoMode&&<td><div className="row-actions"><button className="icon-btn edit-btn" title="Edit" onClick={()=>showModal(row)}><Pencil size={15}/></button>{(current!=='suppliers')&&<button className={'text-action '+((row.is_active===false||row.employment_status==='inactive')?'activate':'deactivate')} onClick={()=>toggleStatus(row)}>{(row.is_active===false||row.employment_status==='inactive')?'Activate':'Deactivate'}</button>}</div></td>}</tr>)}</tbody></table></div><div className="table-footer"><span>Showing {filtered.length} of {rows.length} records</span><span>SVF Exports • Live data</span></div></div>
        </>:<div className="coming-card"><Settings size={28}/><h2>Module in development</h2><p>This module will be enabled in the next development milestone.</p></div>}
      </div>
      <footer className="footer"><span>© {new Date().getFullYear()} SVF Exports</span><span>Management System <i>•</i> Version 0.2</span></footer>
    </main>
    {modal&&config&&<div className="modal-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)setModal(false)}}><form className="modal" onSubmit={save}><div className="modal-head"><div><span className="eyebrow">{editing?'UPDATE RECORD':'NEW MASTER RECORD'}</span><h2>{editing?'Edit':'Add'} {config.singular}</h2></div><button type="button" className="icon-btn" onClick={()=>setModal(false)}><X size={19}/></button></div><div className="form-grid">{config.fields.map(field=>{const options=field.name==='contractor_id'?records.contractors.map(c=>({value:c.id,label:c.name})):field.options;return <label key={field.name} className={field.name==='address'?'span-2':''}>{field.label}{field.type==='select'?<select required={field.required} value={form[field.name]??''} onChange={e=>setForm({...form,[field.name]:e.target.value})}><option value="">Select {field.label.toLowerCase()}</option>{options?.map(o=><option key={o.value} value={o.value}>{o.label}</option>)}</select>:<input type={field.type||'text'} required={field.required} min={field.type==='number'?0:undefined} step={field.type==='number'?'0.01':undefined} placeholder={field.placeholder||''} value={form[field.name]??''} onChange={e=>setForm({...form,[field.name]:e.target.value})}/>}</label>})}</div>{error&&<div className="alert">{error}</div>}<div className="modal-actions"><button type="button" className="secondary" onClick={()=>setModal(false)}>Cancel</button><button className="primary" disabled={saving}>{saving?'Saving...':<><Check size={16}/> Save {config.singular}</>}</button></div></form></div>}
  </div>
}

function Dashboard({records,setActive}:{records:Record<TableName,any[]>;setActive:(s:string)=>void}) {
  const cards=[
    {label:'Total Employees',value:records.employees.length,icon:Users,sub:'Registered workforce',go:'employees'},
    {label:'Contractors',value:records.contractors.length,icon:Building2,sub:'Contractor accounts',go:'contractors'},
    {label:'Drivers',value:records.drivers.length,icon:Truck,sub:'Registered drivers',go:'drivers'},
    {label:'Vehicles',value:records.vehicles.length,icon:CarFront,sub:'Fleet records',go:'vehicles'}
  ]
  return <><div className="page-heading"><div><span className="eyebrow">OVERVIEW</span><h1>Good to see you.</h1><p>Here is the current snapshot of your SVF Exports workspace.</p></div><span className="date-pill"><Clock3 size={15}/>{new Date().toLocaleDateString('en-IN',{day:'2-digit',month:'short',year:'numeric'})}</span></div><div className="stat-grid">{cards.map(c=>{const Icon=c.icon;return <button className="stat-card" key={c.label} onClick={()=>setActive(c.go)}><div className="stat-top"><span>{c.label}</span><i><Icon size={19}/></i></div><strong>{c.value.toLocaleString('en-IN')}</strong><small>{c.sub}</small><span className="stat-link">View records <ArrowUpRight size={14}/></span></button>})}</div><div className="dashboard-grid"><div className="panel"><div className="panel-head"><div><h3>Master data</h3><p>Quick access to your business records.</p></div><span className="panel-tag">LIVE</span></div><div className="quick-list">{nav.filter(n=>n.table).map(n=>{const Icon=n.icon;return <button key={n.key} onClick={()=>setActive(n.key)}><span className="quick-icon"><Icon size={17}/></span><span><b>{n.label}</b><small>{records[n.table!].length} records</small></span><ArrowUpRight size={16}/></button>})}</div></div><div className="panel operation-panel"><div className="panel-head"><div><h3>Operations workspace</h3><p>Additional modules planned for rollout.</p></div></div><div className="upcoming-list"><div><span className="upcoming-icon"><Clock3 size={17}/></span><span><b>Attendance & Shifts</b><small>Face verification and shift management</small></span><em>Next phase</em></div><div><span className="upcoming-icon"><Activity size={17}/></span><span><b>Payroll & Settlements</b><small>Employee payroll and contractor balances</small></span><em>Planned</em></div><div><span className="upcoming-icon"><ArrowUpRight size={17}/></span><span><b>Load & Production</b><small>Incoming, outgoing and coir cake entries</small></span><em>Planned</em></div></div></div></div></>
}
