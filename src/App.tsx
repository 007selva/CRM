import { useEffect, useMemo, useState, type FormEvent } from 'react'
import {
  Activity, ArrowUpRight, Building2, CalendarDays, CarFront, Check, ChevronDown,
  CircleHelp, Clock3, HardDrive, LayoutDashboard, LogOut, Menu, Package, Pencil,
  Plus, Search, Settings, ShieldCheck, Truck, Users, Weight, Wrench, X, ClipboardList,
  UserRound, Wallet, Receipt, ScanFace, Calculator, RefreshCw, FileDown
} from 'lucide-react'
import { isSupabaseConfigured, supabase } from './lib/supabase'

type TableName =
  | 'contractors'|'employees'|'drivers'|'suppliers'|'vehicles'
  | 'shifts'|'shift_assignments'|'attendance_punches'|'employee_advances'|'contractor_advances'
  | 'payroll_runs'|'payroll_items'|'contractor_settlements'
  | 'material_measurements'|'supplier_bills'|'outgoing_loads'|'incoming_loads'
  | 'coir_cakes'|'vehicle_services'|'devices'|'shift_rotation_rules'|'attendance_day_overrides'
  | 'incentive_entries'|'payment_vouchers'|'org_payroll_settings'|'vehicle_maintenance_settings'|'employee_contractor_transfers'|'audit_logs'
type Field = {
  name:string; label:string; type?:'text'|'tel'|'number'|'date'|'datetime-local'|'time'|'select'
  required?:boolean; options?:{value:string;label:string}[]; ref?:TableName; refLabel?:string
  placeholder?:string; defaultValue?:string
}
type Column = {key:string;label:string}
type Config = {title:string;subtitle:string;singular:string;icon:any;group:string;columns:Column[];fields:Field[]}

const today = () => {
  const d=new Date(), offset=d.getTimezoneOffset()*60000
  return new Date(d.getTime()-offset).toISOString().slice(0,10)
}
const localDateTime = () => {
  const d=new Date(), offset=d.getTimezoneOffset()*60000
  return new Date(d.getTime()-offset).toISOString().slice(0,16)
}
const money = (v:unknown) => '₹'+Number(v||0).toLocaleString('en-IN',{maximumFractionDigits:2})
const fmtDate = (v:unknown) => v ? new Date(String(v).slice(0,10)+'T00:00:00').toLocaleDateString('en-IN') : '—'
const fmtDateTime = (v:unknown) => v ? new Date(String(v)).toLocaleString('en-GB',{dateStyle:'medium',timeStyle:'short',hourCycle:'h23'}) : '—'
const escapeHtml=(v:unknown)=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;')
const opts = (values:string[]) => values.map(v=>({value:v,label:v.replaceAll('_',' ').replace(/\b\w/g,m=>m.toUpperCase())}))
const field = (name:string,label:string,type:Field['type']='text',required=false,extra:Partial<Field>={}):Field => ({name,label,type,required,...extra})
const firstOfMonth=(v:string)=>v.slice(0,7)+'-01'
const lastOfMonth=(v:string)=>{const d=new Date(v.slice(0,7)+'-01T00:00:00');d.setMonth(d.getMonth()+1);d.setDate(0);return d.toISOString().slice(0,10)}
const dateList=(from:string,to:string)=>{const out:string[]=[];const d=new Date(from+'T00:00:00'),end=new Date(to+'T00:00:00');while(d<=end){out.push(d.toISOString().slice(0,10));d.setDate(d.getDate()+1)}return out}
function resolveShiftForDate(records:any,employeeId:string,day:string){
  const assignment=records.shift_assignments
    .filter((a:any)=>a.employee_id===employeeId&&String(a.effective_from)<=day&&(!a.effective_to||String(a.effective_to)>=day))
    .sort((a:any,b:any)=>String(b.effective_from).localeCompare(String(a.effective_from)))[0]
  if(!assignment)return null
  if(!assignment.rotation_rule_id)return records.shifts.find((s:any)=>s.id===assignment.shift_id)||null
  const rule=records.shift_rotation_rules.find((r:any)=>r.id===assignment.rotation_rule_id&&r.is_active)
  if(!rule||!Array.isArray(rule.shift_sequence)||!rule.shift_sequence.length)return records.shifts.find((s:any)=>s.id===assignment.shift_id)||null
  const start=String(rule.effective_from||assignment.effective_from).slice(0,10)
  const days=Math.max(0,Math.floor((new Date(day+'T00:00:00').getTime()-new Date(start+'T00:00:00').getTime())/86400000))
  const units=rule.rotation_frequency==='weekly'?Math.floor(days/7):days
  const idx=Math.floor(units/Math.max(1,Number(rule.interval_count||1)))%rule.shift_sequence.length
  return records.shifts.find((s:any)=>s.id===rule.shift_sequence[idx])||null
}
function buildWorkMinutes(punches:any[]){
  const sorted=[...punches].sort((a,b)=>new Date(a.punched_at).getTime()-new Date(b.punched_at).getTime())
  const minutes:Record<string,number>={},unmatched:any[]=[],pairs:any[]=[]
  let open:any=null
  for(const p of sorted){
    if(p.punch_type==='IN'){
      if(open)unmatched.push(open)
      open=p
    }else if(p.punch_type==='OUT'){
      if(!open){unmatched.push(p);continue}
      const mins=Math.max(0,Math.round((new Date(p.punched_at).getTime()-new Date(open.punched_at).getTime())/60000))
      const day=String(open.local_punch_date||open.punched_at).slice(0,10)
      minutes[day]=(minutes[day]||0)+mins
      pairs.push({inPunch:open,outPunch:p,minutes:mins,attendanceDate:day})
      open=null
    }
  }
  if(open)unmatched.push(open)
  return {minutes,unmatched,pairs}
}

const configs:Record<TableName,Config> = {
  contractors:{group:'Masters',title:'Contractors',subtitle:'Maintain contractor details and employee allocations.',singular:'Contractor',icon:Building2,
    columns:[{key:'contractor_code',label:'Code'},{key:'name',label:'Contractor Name'},{key:'contact_person',label:'Contact Person'},{key:'phone',label:'Phone'},{key:'opening_advance_balance',label:'Opening Advance'},{key:'address',label:'Address'},{key:'is_active',label:'Status'}],
    fields:[field('contractor_code','Contractor Code','text',false,{placeholder:'CON-001'}),field('name','Contractor Name','text',true),field('contact_person','Contact Person'),field('phone','Phone Number','tel'),field('address','Address'),field('opening_advance_balance','Opening Advance Balance (₹)','number',true,{defaultValue:'0'}),field('remarks','Remarks')]},
  employees:{group:'Masters',title:'Employees',subtitle:'Maintain employee records, contractor mapping and salary details.',singular:'Employee',icon:Users,
    columns:[{key:'employee_code',label:'Employee ID'},{key:'full_name',label:'Employee Name'},{key:'contractor_id',label:'Contractor'},{key:'department',label:'Department'},{key:'designation',label:'Designation'},{key:'phone',label:'Phone'},{key:'salary_basis',label:'Salary Basis'},{key:'basic_salary',label:'Basic Salary'},{key:'shift_type',label:'Shift Type'},{key:'face_registration_status',label:'Face Status'},{key:'employment_status',label:'Status'}],
    fields:[field('employee_code','Employee ID','text',true,{placeholder:'EMP-001'}),field('full_name','Employee Name','text',true),field('contractor_id','Contractor','select',true,{ref:'contractors',refLabel:'name'}),field('contractor_effective_date','Contractor Mapping Effective Date','date'),field('contractor_transfer_reason','Contractor Transfer Reason'),field('phone','Phone Number','tel'),field('date_of_joining','Date of Joining','date'),field('department','Department'),field('designation','Designation'),field('salary_basis','Salary Basis','select',true,{options:opts(['monthly','daily','hourly']),defaultValue:'monthly'}),field('basic_salary','Basic Salary / Rate (₹)','number',true,{defaultValue:'0'}),field('shift_type','Shift Type','select',true,{options:opts(['fixed','rotational']),defaultValue:'fixed'}),field('face_registration_status','Face Registration','select',true,{options:opts(['not_registered','registered','re_register_required']),defaultValue:'not_registered'}),field('employment_status','Employment Status','select',true,{options:opts(['active','inactive','exited']),defaultValue:'active'}),field('exit_date','Exit Date','date'),field('remarks','Remarks')]},
  drivers:{group:'Masters',title:'Drivers',subtitle:'Register drivers for outgoing and incoming load operations.',singular:'Driver',icon:Truck,
    columns:[{key:'driver_code',label:'Driver ID'},{key:'full_name',label:'Driver Name'},{key:'phone',label:'Phone'},{key:'face_registration_status',label:'Face Status'},{key:'is_active',label:'Status'}],
    fields:[field('driver_code','Driver ID','text',true,{placeholder:'DRV-001'}),field('full_name','Driver Name','text',true),field('phone','Phone Number','tel'),field('face_registration_status','Face Registration','select',true,{options:opts(['not_registered','registered','re_register_required']),defaultValue:'not_registered'}),field('remarks','Remarks')]},
  suppliers:{group:'Masters',title:'Suppliers',subtitle:'Store supplier contact, address and GST information.',singular:'Supplier',icon:Package,
    columns:[{key:'supplier_code',label:'Supplier Code'},{key:'name',label:'Supplier Name'},{key:'phone',label:'Phone'},{key:'gstin',label:'GSTIN'},{key:'address',label:'Address'}],
    fields:[field('supplier_code','Supplier Code'),field('name','Supplier Name','text',true),field('phone','Phone Number','tel'),field('gstin','GSTIN'),field('address','Address')]},
  vehicles:{group:'Masters',title:'Vehicles',subtitle:'Maintain vehicle details and current odometer or running-hour readings.',singular:'Vehicle',icon:CarFront,
    columns:[{key:'vehicle_code',label:'Vehicle ID'},{key:'name',label:'Vehicle Name'},{key:'registration_number',label:'Registration'},{key:'vehicle_type',label:'Type'},{key:'assigned_person',label:'Assigned To'},{key:'current_reading',label:'Current Reading'},{key:'maintenance_status',label:'Maintenance Status'},{key:'is_active',label:'Status'}],
    fields:[field('vehicle_code','Vehicle ID','text',true,{placeholder:'VEH-001'}),field('name','Vehicle Name','text',true),field('registration_number','Registration Number'),field('vehicle_type','Vehicle Type','text',false,{placeholder:'Tractor, Lorry, Van'}),field('assigned_person','Assigned Person'),field('current_reading','Current Reading','number',true,{defaultValue:'0'}),field('reading_unit','Reading Unit','select',true,{options:opts(['km','hours']),defaultValue:'km'}),field('maintenance_status','Maintenance Status','select',true,{options:opts(['active','inactive','under_maintenance']),defaultValue:'active'}),field('remarks','Remarks')]},
  shifts:{group:'Attendance & Payroll',title:'Shift Master',subtitle:'Set fixed and overnight shift timings and grace minutes.',singular:'Shift',icon:Clock3,
    columns:[{key:'shift_name',label:'Shift Name'},{key:'start_time',label:'Start Time'},{key:'end_time',label:'End Time'},{key:'crosses_midnight',label:'Overnight'},{key:'grace_minutes',label:'Grace (min)'},{key:'is_active',label:'Status'}],
    fields:[field('shift_name','Shift Name','text',true),field('start_time','Start Time','time',true,{defaultValue:'08:00'}),field('end_time','End Time','time',true,{defaultValue:'17:00'}),field('crosses_midnight','Crosses Midnight?','select',true,{options:[{value:'false',label:'No'},{value:'true',label:'Yes'}],defaultValue:'false'}),field('grace_minutes','Grace Minutes','number',true,{defaultValue:'0'})]},
  shift_assignments:{group:'Attendance & Payroll',title:'Shift Assignments',subtitle:'Assign shifts to employees for a date range or rotation group.',singular:'Shift Assignment',icon:CalendarDays,
    columns:[{key:'employee_id',label:'Employee'},{key:'shift_id',label:'Shift'},{key:'effective_from',label:'From'},{key:'effective_to',label:'To'},{key:'rotation_group',label:'Rotation Group'}],
    fields:[field('employee_id','Employee','select',true,{ref:'employees',refLabel:'full_name'}),field('shift_id','Initial / Fixed Shift','select',true,{ref:'shifts',refLabel:'shift_name'}),field('rotation_rule_id','Rotation Rule','select',false,{ref:'shift_rotation_rules',refLabel:'rule_name'}),field('effective_from','Effective From','date',true,{defaultValue:today()}),field('effective_to','Effective To','date'),field('rotation_group','Rotation Group','text',false,{placeholder:'Optional group name'})]},
  attendance_punches:{group:'Attendance & Payroll',title:'Attendance Register',subtitle:'Review and record employee IN/OUT punches. Manual entries are marked for approval.',singular:'Attendance Punch',icon:ScanFace,
    columns:[{key:'employee_id',label:'Employee'},{key:'punch_type',label:'Punch'},{key:'punched_at',label:'Date & Time'},{key:'verification_method',label:'Method'},{key:'verification_status',label:'Verification'}],
    fields:[field('employee_id','Employee','select',true,{ref:'employees',refLabel:'full_name'}),field('punch_type','Punch Type','select',true,{options:opts(['IN','OUT'])}),field('punched_at','Punch Date & Time','datetime-local',true,{defaultValue:localDateTime()}),field('verification_method','Method','select',true,{options:[{value:'manual',label:'Manual entry'}],defaultValue:'manual'}),field('verification_status','Status','select',true,{options:[{value:'manual_approved',label:'Manual approved'}],defaultValue:'manual_approved'}),field('correction_reason','Correction Reason (required when correcting)')]},
  employee_advances:{group:'Attendance & Payroll',title:'Employee Advances',subtitle:'Record employee advances and deductions for payroll.',singular:'Employee Advance',icon:Wallet,
    columns:[{key:'employee_id',label:'Employee'},{key:'advance_date',label:'Date'},{key:'amount',label:'Amount'},{key:'description',label:'Description'}],
    fields:[field('employee_id','Employee','select',true,{ref:'employees',refLabel:'full_name'}),field('advance_date','Advance Date','date',true,{defaultValue:today()}),field('amount','Advance Amount (₹)','number',true),field('description','Description')]},
  contractor_advances:{group:'Attendance & Payroll',title:'Contractor Advances',subtitle:'Record contractor advances only. Weekly contractor payments are not recorded here.',singular:'Contractor Advance',icon:Wallet,
    columns:[{key:'contractor_id',label:'Contractor'},{key:'advance_date',label:'Date'},{key:'advance_type',label:'Advance Type'},{key:'amount',label:'Amount'},{key:'description',label:'Description'}],
    fields:[field('contractor_id','Contractor','select',true,{ref:'contractors',refLabel:'name'}),field('advance_date','Advance Date','date',true,{defaultValue:today()}),field('advance_type','Advance Type','select',true,{options:opts(['weekly','other']),defaultValue:'other'}),field('amount','Advance Amount (₹)','number',true),field('payment_mode','Payment Mode','select',true,{options:opts(['cash','bank_transfer','cheque','upi','other']),defaultValue:'cash'}),field('reference_number','Payment Reference'),field('description','Description')]},
  payroll_runs:{group:'Attendance & Payroll',title:'Payroll Runs',subtitle:'Create monthly payroll batches and track review, approval and payment status.',singular:'Payroll Run',icon:Calculator,
    columns:[{key:'payroll_month',label:'Payroll Month'},{key:'status',label:'Status'},{key:'total_gross',label:'Gross Total'},{key:'total_deductions',label:'Deductions'},{key:'total_net',label:'Net Pay'}],
    fields:[field('payroll_month','Payroll Month','date',true,{defaultValue:today()}),field('status','Status','select',true,{options:opts(['draft','review','approved','paid','cancelled']),defaultValue:'draft'})]},
  payroll_items:{group:'Attendance & Payroll',title:'Payroll Details',subtitle:'Enter attendance-based payable days, earnings and deductions for each employee.',singular:'Payroll Item',icon:Receipt,
    columns:[{key:'payroll_run_id',label:'Payroll Run'},{key:'employee_id',label:'Employee'},{key:'payable_days',label:'Payable Days'},{key:'basic_amount',label:'Basic'},{key:'overtime_amount',label:'Overtime'},{key:'incentive_amount',label:'Incentives'},{key:'advance_deduction',label:'Advance Deduction'},{key:'net_pay',label:'Net Pay'}],
    fields:[field('payroll_run_id','Payroll Run','select',true,{ref:'payroll_runs',refLabel:'payroll_month'}),field('employee_id','Employee','select',true,{ref:'employees',refLabel:'full_name'}),field('contractor_id','Contractor','select',false,{ref:'contractors',refLabel:'name'}),field('payable_days','Payable Days','number',true,{defaultValue:'0'}),field('basic_amount','Basic Amount (₹)','number',true,{defaultValue:'0'}),field('overtime_amount','Overtime Amount (₹)','number',true,{defaultValue:'0'}),field('incentive_amount','Incentive Amount (₹)','number',true,{defaultValue:'0'}),field('other_earnings','Other Earnings (₹)','number',true,{defaultValue:'0'}),field('advance_deduction','Advance Deduction (₹)','number',true,{defaultValue:'0'}),field('other_deductions','Other Deductions (₹)','number',true,{defaultValue:'0'})]},
  contractor_settlements:{group:'Attendance & Payroll',title:'Contractor Settlements',subtitle:'Calculate monthly contractor balances. Approval is required before payment.',singular:'Contractor Settlement',icon:ClipboardList,
    columns:[{key:'contractor_id',label:'Contractor'},{key:'payroll_run_id',label:'Payroll Run'},{key:'opening_advance',label:'Opening Advance'},{key:'new_advances',label:'New Advances'},{key:'net_employee_payroll',label:'Employee Payroll'},{key:'settlement_balance',label:'Balance'},{key:'status',label:'Status'}],
    fields:[field('payroll_run_id','Payroll Run','select',true,{ref:'payroll_runs',refLabel:'payroll_month'}),field('contractor_id','Contractor','select',true,{ref:'contractors',refLabel:'name'}),field('opening_advance','Opening Advance (₹)','number',true,{defaultValue:'0'}),field('new_advances','New Advances (₹)','number',true,{defaultValue:'0'}),field('net_employee_payroll','Net Employee Payroll (₹)','number',true,{defaultValue:'0'}),field('status','Status','select',true,{options:opts(['pending_approval','approved','paid','carried_forward','rejected']),defaultValue:'pending_approval'}),field('payment_reference','Payment Reference')]},
  material_measurements:{group:'Materials & Billing',title:'Raw Material Measurements',subtitle:'Calculate square feet and material value from supplier measurements.',singular:'Measurement',icon:Calculator,
    columns:[{key:'supplier_id',label:'Supplier'},{key:'measurement_date',label:'Date'},{key:'height',label:'Height'},{key:'width',label:'Width'},{key:'dimension_unit',label:'Unit'},{key:'area_sqft',label:'Area (sq ft)'},{key:'rate_per_sqft',label:'Rate / sq ft'},{key:'amount',label:'Amount'}],
    fields:[field('supplier_id','Supplier','select',false,{ref:'suppliers',refLabel:'name'}),field('measurement_date','Measurement Date','date',true,{defaultValue:today()}),field('material_description','Raw Material Description'),field('height','Height','number',true),field('width','Width','number',true),field('dimension_unit','Dimension Unit','select',true,{options:opts(['ft','in']),defaultValue:'ft'}),field('rate_per_sqft','Rate per Sq Ft (₹)','number',true,{defaultValue:'0'}),field('remarks','Remarks')]},
  supplier_bills:{group:'Materials & Billing',title:'Supplier Bills',subtitle:'Create supplier bills from measurement totals, tax and additional charges.',singular:'Supplier Bill',icon:Receipt,
    columns:[{key:'bill_number',label:'Bill No.'},{key:'supplier_id',label:'Supplier'},{key:'bill_date',label:'Bill Date'},{key:'subtotal',label:'Subtotal'},{key:'tax_amount',label:'Tax'},{key:'other_charges',label:'Other Charges'},{key:'net_amount',label:'Net Amount'},{key:'status',label:'Status'}],
    fields:[field('supplier_id','Supplier','select',false,{ref:'suppliers',refLabel:'name'}),field('measurement_id','Measurement','select',false,{ref:'material_measurements',refLabel:'id'}),field('bill_number','Bill Number (auto-generated if blank)','text',false),field('bill_date','Bill Date','date',true,{defaultValue:today()}),field('material_description','Material Description'),field('subtotal','Subtotal (₹)','number',true,{defaultValue:'0'}),field('tax_amount','Tax Amount (₹)','number',true,{defaultValue:'0'}),field('other_charges','Other Charges (₹)','number',true,{defaultValue:'0'}),field('status','Status','select',true,{options:opts(['draft','confirmed','cancelled']),defaultValue:'draft'}),field('remarks','Remarks')]},
  outgoing_loads:{group:'Load Operations',title:'Outgoing Load Register',subtitle:'Record each container leaving the facility and its driver.',singular:'Outgoing Load',icon:ArrowUpRight,
    columns:[{key:'load_number',label:'Load No.'},{key:'driver_id',label:'Driver'},{key:'outgoing_at',label:'Outgoing At'},{key:'quantity',label:'Quantity'},{key:'status',label:'Status'},{key:'remarks',label:'Remarks'}],
    fields:[field('load_number','Load Number (auto-generated if blank)','text',false),field('driver_id','Driver','select',true,{ref:'drivers',refLabel:'full_name'}),field('outgoing_at','Outgoing Date & Time','datetime-local',true,{defaultValue:localDateTime()}),field('quantity','Load Quantity','number',true,{defaultValue:'1'}),field('status','Status','select',true,{options:opts(['outgoing','returned','cancelled']),defaultValue:'outgoing'}),field('remarks','Remarks')]},
  incoming_loads:{group:'Load Operations',title:'Incoming Load Register',subtitle:'Record returned loads and optionally link them to an outgoing load.',singular:'Incoming Load',icon:ArrowUpRight,
    columns:[{key:'driver_id',label:'Driver'},{key:'outgoing_load_id',label:'Outgoing Load'},{key:'incoming_at',label:'Incoming At'},{key:'quantity',label:'Quantity'},{key:'remarks',label:'Remarks'}],
    fields:[field('driver_id','Driver','select',true,{ref:'drivers',refLabel:'full_name'}),field('outgoing_load_id','Link Outgoing Load','select',false,{ref:'outgoing_loads',refLabel:'load_number'}),field('incoming_at','Incoming Date & Time','datetime-local',true,{defaultValue:localDateTime()}),field('quantity','Returned Quantity','number',true,{defaultValue:'1'}),field('remarks','Remarks')]},
  coir_cakes:{group:'Production',title:'Coir Cake Weight Entry',subtitle:'Capture each cake’s actual weight and compare it with the expected 5 kg.',singular:'Coir Cake Entry',icon:Weight,
    columns:[{key:'cake_code',label:'Cake ID'},{key:'expected_weight_kg',label:'Expected (kg)'},{key:'actual_weight_kg',label:'Actual (kg)'},{key:'operator_name',label:'Operator'},{key:'weighed_at',label:'Weighed At'},{key:'variance',label:'Variance (kg)'}],
    fields:[field('cake_code','Cake / Production ID','text',true),field('expected_weight_kg','Expected Weight (kg)','number',true,{defaultValue:'5'}),field('actual_weight_kg','Actual Weight (kg)','number',true),field('operator_name','Operator Name'),field('machine_name','Machine Name'),field('shift_name','Shift Name'),field('weighed_at','Weighed Date & Time','datetime-local',true,{defaultValue:localDateTime()}),field('remarks','Remarks')]},
  vehicle_services:{group:'Vehicle Maintenance',title:'Vehicle Maintenance',subtitle:'Record service history, cost and next service due dates or readings.',singular:'Service Record',icon:Wrench,
    columns:[{key:'vehicle_id',label:'Vehicle'},{key:'service_type',label:'Service Type'},{key:'service_date',label:'Service Date'},{key:'reading_at_service',label:'Reading'},{key:'cost',label:'Cost'},{key:'next_due_date',label:'Next Due Date'},{key:'next_due_reading',label:'Next Due Reading'}],
    fields:[field('vehicle_id','Vehicle','select',true,{ref:'vehicles',refLabel:'name'}),field('service_type','Service Type','select',true,{options:opts(['oil_service','general_service','repair','tyre_service','other'])}),field('service_date','Service Date','date',true,{defaultValue:today()}),field('reading_at_service','Reading at Service','number'),field('description','Description'),field('service_provider','Service Provider'),field('cost','Service Cost (₹)','number',true,{defaultValue:'0'}),field('next_due_date','Next Due Date','date'),field('next_due_reading','Next Due Reading','number'),field('attachment_path','Receipt / Attachment Path'),field('remarks','Remarks')]},
  devices:{group:'Device Setup',title:'Device Register',subtitle:'Register the shared Android kiosk device and its assigned location.',singular:'Device',icon:HardDrive,
    columns:[{key:'device_code',label:'Device Code'},{key:'device_name',label:'Device Name'},{key:'location_label',label:'Location'},{key:'device_type',label:'Type'},{key:'is_active',label:'Status'}],
    fields:[field('device_code','Device Code','text',true),field('device_name','Device Name','text',true),field('location_label','Location Label'),field('device_type','Device Type','select',true,{options:[{value:'android_kiosk',label:'Android Kiosk'}],defaultValue:'android_kiosk'})]},
  shift_rotation_rules:{group:'Attendance & Payroll',title:'Shift Rotation Rules',subtitle:'Define the recurring sequence used for rotational shift assignments.',singular:'Rotation Rule',icon:RefreshCw,
    columns:[{key:'rule_name',label:'Rule'},{key:'rotation_frequency',label:'Frequency'},{key:'interval_count',label:'Every'},{key:'effective_from',label:'Starts On'},{key:'shift_sequence',label:'Shift Sequence'},{key:'is_active',label:'Status'}],
    fields:[field('rule_name','Rule Name','text',true),field('rotation_frequency','Rotation Frequency','select',true,{options:opts(['daily','weekly']),defaultValue:'daily'}),field('interval_count','Rotate Every (days/weeks)','number',true,{defaultValue:'1'}),field('effective_from','Effective From','date',true,{defaultValue:today()}),field('shift_slot_1','Sequence 1','select',true,{ref:'shifts',refLabel:'shift_name'}),field('shift_slot_2','Sequence 2','select',true,{ref:'shifts',refLabel:'shift_name'}),field('shift_slot_3','Sequence 3 (optional)','select',false,{ref:'shifts',refLabel:'shift_name'})]},
  attendance_day_overrides:{group:'Attendance & Payroll',title:'Attendance Status & Leave',subtitle:'Record approved leave, weekly offs, holidays and attendance-day corrections.',singular:'Attendance Status Entry',icon:CalendarDays,
    columns:[{key:'employee_id',label:'Employee'},{key:'attendance_date',label:'Date'},{key:'attendance_status',label:'Status'},{key:'payable_fraction',label:'Payable Fraction'},{key:'is_paid_leave',label:'Paid Leave'},{key:'reason',label:'Reason'}],
    fields:[field('employee_id','Employee','select',true,{ref:'employees',refLabel:'full_name'}),field('attendance_date','Attendance Date','date',true,{defaultValue:today()}),field('attendance_status','Status','select',true,{options:opts(['present','absent','half_day','leave','weekly_off','holiday']),defaultValue:'leave'}),field('payable_fraction','Payable Fraction (0 to 1)','number',true,{defaultValue:'0'}),field('is_paid_leave','Paid Leave?','select',true,{options:[{value:'true',label:'Yes'},{value:'false',label:'No'}],defaultValue:'false'}),field('approval_status','Approval Status','select',true,{options:opts(['pending','approved','rejected']),defaultValue:'approved'}),field('reason','Reason')]},
  incentive_entries:{group:'Attendance & Payroll',title:'Incentives & Allowances',subtitle:'Record approved employee incentives for a payroll month.',singular:'Incentive Entry',icon:Wallet,
    columns:[{key:'employee_id',label:'Employee'},{key:'payroll_month',label:'Payroll Month'},{key:'incentive_category',label:'Category'},{key:'amount',label:'Amount'},{key:'approval_status',label:'Approval'},{key:'reason',label:'Reason'}],
    fields:[field('employee_id','Employee','select',true,{ref:'employees',refLabel:'full_name'}),field('payroll_month','Payroll Month','date',true,{defaultValue:today()}),field('incentive_category','Category','select',true,{options:opts(['target','production','attendance','allowance','other']),defaultValue:'other'}),field('amount','Amount (₹)','number',true),field('approval_status','Approval Status','select',true,{options:opts(['pending','approved','rejected']),defaultValue:'pending'}),field('reason','Reason')]},
  payment_vouchers:{group:'Attendance & Payroll',title:'Contractor Payment Vouchers',subtitle:'Payment vouchers are generated after an approved settlement shows an amount payable.',singular:'Payment Voucher',icon:Receipt,
    columns:[{key:'voucher_number',label:'Voucher No.'},{key:'contractor_id',label:'Contractor'},{key:'voucher_date',label:'Date'},{key:'amount',label:'Amount'},{key:'payment_mode',label:'Payment Mode'},{key:'payment_reference',label:'Reference'},{key:'status',label:'Status'}],
    fields:[field('voucher_number','Voucher Number','text',true),field('voucher_date','Voucher Date','date',true,{defaultValue:today()}),field('contractor_id','Contractor','select',true,{ref:'contractors',refLabel:'name'}),field('amount','Amount (₹)','number',true),field('payment_mode','Payment Mode','select',false,{options:opts(['cash','bank_transfer','cheque','upi','other'])}),field('payment_reference','Payment Reference'),field('status','Status','select',true,{options:opts(['prepared','approved','paid','cancelled']),defaultValue:'prepared'}),field('remarks','Remarks')]},
  org_payroll_settings:{group:'Settings',title:'Payroll & Attendance Settings',subtitle:'Configure the salary divisor, standard working hours and overtime multiplier before generating payroll.',singular:'Payroll Settings',icon:Settings,
    columns:[{key:'monthly_salary_divisor',label:'Monthly Salary Divisor'},{key:'standard_daily_hours',label:'Standard Hours / Day'},{key:'overtime_multiplier',label:'Overtime Multiplier'},{key:'half_day_threshold_hours',label:'Half-Day Threshold'},{key:'coir_weight_tolerance_kg',label:'Coir Tolerance'},{key:'vehicle_reminder_days',label:'Vehicle Reminder Days'}],
    fields:[field('monthly_salary_divisor','Monthly Salary Divisor','number',true),field('standard_daily_hours','Standard Working Hours / Day','number',true),field('overtime_multiplier','Overtime Multiplier','number',true),field('half_day_threshold_hours','Half-Day Threshold (Hours)','number',true),field('coir_weight_tolerance_kg','Coir Cake Weight Tolerance (kg)','number',true,{defaultValue:'0'}),field('vehicle_reminder_days','Vehicle Reminder Lead (Days)','number',true,{defaultValue:'7'})]},
  vehicle_maintenance_settings:{group:'Settings',title:'Vehicle Reminder Settings',subtitle:'Set how many days before a service due date the reminder should appear.',singular:'Reminder Settings',icon:Settings,
    columns:[{key:'remind_before_days',label:'Remind Before (Days)'}],
    fields:[field('remind_before_days','Remind Before Due Date (Days)','number',true,{defaultValue:'7'})]},
  employee_contractor_transfers:{group:'Settings',title:'Contractor Transfer History',subtitle:'Read-only history of employee contractor mapping changes with effective dates and reasons.',singular:'Transfer Record',icon:Users,
    columns:[{key:'employee_id',label:'Employee'},{key:'old_contractor_id',label:'Previous Contractor'},{key:'new_contractor_id',label:'New Contractor'},{key:'effective_date',label:'Effective Date'},{key:'reason',label:'Reason'},{key:'created_at',label:'Recorded At'}],
    fields:[]},
  audit_logs:{group:'Settings',title:'Audit History',subtitle:'Read-only administrator log of changes to attendance, employee, contractor, payroll and operations records.',singular:'Audit Entry',icon:ClipboardList,
    columns:[{key:'created_at',label:'Date & Time'},{key:'actor_user_id',label:'User ID'},{key:'action',label:'Action'},{key:'table_name',label:'Module'},{key:'record_id',label:'Record ID'},{key:'old_values',label:'Previous Values'},{key:'new_values',label:'New Values'}],
    fields:[]}
}



const tableNames=Object.keys(configs) as TableName[]
const demoRecords:Record<TableName,any[]> = {
  contractors:[{id:'demo-con-1',contractor_code:'CON-001',name:'Sample Contractor A',phone:'90000 00001',address:'Pollachi',is_active:true},{id:'demo-con-2',contractor_code:'CON-002',name:'Sample Contractor B',phone:'90000 00002',address:'Kinathukadavu',is_active:true}],
  employees:[{id:'demo-emp-1',employee_code:'EMP-001',full_name:'Sample Employee One',contractor_id:'demo-con-1',phone:'90000 00101',date_of_joining:'2026-01-10',salary_basis:'monthly',basic_salary:18000,employment_status:'active'},{id:'demo-emp-2',employee_code:'EMP-002',full_name:'Sample Employee Two',contractor_id:'demo-con-1',phone:'90000 00102',date_of_joining:'2026-02-15',salary_basis:'monthly',basic_salary:16000,employment_status:'active'},{id:'demo-emp-3',employee_code:'EMP-003',full_name:'Sample Employee Three',contractor_id:'demo-con-2',phone:'90000 00103',date_of_joining:'2026-03-01',salary_basis:'daily',basic_salary:650,employment_status:'active'}],
  drivers:[{id:'demo-drv-1',driver_code:'DRV-001',full_name:'Sample Driver One',phone:'90000 00201',is_active:true},{id:'demo-drv-2',driver_code:'DRV-002',full_name:'Sample Driver Two',phone:'90000 00202',is_active:true}],
  suppliers:[{id:'demo-sup-1',supplier_code:'SUP-001',name:'Sample Coir Supplier',phone:'90000 00301',gstin:'',address:'Pollachi'},{id:'demo-sup-2',supplier_code:'SUP-002',name:'Sample Raw Material Supplier',phone:'90000 00302',gstin:'',address:'Coimbatore'}],
  vehicles:[{id:'demo-veh-1',vehicle_code:'VEH-001',name:'Sample Tractor',registration_number:'TN 41 XX 0001',vehicle_type:'Tractor',assigned_person:'Sample Driver One',current_reading:1250,reading_unit:'hours',is_active:true},{id:'demo-veh-2',vehicle_code:'VEH-002',name:'Sample Lorry',registration_number:'TN 41 XX 0002',vehicle_type:'Lorry',assigned_person:'Sample Driver Two',current_reading:42800,reading_unit:'km',is_active:true}],
  shifts:[{id:'demo-shift-1',shift_name:'General Shift',start_time:'08:00',end_time:'17:00',crosses_midnight:false,grace_minutes:10,is_active:true}],
  shift_assignments:[{id:'demo-sa-1',employee_id:'demo-emp-1',shift_id:'demo-shift-1',effective_from:today(),effective_to:null,rotation_group:'A'}],
  attendance_punches:[{id:'demo-p-1',employee_id:'demo-emp-1',punch_type:'IN',punched_at:new Date().toISOString(),verification_method:'manual',verification_status:'manual_approved'}],
  employee_advances:[{id:'demo-ea-1',employee_id:'demo-emp-1',advance_date:today(),amount:1000,description:'Sample advance'}],
  contractor_advances:[{id:'demo-ca-1',contractor_id:'demo-con-1',advance_date:today(),advance_type:'other',amount:5000,description:'Sample contractor advance'}],
  payroll_runs:[{id:'demo-pr-1',payroll_month:today(),status:'draft',total_gross:34000,total_deductions:1000,total_net:33000}],
  payroll_items:[{id:'demo-pi-1',payroll_run_id:'demo-pr-1',employee_id:'demo-emp-1',contractor_id:'demo-con-1',payable_days:26,basic_amount:18000,overtime_amount:0,incentive_amount:0,other_earnings:0,advance_deduction:1000,other_deductions:0,net_pay:17000}],
  contractor_settlements:[{id:'demo-cs-1',contractor_id:'demo-con-1',payroll_run_id:'demo-pr-1',opening_advance:10000,new_advances:5000,net_employee_payroll:12000,settlement_balance:3000,status:'pending_approval'}],
  material_measurements:[{id:'demo-mm-1',supplier_id:'demo-sup-2',measurement_date:today(),height:10,width:8,dimension_unit:'ft',area_sqft:80,rate_per_sqft:8,amount:640,remarks:'Sample measurement'}],
  supplier_bills:[{id:'demo-sb-1',bill_number:'BILL-001',supplier_id:'demo-sup-2',bill_date:today(),subtotal:640,tax_amount:0,other_charges:0,net_amount:640,status:'draft'}],
  outgoing_loads:[{id:'demo-ol-1',load_number:'LOAD-001',driver_id:'demo-drv-1',outgoing_at:new Date().toISOString(),quantity:1,status:'outgoing',remarks:'Sample load'}],
  incoming_loads:[{id:'demo-il-1',driver_id:'demo-drv-1',outgoing_load_id:'demo-ol-1',incoming_at:new Date().toISOString(),quantity:1,remarks:'Sample returned load'}],
  coir_cakes:[{id:'demo-cc-1',cake_code:'CAKE-001',expected_weight_kg:5,actual_weight_kg:5.1,operator_name:'Sample Operator',weighed_at:new Date().toISOString(),remarks:''}],
  vehicle_services:[{id:'demo-vs-1',vehicle_id:'demo-veh-1',service_type:'oil_service',service_date:today(),reading_at_service:1250,service_provider:'Sample Workshop',cost:2500,next_due_date:'2027-03-03',next_due_reading:1500,remarks:''}],
  devices:[{id:'demo-dev-1',device_code:'KIOSK-001',device_name:'Shared Android Kiosk',device_type:'android_kiosk',location_label:'Main Production Floor',is_active:true}],
  shift_rotation_rules:[{id:'demo-rot-1',rule_name:'Demo daily rotation',rotation_frequency:'daily',interval_count:1,effective_from:today(),shift_sequence:['demo-shift-1','demo-shift-1'],is_active:true}],
  attendance_day_overrides:[],
  incentive_entries:[{id:'demo-inc-1',employee_id:'demo-emp-1',payroll_month:today(),incentive_category:'target',amount:1000,approval_status:'approved',reason:'Sample target incentive'}],
  payment_vouchers:[{id:'demo-v-1',voucher_number:'PV-2026-001',voucher_date:today(),contractor_id:'demo-con-1',amount:20000,status:'prepared',payment_mode:'bank_transfer'}],
  org_payroll_settings:[{id:'demo-set-1',monthly_salary_divisor:26,standard_daily_hours:8,overtime_multiplier:1.5,half_day_threshold_hours:4,coir_weight_tolerance_kg:0.1,vehicle_reminder_days:7}],
  vehicle_maintenance_settings:[{id:'demo-vms-1',remind_before_days:7}],
  employee_contractor_transfers:[],
  audit_logs:[]
}
const emptyRecords=()=>Object.fromEntries(tableNames.map(t=>[t,[]])) as unknown as Record<TableName,any[]>
const navGroups:{name:string;items:{key:string;label:string;icon:any}[]}[]=[
  {name:'Overview',items:[{key:'dashboard',label:'Dashboard',icon:LayoutDashboard}]},
  {name:'Masters',items:tableNames.filter(t=>configs[t].group==='Masters').map(t=>({key:t,label:configs[t].title,icon:configs[t].icon}))},
  {name:'Attendance & Payroll',items:tableNames.filter(t=>configs[t].group==='Attendance & Payroll').map(t=>({key:t,label:configs[t].title,icon:configs[t].icon}))},
  {name:'Operations',items:tableNames.filter(t=>['Materials & Billing','Load Operations','Production','Vehicle Maintenance','Device Setup'].includes(configs[t].group)).map(t=>({key:t,label:configs[t].title,icon:configs[t].icon}))},
  {name:'Administration',items:[...tableNames.filter(t=>configs[t].group==='Settings').map(t=>({key:t,label:configs[t].title,icon:configs[t].icon})),{key:'reports',label:'Reports & Statements',icon:FileDown}]}
]

export default function App() {
  const [sessionUser,setSessionUser]=useState<any>(null)
  const [checking,setChecking]=useState(true)
  const [demoMode,setDemoMode]=useState(true)
  const [workspace,setWorkspace]=useState<{id:string;name:string;role:string}|null>(null)
  const [workspaceError,setWorkspaceError]=useState('')
  const [active,setActive]=useState('dashboard')
  const [records,setRecords]=useState<Record<TableName,any[]>>(demoRecords)
  const [loading,setLoading]=useState(false)
  const [search,setSearch]=useState('')
  const [modal,setModal]=useState(false)
  const [editing,setEditing]=useState<any>(null)
  const [form,setForm]=useState<Record<string,string>>({})
  const [saving,setSaving]=useState(false)
  const [error,setError]=useState('')
  const [notice,setNotice]=useState('')
  const [email,setEmail]=useState('')
  const [password,setPassword]=useState('')
  const [authBusy,setAuthBusy]=useState(false)
  const [mobileNav,setMobileNav]=useState(false)
  const [reportTable,setReportTable]=useState<TableName>('attendance_punches')
  const [reportStart,setReportStart]=useState(today().slice(0,7)+'-01')
  const [reportEnd,setReportEnd]=useState(today())
  const [reportContractor,setReportContractor]=useState('')
  const [reportEmployee,setReportEmployee]=useState('')

  useEffect(()=>{
    if(!supabase){setChecking(false);setDemoMode(true);return}
    supabase.auth.getSession().then(({data})=>{
      const user=data.session?.user??null
      setSessionUser(user);setDemoMode(!user)
    }).finally(()=>setChecking(false))
    const {data:{subscription}}=supabase.auth.onAuthStateChange((_event,s)=>{
      const user=s?.user??null;setSessionUser(user);setDemoMode(!user)
    })
    return ()=>subscription.unsubscribe()
  },[])

  useEffect(()=>{
    if(!sessionUser||demoMode||!supabase){setWorkspace(null);return}
    let cancelled=false
    const init=async()=>{
      setWorkspaceError('')
      const {data:membership,error:membershipError}=await supabase!.from('organisation_members').select('organisation_id,role').eq('user_id',sessionUser.id).maybeSingle()
      if(membershipError||!membership){if(!cancelled)setWorkspaceError(membershipError?.message||'No organisation access is assigned to this account.');return}
      const {data:org,error:orgError}=await supabase!.from('organisations').select('id,name').eq('id',membership.organisation_id).single()
      if(cancelled)return
      if(orgError||!org){setWorkspaceError(orgError?.message||'Could not load organisation.');return}
      setWorkspace({id:org.id,name:org.name,role:membership.role})
    }
    init()
    return ()=>{cancelled=true}
  },[sessionUser,demoMode])

  const refresh=async(orgId:string)=>{
    if(!supabase)return
    setLoading(true)
    const accessible=tableNames.filter(t=>t!=='audit_logs'||['owner','admin'].includes(workspace?.role||''))
    const results=await Promise.all(accessible.map(t=>supabase!.from(t).select('*').eq('organisation_id',orgId).order('created_at',{ascending:false})))
    const next=emptyRecords()
    let failure=''
    accessible.forEach((t,i)=>{next[t]=results[i].data??[];if(results[i].error&&!failure)failure=results[i].error!.message})
    setRecords(next);setLoading(false)
    if(failure)setError(failure)
  }
  useEffect(()=>{if(workspace)refresh(workspace.id)},[workspace?.id])

  const config=configs[active as TableName]
  const current=active as TableName
  const rows=config?records[current]:[]
  const filtered=useMemo(()=>{
    const q=search.trim().toLowerCase()
    if(!q)return rows
    return rows.filter(row=>Object.values(row).some(v=>String(v??'').toLowerCase().includes(q)))
  },[rows,search])
  const attendanceSummaryRows=useMemo(()=>{
    const start=reportStart||today(),end=reportEnd||today()
    const days=dateList(start,end)
    const selectedEmployees=records.employees.filter(e=>!reportEmployee||e.id===reportEmployee).filter(e=>!reportContractor||e.contractor_id===reportContractor)
    const summary:any[]=[]
    const punchEnd=new Date(end+'T00:00:00');punchEnd.setDate(punchEnd.getDate()+1)
    const punchEndDate=punchEnd.toISOString().slice(0,10)
    for(const employee of selectedEmployees){
      const punches=records.attendance_punches.filter(p=>p.employee_id===employee.id&&p.local_punch_date>=start&&p.local_punch_date<=punchEndDate)
      const {minutes,unmatched,pairs}=buildWorkMinutes(punches)
      const overrideMap=new Map(records.attendance_day_overrides.filter(o=>o.employee_id===employee.id&&o.attendance_date>=start&&o.attendance_date<=end&&o.approval_status==='approved').map(o=>[o.attendance_date,o]))
      const unmatchedDays=new Set(unmatched.map(p=>String(p.local_punch_date||p.punched_at).slice(0,10)))
      for(const day of days){
        const worked=Number(minutes[day]||0),override:any=overrideMap.get(day)
        const dayPairs=pairs.filter(pair=>pair.attendanceDate===day)
        const dayPunches=dayPairs.flatMap(pair=>[pair.inPunch,pair.outPunch]).concat(unmatched.filter(p=>String(p.local_punch_date||p.punched_at).slice(0,10)===day))
          .sort((a,b)=>new Date(a.punched_at).getTime()-new Date(b.punched_at).getTime())
        const shift=resolveShiftForDate(records,employee.id,day)
        let lateMinutes=0,earlyDepartureMinutes=0
        if(shift&&dayPairs.length){
          const startMins=Number(String(shift.start_time).slice(0,2))*60+Number(String(shift.start_time).slice(3,5))
          let endMins=Number(String(shift.end_time).slice(0,2))*60+Number(String(shift.end_time).slice(3,5))
          const crosses=Boolean(shift.crosses_midnight)||endMins<startMins
          if(crosses)endMins+=1440
          const firstIn=new Date(dayPairs[0].inPunch.punched_at)
          const lastOut=new Date(dayPairs[dayPairs.length-1].outPunch.punched_at)
          const inMins=firstIn.getHours()*60+firstIn.getMinutes()
          let outMins=lastOut.getHours()*60+lastOut.getMinutes()
          if(crosses&&outMins<startMins)outMins+=1440
          lateMinutes=Math.max(0,inMins-startMins-Number(shift.grace_minutes||0))
          earlyDepartureMinutes=Math.max(0,endMins-outMins)
        }
        let status=override?.attendance_status||(worked>0?'present':'absent')
        if(!override&&worked>0){
          const setting=records.org_payroll_settings[0]
          if(setting?.half_day_threshold_hours&&worked/60<Number(setting.half_day_threshold_hours))status='half_day'
        }
        if(!dayPunches.length&&!worked&&!override)status='absent'
        summary.push({
          id:employee.id+'-'+day,employee_id:employee.id,employee_name:employee.full_name,contractor_id:employee.contractor_id,
          shift_name:shift?.shift_name||'—',
          punches:dayPunches.map(p=>p.punch_type+' '+fmtDateTime(p.punched_at)).join(' | ')||'—',
          working_hours:(worked/60).toFixed(2),working_minutes:worked,attendance_status:status,
          late_minutes:lateMinutes,early_departure_minutes:earlyDepartureMinutes,
          payable_fraction:override?Number(override.payable_fraction||0):(status==='present'?1:status==='half_day'?0.5:0),
          has_exception:unmatchedDays.has(day),is_paid_leave:override?.is_paid_leave||false
        })
      }
    }
    return summary
  },[records,reportStart,reportEnd,reportEmployee,reportContractor])
  const reportRows=useMemo(()=>{
    if(reportTable==='attendance_punches')return attendanceSummaryRows
    const source=records[reportTable]||[]
    return source.filter(row=>{
      const run=reportTable==='payroll_items'||reportTable==='contractor_settlements'?records.payroll_runs.find(x=>x.id===row.payroll_run_id):null
      const rawDate=({attendance_day_overrides:row.attendance_date,employee_contractor_transfers:row.effective_date,employee_advances:row.advance_date,contractor_advances:row.advance_date,payroll_runs:row.payroll_month,payroll_items:run?.payroll_month,contractor_settlements:run?.payroll_month,material_measurements:row.measurement_date,supplier_bills:row.bill_date,outgoing_loads:row.outgoing_at,incoming_loads:row.incoming_at,coir_cakes:row.weighed_at,vehicle_services:row.service_date,payment_vouchers:row.voucher_date,incentive_entries:row.payroll_month,attendance_punches:row.local_punch_date,audit_logs:row.created_at} as Record<string,any>)[reportTable]
      const date=rawDate?String(rawDate).slice(0,10):''
      if(date&&(date<reportStart||date>reportEnd))return false
      if(reportContractor){
        if(row.contractor_id&&row.contractor_id!==reportContractor)return false
        if(row.old_contractor_id&&row.old_contractor_id!==reportContractor&&row.new_contractor_id!==reportContractor)return false
        if(row.employee_id&&records.employees.find(e=>e.id===row.employee_id)?.contractor_id!==reportContractor)return false
        if(row.driver_id&&reportTable==='outgoing_loads'&&!records.drivers.some(d=>d.id===row.driver_id))return false
      }
      if(reportEmployee&&row.employee_id!==reportEmployee)return false
      return true
    })
  },[records,reportTable,reportStart,reportEnd,reportContractor,reportEmployee,attendanceSummaryRows])
  const referenceOptions=(ref:TableName, labelKey:string)=>records[ref].map(r=>({
    value:String(r.id),
    label:ref==='material_measurements'
      ? String((records.suppliers.find(s=>s.id===r.supplier_id)?.name||'Supplier')+' · '+Number(r.area_sqft||0).toFixed(2)+' sq ft · '+money(r.amount))
      : String(ref==='payroll_runs'?fmtDate(r.payroll_month):r[labelKey]??r.id)
  }))
  const referenceLabel=(table:TableName,key:string,value:any)=>{
    if(!value)return '—'
    if(key==='contractor_id'||key==='old_contractor_id'||key==='new_contractor_id')return records.contractors.find(x=>x.id===value)?.name||'—'
    if(key==='employee_id')return records.employees.find(x=>x.id===value)?.full_name||'—'
    if(key==='driver_id')return records.drivers.find(x=>x.id===value)?.full_name||'—'
    if(key==='supplier_id')return records.suppliers.find(x=>x.id===value)?.name||'—'
    if(key==='vehicle_id')return records.vehicles.find(x=>x.id===value)?.name||'—'
    if(key==='shift_id')return records.shifts.find(x=>x.id===value)?.shift_name||'—'
    if(key==='rotation_rule_id')return records.shift_rotation_rules.find(x=>x.id===value)?.rule_name||'—'
    if(key==='payroll_run_id')return fmtDate(value?records.payroll_runs.find(x=>x.id===value)?.payroll_month:null)
    if(key==='outgoing_load_id')return records.outgoing_loads.find(x=>x.id===value)?.load_number||'—'
    if(key==='settlement_id')return records.contractor_settlements.find(x=>x.id===value)?.id?.slice(0,8)||'—'
    return '—'
  }
  const blank=(table:TableName)=>{
    const values:Record<string,string>={}
    configs[table].fields.forEach(f=>values[f.name]=f.defaultValue??'')
    if(table==='payroll_runs')values.status='draft'
    return values
  }
  const showModal=(row?:any)=>{
    setEditing(row??null)
    const values=blank(current)
    if(row)Object.keys(values).forEach(k=>{const f=configs[current].fields.find(x=>x.name===k);const raw=row[k];values[k]=raw===null||raw===undefined?'':(f?.type==='datetime-local'?String(raw).slice(0,16):String(raw))})
    if(current==='shift_rotation_rules'&&row?.shift_sequence){values.shift_slot_1=String(row.shift_sequence[0]||'');values.shift_slot_2=String(row.shift_sequence[1]||'');values.shift_slot_3=String(row.shift_sequence[2]||'')}
    setForm(values);setError('');setModal(true)
  }
  const signIn=async(e:FormEvent)=>{
    e.preventDefault();if(!supabase)return
    setAuthBusy(true);setError('')
    const {error:e1}=await supabase.auth.signInWithPassword({email:email.trim(),password})
    if(e1)setError(e1.message)
    setAuthBusy(false)
  }
  const signOut=async()=>{
    await supabase?.auth.signOut()
    setWorkspace(null);setDemoMode(true);setRecords(demoRecords)
  }
  const save=async(e:FormEvent)=>{
    e.preventDefault()
    if(!supabase||!workspace||demoMode)return
    if(current==='employees'&&editing&&editing.contractor_id!==form.contractor_id&&!form.contractor_effective_date){
      setError('Enter the effective date for this contractor transfer before saving.');return
    }
    setSaving(true);setError('')
    const payload:Record<string,any>={organisation_id:workspace.id}
    configs[current].fields.forEach(f=>{
      if(['shift_slot_1','shift_slot_2','shift_slot_3','contractor_effective_date','contractor_transfer_reason'].includes(f.name))return
      const raw=form[f.name]??''
      if(f.type==='number')payload[f.name]=raw===''?0:Number(raw)
      else if(f.type==='select'&&['crosses_midnight','is_paid_leave'].includes(f.name))payload[f.name]=raw==='true'
      else if(f.type==='datetime-local')payload[f.name]=raw?new Date(raw).toISOString():null
      else payload[f.name]=raw===''?null:raw
    })
    if(current==='contractors'||current==='drivers'||current==='vehicles'||current==='shifts'||current==='devices'||current==='shift_rotation_rules')payload.is_active=editing?.is_active??true
    if(current==='employees'){
      payload.employment_status=form.employment_status||'active'
      payload.shift_type=form.shift_type||'fixed'
      if(payload.employment_status==='exited'&&!payload.exit_date)payload.exit_date=today()
    }
    if(current==='vehicles')payload.is_active=editing?.is_active??(form.maintenance_status!=='inactive')
    if(current==='shift_rotation_rules'){
      const sequence=[form.shift_slot_1,form.shift_slot_2,form.shift_slot_3].filter(Boolean)
      if(sequence.length<2){setError('Select at least two shifts in the rotation sequence.');setSaving(false);return}
      payload.shift_sequence=sequence
      payload.is_active=editing?.is_active??true
    }
    if(current==='attendance_punches'){
      payload.local_punch_date=String(form.punched_at||localDateTime()).slice(0,10)
      payload.created_by=sessionUser.id
      payload.verification_method='manual'
      payload.verification_status='manual_approved'
      if(editing){
        if(!String(form.correction_reason||'').trim()){setError('Enter a correction reason before changing an attendance punch.');setSaving(false);return}
        payload.corrected_by=sessionUser.id
        payload.corrected_at=new Date().toISOString()
        payload.approved_by=sessionUser.id
        payload.approved_at=new Date().toISOString()
      }else{
        const {data:lastPunch}=await supabase.from('attendance_punches').select('punch_type,punched_at').eq('organisation_id',workspace.id).eq('employee_id',form.employee_id).order('punched_at',{ascending:false}).limit(1).maybeSingle()
        if(!lastPunch&&form.punch_type==='OUT'){setError('The first punch for an employee must be IN.');setSaving(false);return}
        if(lastPunch&&lastPunch.punch_type===form.punch_type){
          const gap=Math.abs(new Date(form.punched_at).getTime()-new Date(lastPunch.punched_at).getTime())/60000
          setError(gap<5?'Possible duplicate punch within five minutes. Check the register before saving.':'Punch sequence is incomplete. An IN must be followed by OUT, and OUT must be followed by IN. Correct the previous punch before adding another.')
          setSaving(false);return
        }
      }
    }
    if(['employee_advances','contractor_advances','payroll_runs','incentive_entries','attendance_day_overrides'].includes(current))payload.created_by=sessionUser.id
    if(current==='employee_advances'&&payload.approval_status==='approved'){payload.approved_by=sessionUser.id;payload.approved_at=new Date().toISOString()}
    if(current==='incentive_entries'&&payload.approval_status==='approved'){payload.approved_by=sessionUser.id;payload.approved_at=new Date().toISOString()}
    if(current==='attendance_day_overrides'&&payload.approval_status==='approved'){payload.approved_by=sessionUser.id;payload.approved_at=new Date().toISOString()}
    if(current==='org_payroll_settings')payload.updated_by=sessionUser.id
    if(current==='material_measurements'){
      const h=Number(form.height),w=Number(form.width),unit=form.dimension_unit
      payload.area_sqft=unit==='in'?(h*w)/144:h*w
      payload.amount=payload.area_sqft*Number(form.rate_per_sqft||0)
    }
    if(current==='supplier_bills'){
      if(!form.bill_number)payload.bill_number='BILL-'+String(form.bill_date||today()).replaceAll('-','')+'-'+Date.now().toString().slice(-6)
      const measurement=records.material_measurements.find(x=>x.id===form.measurement_id)
      if(measurement){
        payload.subtotal=Number(measurement.amount||0)
        payload.supplier_id=payload.supplier_id||measurement.supplier_id
        payload.material_description=payload.material_description||measurement.material_description||'Raw material measurement'
      }else payload.subtotal=Number(form.subtotal||0)
      payload.net_amount=Number(payload.subtotal||0)+Number(form.tax_amount||0)+Number(form.other_charges||0)
    }
    if(current==='outgoing_loads'&&!form.load_number)payload.load_number='LOAD-'+String(form.outgoing_at||localDateTime()).slice(0,10).replaceAll('-','')+'-'+Date.now().toString().slice(-6)
    if(current==='payroll_runs'){
      const month=firstOfMonth(String(form.payroll_month||today()))
      payload.payroll_month=month
      payload.period_start=month
      payload.period_end=lastOfMonth(month)
      payload.created_by=sessionUser.id
    }
    if(current==='payroll_items'){
      payload.net_pay=Number(form.basic_amount||0)+Number(form.overtime_amount||0)+Number(form.incentive_amount||0)+Number(form.other_earnings||0)-Number(form.advance_deduction||0)-Number(form.other_deductions||0)
      payload.calculation_snapshot={formula:'basic + overtime + incentives + other earnings - advance deduction - other deductions',calculated_at:new Date().toISOString()}
    }
    if(current==='contractor_settlements'){
      payload.settlement_balance=Number(form.opening_advance||0)+Number(form.new_advances||0)-Number(form.net_employee_payroll||0)
      payload.closing_advance=Math.max(0,payload.settlement_balance)
      payload.payable_amount=Math.max(0,-payload.settlement_balance)
      payload.status='pending_approval'
    }
    if(current==='coir_cakes'){
      payload.expected_weight_kg=Number(form.expected_weight_kg||5)
      const settings=records.org_payroll_settings[0]
      payload.tolerance_kg=Number(settings?.coir_weight_tolerance_kg||0)
    }
    let q:any
    if(current==='attendance_day_overrides'&&!editing){
      q=supabase.from(current).upsert(payload,{onConflict:'organisation_id,employee_id,attendance_date'})
    }else{
      q=editing
        ? supabase.from(current).update(payload).eq('id',editing.id).eq('organisation_id',workspace.id)
        : supabase.from(current).insert(payload)
    }
    const {error:saveError}=await q
    if(saveError){setError(saveError.message);setSaving(false);return}
    if(current==='employees'&&editing&&editing.contractor_id!==payload.contractor_id){
      if(!form.contractor_effective_date){
        setError('Employee was updated, but contractor transfer history could not be completed because an effective date was not supplied. Edit the employee again and record the effective date.');
        setSaving(false);await refresh(workspace.id);return
      }
      const {error:transferError}=await supabase.from('employee_contractor_transfers').insert({
        organisation_id:workspace.id,employee_id:editing.id,old_contractor_id:editing.contractor_id,
        new_contractor_id:payload.contractor_id,effective_date:form.contractor_effective_date,
        reason:form.contractor_transfer_reason||null,changed_by:sessionUser.id
      })
      if(transferError){setError('Employee mapping changed, but transfer history could not be saved: '+transferError.message);setSaving(false);await refresh(workspace.id);return}
    }
    if(current==='payroll_items'&&form.payroll_run_id){
      const {data:items}=await supabase.from('payroll_items').select('basic_amount,overtime_amount,incentive_amount,other_earnings,advance_deduction,other_deductions,net_pay').eq('organisation_id',workspace.id).eq('payroll_run_id',form.payroll_run_id)
      if(items){
        const gross=items.reduce((s,x)=>s+Number(x.basic_amount)+Number(x.overtime_amount)+Number(x.incentive_amount)+Number(x.other_earnings),0)
        const deductions=items.reduce((s,x)=>s+Number(x.advance_deduction)+Number(x.other_deductions),0)
        const net=items.reduce((s,x)=>s+Number(x.net_pay),0)
        await supabase.from('payroll_runs').update({total_gross:gross,total_deductions:deductions,total_net:net}).eq('id',form.payroll_run_id).eq('organisation_id',workspace.id)
      }
    }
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
  const generatePayroll=async()=>{
    if(!supabase||!workspace||demoMode)return
    setError('');setNotice('')
    const settings=records.org_payroll_settings[0]
    if(!settings||!Number(settings.monthly_salary_divisor)||!Number(settings.standard_daily_hours)||!Number(settings.overtime_multiplier)||!Number(settings.half_day_threshold_hours)){
      setError('Complete Payroll & Attendance Settings first. The salary divisor, standard daily hours, overtime multiplier and half-day threshold are required because the client documents leave and overtime policies as configurable.');
      setActive('org_payroll_settings');return
    }
    const month=firstOfMonth(reportStart||today()),periodEnd=lastOfMonth(month)
    const existing=records.payroll_runs.find(r=>String(r.payroll_month).slice(0,10)===month)
    if(existing&&records.payroll_items.some(i=>i.payroll_run_id===existing.id)){
      setError('A payroll run with detail rows already exists for this month. Review or correct that draft instead of generating duplicate payroll.');
      return
    }
    const employees=records.employees.filter(e=>e.employment_status==='active')
    const unmapped=employees.filter(e=>!e.contractor_id)
    if(unmapped.length){setError('Map every active employee to a contractor before payroll. Missing mapping: '+unmapped.map(e=>e.full_name).join(', '));return}
    if(!employees.length){setError('No active employees are available for payroll.');return}
    const monthDates=dateList(month,periodEnd)
    let runId=existing?.id
    if(!runId){
      const {data:run,error:runError}=await supabase.from('payroll_runs').insert({
        organisation_id:workspace.id,payroll_month:month,period_start:month,period_end:periodEnd,
        status:'draft',total_gross:0,total_deductions:0,total_net:0,created_by:sessionUser.id
      }).select('id').single()
      if(runError||!run){setError(runError?.message||'Could not create payroll run.');return}
      runId=run.id
    }
    const items:any[]=[]
    for(const employee of employees){
      const nextCalendarDay=new Date(periodEnd+'T00:00:00');nextCalendarDay.setDate(nextCalendarDay.getDate()+1)
      const punches=records.attendance_punches.filter(p=>p.employee_id===employee.id&&p.local_punch_date>=month&&p.local_punch_date<=nextCalendarDay.toISOString().slice(0,10)&&p.verification_status!=='rejected')
      const {minutes,unmatched}=buildWorkMinutes(punches)
      const overrides=records.attendance_day_overrides.filter(o=>o.employee_id===employee.id&&o.attendance_date>=month&&o.attendance_date<=periodEnd&&o.approval_status==='approved')
      const overrideMap=new Map(overrides.map(o=>[o.attendance_date,o]))
      let payableDays=0,presentDays=0,absentDays=0,paidLeaveDays=0,halfDays=0,totalMinutes=0,overtimeHours=0,unmatchedCount=unmatched.length
      for(const day of monthDates){
        const worked=Number(minutes[day]||0)
        totalMinutes+=worked
        const override:any=overrideMap.get(day)
        if(override){
          const fraction=Number(override.payable_fraction||0)
          payableDays+=fraction
          if(override.attendance_status==='present')presentDays+=fraction
          if(override.attendance_status==='absent')absentDays+=1
          if(override.attendance_status==='half_day')halfDays+=1
          if(override.attendance_status==='leave'&&override.is_paid_leave)paidLeaveDays+=fraction
        }else if(worked>0){
          const hrs=worked/60
          if(hrs<Number(settings.half_day_threshold_hours)){payableDays+=0.5;halfDays+=1}
          else{payableDays+=1;presentDays+=1}
        }else{
          absentDays+=1
        }
        const expected=Number(settings.standard_daily_hours)*60
        if(worked>expected)overtimeHours+=(worked-expected)/60
      }
      const actualHours=totalMinutes/60
      const paidLeaveHours=paidLeaveDays*Number(settings.standard_daily_hours)
      const rate=Number(employee.basic_salary||0)
      let basicAmount=0,hourlyBase=0
      if(employee.salary_basis==='monthly'){
        basicAmount=rate*payableDays/Number(settings.monthly_salary_divisor)
        hourlyBase=rate/Number(settings.monthly_salary_divisor)/Number(settings.standard_daily_hours)
      }else if(employee.salary_basis==='daily'){
        basicAmount=rate*payableDays
        hourlyBase=rate/Number(settings.standard_daily_hours)
      }else{
        basicAmount=rate*(actualHours+paidLeaveHours)
        hourlyBase=rate
      }
      const overtimeAmount=overtimeHours*hourlyBase*Number(settings.overtime_multiplier)
      const incentiveAmount=records.incentive_entries
        .filter(x=>x.employee_id===employee.id&&String(x.payroll_month).slice(0,7)===month.slice(0,7)&&x.approval_status==='approved')
        .reduce((sum,x)=>sum+Number(x.amount||0),0)
      const priorPayrollItems=records.payroll_items
        .filter(x=>x.employee_id===employee.id&&x.payroll_run_id!==runId)
        .map(x=>({item:x,run:records.payroll_runs.find(r=>r.id===x.payroll_run_id)}))
        .filter(x=>x.run&&String(x.run.payroll_month).slice(0,10)<month&&['approved','paid'].includes(x.run.status))
        .sort((a,b)=>String(b.run!.payroll_month).localeCompare(String(a.run!.payroll_month)))
      const previousItem=priorPayrollItems[0]?.item
      const previousRun=priorPayrollItems[0]?.run
      const priorPeriodEnd=previousRun?.period_end?String(previousRun.period_end).slice(0,10):previousRun?lastOfMonth(String(previousRun.payroll_month).slice(0,10)):''
      const priorClosing=Number(previousItem?.advance_balance_closing||0)
      const advancesBeforeCurrent=records.employee_advances
        .filter(x=>x.employee_id===employee.id&&x.approval_status==='approved'&&x.advance_date<month&&(!priorPeriodEnd||x.advance_date>priorPeriodEnd))
        .reduce((sum,x)=>sum+Number(x.amount||0),0)
      const advanceOpening=priorClosing+advancesBeforeCurrent
      const newPeriodAdvances=records.employee_advances
        .filter(x=>x.employee_id===employee.id&&x.approval_status==='approved'&&x.advance_date>=month&&x.advance_date<=periodEnd)
        .reduce((sum,x)=>sum+Number(x.amount||0),0)
      const gross=basicAmount+overtimeAmount+incentiveAmount
      const advanceDeduction=Math.min(advanceOpening+newPeriodAdvances,Math.max(0,gross))
      const netPay=gross-advanceDeduction
      items.push({
        organisation_id:workspace.id,payroll_run_id:runId,employee_id:employee.id,contractor_id:employee.contractor_id,
        payable_days:payableDays,basic_amount:basicAmount,overtime_amount:overtimeAmount,incentive_amount:incentiveAmount,
        other_earnings:0,advance_deduction:advanceDeduction,other_deductions:0,net_pay:netPay,
        actual_work_minutes:totalMinutes,overtime_hours:overtimeHours,present_days:presentDays,absent_days:absentDays,
        paid_leave_days:paidLeaveDays,half_days:halfDays,advance_balance_opening:advanceOpening,
        advance_balance_closing:advanceOpening+newPeriodAdvances-advanceDeduction,
        calculation_snapshot:{unmatched_punch_count:unmatchedCount,actual_work_minutes:totalMinutes,attendance_source:'approved punches and approved day overrides',salary_basis:employee.salary_basis,monthly_divisor:settings.monthly_salary_divisor,standard_daily_hours:settings.standard_daily_hours,overtime_multiplier:settings.overtime_multiplier,calculated_at:new Date().toISOString()}
      })
    }
    const {error:itemsError}=await supabase.from('payroll_items').insert(items)
    if(itemsError){setError('Payroll run was created, but detail generation failed: '+itemsError.message);await refresh(workspace.id);return}
    const gross=items.reduce((s,x)=>s+x.basic_amount+x.overtime_amount+x.incentive_amount+x.other_earnings,0)
    const deductions=items.reduce((s,x)=>s+x.advance_deduction+x.other_deductions,0)
    const net=items.reduce((s,x)=>s+x.net_pay,0)
    const {error:sumError}=await supabase.from('payroll_runs').update({total_gross:gross,total_deductions:deductions,total_net:net}).eq('id',runId).eq('organisation_id',workspace.id)
    if(sumError){setError('Payroll details were generated, but totals could not be updated: '+sumError.message);return}
    setNotice('Draft payroll generated for '+month.slice(0,7)+'. Review payable days, exceptions, overtime, incentives and advance deductions before approval.')
    await refresh(workspace.id)
  }

  const createSettlements=async()=>{
    if(!supabase||!workspace||demoMode)return
    setError('');setNotice('')
    const run=[...records.payroll_runs].filter(r=>r.status==='approved').sort((a,b)=>String(b.payroll_month).localeCompare(String(a.payroll_month)))[0]
    if(!run){setError('Generate, review and approve a payroll run before creating contractor settlements.');return}
    const periodStart=String(run.period_start||run.payroll_month).slice(0,10),periodEnd=String(run.period_end||lastOfMonth(periodStart)).slice(0,10)
    const payrollItems=records.payroll_items.filter(i=>i.payroll_run_id===run.id)
    if(!payrollItems.length){setError('This payroll run has no payroll detail rows.');return}
    const existing=records.contractor_settlements.filter(s=>s.payroll_run_id===run.id)
    const toInsert:any[]=[]
    for(const contractor of records.contractors.filter(c=>c.is_active)){
      const employeeItems=payrollItems.filter(i=>i.contractor_id===contractor.id)
      if(!employeeItems.length)continue
      if(existing.some(s=>s.contractor_id===contractor.id)){
        setError('Some settlements already exist for this payroll period. Existing settlements were not overwritten.');return
      }
      const previous=records.contractor_settlements
        .filter(s=>s.contractor_id===contractor.id&&s.payroll_run_id!==run.id&&['approved','paid','carried_forward'].includes(s.status))
        .map(s=>({settlement:s,run:records.payroll_runs.find(r=>r.id===s.payroll_run_id)}))
        .filter(x=>x.run&&String(x.run.payroll_month).slice(0,10)<periodStart)
        .sort((a,b)=>String(b.run!.payroll_month||'').localeCompare(String(a.run!.payroll_month||'')))[0]
      const opening=previous?Number(previous.settlement.closing_advance||0):Number(contractor.opening_advance_balance||0)
      const previousEnd=previous?(previous.run!.period_end?String(previous.run!.period_end).slice(0,10):lastOfMonth(String(previous.run!.payroll_month).slice(0,10))):periodStart
      const newAdvances=records.contractor_advances
        .filter(a=>a.contractor_id===contractor.id&&a.advance_date>previousEnd&&a.advance_date<=periodEnd)
        .reduce((s,a)=>s+Number(a.amount||0),0)
      const netPayroll=employeeItems.reduce((s,i)=>s+Number(i.net_pay||0),0)
      toInsert.push({
        organisation_id:workspace.id,payroll_run_id:run.id,contractor_id:contractor.id,
        opening_advance:opening,new_advances:newAdvances,net_employee_payroll:netPayroll,
        settlement_balance:opening+newAdvances-netPayroll,status:'pending_approval'
      })
    }
    if(!toInsert.length){setError('No contractor-linked payroll details were found.');return}
    const {error:e}=await supabase.from('contractor_settlements').insert(toInsert)
    if(e){setError(e.message);return}
    setNotice('Contractor settlement statements created. Each statement requires administrator approval.')
    await refresh(workspace.id)
  }

  const approveRecord=async(row:any)=>{
    if(!supabase||!workspace)return
    const now=new Date().toISOString()
    if(current==='payment_vouchers'){
      const {error:e}=await supabase.from('payment_vouchers').update({status:'approved',approved_by:sessionUser.id,approved_at:now}).eq('id',row.id).eq('organisation_id',workspace.id)
      if(e)setError(e.message);else{setNotice('Payment voucher approved. You can mark it paid after the transfer is completed.');await refresh(workspace.id)}
      return
    }
    if(current==='payroll_runs'){
      const {error:e}=await supabase.from('payroll_runs').update({status:'approved',approved_by:sessionUser.id,approved_at:now,locked_at:now,lock_reason:'Approved by authorised user'}).eq('id',row.id).eq('organisation_id',workspace.id)
      if(e)setError(e.message);else{setNotice('Payroll approved and locked.');await refresh(workspace.id)}
      return
    }
    if(current==='contractor_settlements'){
      const balance=Number(row.settlement_balance||0)
      const payable=Math.max(0,-balance),closing=Math.max(0,balance)
      const nextMonth=(()=>{const d=new Date(String(records.payroll_runs.find(x=>x.id===row.payroll_run_id)?.payroll_month||today()).slice(0,10)+'T00:00:00');d.setMonth(d.getMonth()+1);return firstOfMonth(d.toISOString().slice(0,10))})()
      const patch:any={
        status:payable>0?'approved':'carried_forward',
        closing_advance:closing,payable_amount:payable,approved_by:sessionUser.id,
        approved_at:now,locked_at:now,carry_forward_date:payable>0?null:nextMonth
      }
      const {error:e}=await supabase.from('contractor_settlements').update(patch).eq('id',row.id).eq('organisation_id',workspace.id)
      if(e){setError(e.message);return}
      if(payable>0){
        const contractor=records.contractors.find(x=>x.id===row.contractor_id)
        const run=records.payroll_runs.find(x=>x.id===row.payroll_run_id)
        const month=String(run?.payroll_month||today()).slice(0,7).replace('-','')
        const code=String(contractor?.contractor_code||row.contractor_id.slice(0,6)).replace(/[^a-zA-Z0-9]/g,'').slice(0,8).toUpperCase()
        const voucherNumber='PV-'+month+'-'+code+'-'+row.id.slice(0,4).toUpperCase()
        const {error:voucherError}=await supabase.from('payment_vouchers').insert({
          organisation_id:workspace.id,settlement_id:row.id,voucher_number:voucherNumber,voucher_date:today(),
          contractor_id:row.contractor_id,amount:payable,status:'prepared',prepared_by:sessionUser.id,
          remarks:'Generated from approved contractor settlement'
        })
        if(voucherError)setError('Settlement approved, but payment voucher creation failed: '+voucherError.message)
        else setNotice('Settlement approved. Payment voucher '+voucherNumber+' generated.')
      }else setNotice('Settlement approved. Excess contractor advance carried forward to '+nextMonth+'.')
      await refresh(workspace.id)
      return
    }
    if(current==='incentive_entries'||current==='attendance_day_overrides'){
      const patch={approval_status:'approved',approved_by:sessionUser.id,approved_at:now}
      const {error:e}=await supabase.from(current).update(patch).eq('id',row.id).eq('organisation_id',workspace.id)
      if(e)setError(e.message);else{setNotice('Record approved.');await refresh(workspace.id)}
    }
  }

  const markVoucherPaid=async(row:any)=>{
    if(!supabase||!workspace)return
    if(row.status!=='approved'){setError('Approve the payment voucher before marking it paid.');return}
    const paymentMode=window.prompt('Enter payment mode: cash, bank_transfer, cheque, UPI or other',row.payment_mode||'bank_transfer')
    if(!paymentMode)return
    const paymentReference=window.prompt('Enter payment reference / cheque number (optional)',row.payment_reference||'')||''
    const now=new Date().toISOString()
    const {error:e}=await supabase.from('payment_vouchers').update({status:'paid',payment_mode:paymentMode,payment_reference:paymentReference||null,paid_by:sessionUser.id,paid_at:now}).eq('id',row.id).eq('organisation_id',workspace.id)
    if(e){setError(e.message);return}
    await supabase.from('contractor_settlements').update({status:'paid'}).eq('id',row.settlement_id).eq('organisation_id',workspace.id)
    setNotice('Payment voucher marked as paid.')
    await refresh(workspace.id)
  }
  const printRecord=(row:any)=>{
    let title='',content=''
    if(current==='supplier_bills'){
      title='Supplier Bill'
      const supplier=records.suppliers.find(s=>s.id===row.supplier_id)
      const measurement=records.material_measurements.find(m=>m.id===row.measurement_id)
      content=`
        <div class="top"><h1>SVF EXPORTS</h1><p>RAW MATERIAL PURCHASE BILL</p></div>
        <div class="meta"><div><b>Bill Number</b><span>${escapeHtml(row.bill_number)}</span></div><div><b>Bill Date</b><span>${escapeHtml(fmtDate(row.bill_date))}</span></div><div><b>Supplier</b><span>${escapeHtml(supplier?.name||'—')}</span></div><div><b>Contact</b><span>${escapeHtml(supplier?.phone||'—')}</span></div><div><b>GSTIN</b><span>${escapeHtml(supplier?.gstin||'—')}</span></div></div>
        <table><thead><tr><th>Description</th><th>Measurement</th><th>Area (sq ft)</th><th>Rate / sq ft</th><th>Amount</th></tr></thead><tbody><tr><td>${escapeHtml(row.material_description||measurement?.material_description||'Raw material')}</td><td>${measurement?escapeHtml(measurement.height+' × '+measurement.width+' '+measurement.dimension_unit):'—'}</td><td>${measurement?Number(measurement.area_sqft||0).toFixed(2):'—'}</td><td>${measurement?escapeHtml(money(measurement.rate_per_sqft)):'—'}</td><td>${escapeHtml(money(row.subtotal))}</td></tr></tbody></table>
        <div class="totals"><p>Subtotal <b>${escapeHtml(money(row.subtotal))}</b></p><p>Tax <b>${escapeHtml(money(row.tax_amount))}</b></p><p>Other Charges <b>${escapeHtml(money(row.other_charges))}</b></p><p class="grand">Net Bill Amount <b>${escapeHtml(money(row.net_amount))}</b></p></div>
        <p class="remarks">Remarks: ${escapeHtml(row.remarks||'—')}</p><div class="sign">Prepared By ____________________ <span>Authorised Signature ____________________</span></div>`
    }else if(current==='payment_vouchers'){
      title='Contractor Payment Voucher'
      const contractor=records.contractors.find(x=>x.id===row.contractor_id)
      const settlement=records.contractor_settlements.find(x=>x.id===row.settlement_id)
      const run=records.payroll_runs.find(x=>x.id===settlement?.payroll_run_id)
      content=`
        <div class="top"><h1>SVF EXPORTS</h1><p>CONTRACTOR PAYMENT VOUCHER</p></div>
        <div class="meta"><div><b>Voucher Number</b><span>${escapeHtml(row.voucher_number)}</span></div><div><b>Voucher Date</b><span>${escapeHtml(fmtDate(row.voucher_date))}</span></div><div><b>Contractor</b><span>${escapeHtml(contractor?.name||'—')}</span></div><div><b>Payroll Month</b><span>${escapeHtml(fmtDate(run?.payroll_month))}</span></div><div><b>Payment Mode</b><span>${escapeHtml(row.payment_mode||'Not entered')}</span></div><div><b>Reference</b><span>${escapeHtml(row.payment_reference||'—')}</span></div></div>
        <table><thead><tr><th>Particulars</th><th>Amount</th></tr></thead><tbody><tr><td>Approved contractor settlement payable</td><td>${escapeHtml(money(row.amount))}</td></tr></tbody></table>
        <div class="totals"><p class="grand">Amount Payable <b>${escapeHtml(money(row.amount))}</b></p></div>
        <p class="remarks">Settlement ID: ${escapeHtml(row.settlement_id)}<br/>Remarks: ${escapeHtml(row.remarks||'—')}</p><div class="sign">Prepared By ____________________ <span>Approved By ____________________</span><br/><br/>Paid By ________________________ <span>Payment Date ____________________</span></div>`
    }else return
    const win=window.open('','_blank','width=900,height=720')
    if(!win){setError('Your browser blocked the print window. Allow pop-ups for this site and try again.');return}
    win.document.write(`<!doctype html><html><head><title>${escapeHtml(title)}</title><style>
      body{font-family:Arial,sans-serif;color:#16253b;margin:34px;font-size:12px}.top{text-align:center;border-bottom:2px solid #0b2848;padding-bottom:14px;margin-bottom:22px}.top h1{letter-spacing:2px;margin:0;font-size:20px}.top p{margin:6px 0 0;color:#0b978e;font-weight:bold;letter-spacing:1px}.meta{display:grid;grid-template-columns:1fr 1fr;gap:12px 24px;margin-bottom:24px}.meta div{display:grid;gap:4px}.meta b{font-size:10px;color:#748096;text-transform:uppercase}.meta span{font-size:12px}table{width:100%;border-collapse:collapse;margin:22px 0}th,td{padding:11px;border:1px solid #dce3eb;text-align:left}th{background:#f2f6fa;font-size:10px;text-transform:uppercase}.totals{width:330px;margin-left:auto}.totals p{display:flex;justify-content:space-between;border-bottom:1px solid #e6ebf1;padding:8px 0;margin:0}.totals .grand{font-size:15px;border-top:2px solid #0b2848;margin-top:7px;padding-top:12px}.remarks{margin-top:28px;line-height:1.8}.sign{margin-top:65px;line-height:2.2}.sign span{float:right}.print{margin-top:24px}@media print{.print{display:none}body{margin:18mm}}
    </style></head><body>${content}<button class="print" onclick="window.print()">Print / Save as PDF</button></body></html>`)
    win.document.close();win.focus()
  }
  const exportCsv=()=>{
    const headers=config.columns.map(c=>c.label)
    const values=filtered.map(row=>config.columns.map(c=>{
      let v=row[c.key]
      if(c.key.endsWith('_id'))v=referenceLabel(current,c.key,v)
      else if(['basic_salary','amount','net_amount','cost','total_net','net_pay','settlement_balance'].includes(c.key))v=Number(v||0)
      return '"'+String(v??'').replaceAll('"','""')+'"'
    }))
    const csv=[headers.map(h=>'"'+h+'"').join(','),...values.map(v=>v.join(','))].join('\n')
    const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8;'}))
    const a=document.createElement('a');a.href=url;a.download=(current+'-'+today()+'.csv');a.click();URL.revokeObjectURL(url)
  }
  const exportReportCsv=()=>{
    const cols=reportTable==='attendance_punches'
      ? [{key:'employee_name',label:'Employee'},{key:'contractor_id',label:'Contractor'},{key:'attendance_date',label:'Date'},{key:'shift_name',label:'Shift'},{key:'punches',label:'Punches (24h)'},{key:'working_hours',label:'Working Hours'},{key:'late_minutes',label:'Late (min)'},{key:'early_departure_minutes',label:'Early Out (min)'},{key:'attendance_status',label:'Attendance Status'},{key:'payable_fraction',label:'Payable Fraction'},{key:'has_exception',label:'Incomplete Punch'}]
      : configs[reportTable].columns
    const csv=[cols.map(x=>'"'+x.label+'"').join(','),...reportRows.map(row=>cols.map(col=>{
      let value=row[col.key]
      if(col.key.endsWith('_id'))value=referenceLabel(reportTable,col.key,value)
      if(col.key==='has_exception')value=value?'Yes':'No'
      return '"'+String(value??'').replaceAll('"','""')+'"'
    }).join(','))].join('\n')
    const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8;'}))
    const a=document.createElement('a');a.href=url;a.download='svf-'+reportTable+'-report-'+today()+'.csv';a.click();URL.revokeObjectURL(url)
  }
  const cell=(row:any,key:string)=>{
    if(key==='actor_user_id')return row[key]?String(row[key]).slice(0,8):'—'
    if(key.endsWith('_id'))return referenceLabel(current,key,row[key])
    if(key==='is_active')return <span className={'status '+(row[key]?'on':'off')}>{row[key]?'Active':'Inactive'}</span>
    if(key==='employment_status')return <span className={'status '+(row[key]==='active'?'on':'off')}>{row[key]}</span>
    if(key==='status'||key==='approval_status'||key==='attendance_status')return <span className={'status '+(['approved','paid','confirmed','returned','present','holiday','weekly_off'].includes(row[key])?'on':'off')}>{String(row[key]||'—').replaceAll('_',' ')}</span>
    if(key==='face_registration_status'||key==='maintenance_status')return <span className={'status '+(row[key]==='registered'||row[key]==='active'?'on':'off')}>{String(row[key]||'—').replaceAll('_',' ')}</span>
    if(key==='shift_sequence')return Array.isArray(row[key])?row[key].map((id:string)=>records.shifts.find(s=>s.id===id)?.shift_name||id.slice(0,6)).join(' → '):'—'
    if(key==='is_paid_leave')return row[key]?'Yes':'No'
    if(key==='has_exception')return row[key]?<span className="status off">Review</span>:<span className="status on">OK</span>
    if(['basic_salary','amount','net_amount','total_gross','total_deductions','total_net','basic_amount','overtime_amount','incentive_amount','advance_deduction','net_pay','settlement_balance','closing_advance','payable_amount','opening_advance','new_advances','net_employee_payroll','cost','rate_per_sqft'].includes(key))return money(row[key])
    if(['date_of_joining','exit_date','advance_date','effective_from','effective_to','payroll_month','measurement_date','bill_date','service_date','next_due_date','attendance_date','voucher_date','effective_date'].includes(key))return fmtDate(row[key])
    if(['punched_at','outgoing_at','incoming_at','weighed_at','created_at'].includes(key))return fmtDateTime(row[key])
    if(key==='variance')return (Number(row.actual_weight_kg)-Number(row.expected_weight_kg)).toFixed(2)
    if(key==='working_hours')return Number(row[key]||0).toFixed(2)+' hrs'
    if(key==='working_minutes'||key==='actual_work_minutes'||key==='late_minutes'||key==='early_departure_minutes')return Math.round(Number(row[key]||0))+' min'
    if(key==='payable_fraction')return Number(row[key]||0).toFixed(2)
    if(key==='crosses_midnight')return row[key]?'Yes':'No'
    if(key==='current_reading'||key==='reading_at_service'||key==='next_due_reading')return row[key]??'—'
    if(key==='old_values'||key==='new_values')return row[key]?JSON.stringify(row[key]).slice(0,500):'—'
    if(key==='actor_user_id')return row[key]?String(row[key]).slice(0,8):'—'
    if(key==='area_sqft')return Number(row[key]||0).toFixed(2)
    return row[key]??'—'
  }

  if(checking)return <div className="loading-screen"><div className="loader"/><p>Opening SVF Exports...</p></div>
  if(!isSupabaseConfigured)return <div className="loading-screen"><div className="login-card"><ShieldCheck size={34}/><h2>Supabase configuration missing</h2><p>Set the Supabase project URL and publishable key in Render.</p></div></div>
  if(!sessionUser&&!demoMode)return <div className="auth-page"><div className="auth-art"><div className="brand-mark"><HardDrive size={24}/></div><div><span className="eyebrow">BUSINESS MANAGEMENT SYSTEM</span><h1>Run your operations<br/>with clarity.</h1><p>One workspace for workforce, loads, materials and vehicle operations.</p></div><div className="auth-bottom">SVF EXPORTS <span>•</span> POLLACHI</div></div><form className="login-card" onSubmit={signIn}><div className="brand-small"><span className="brand-mark"><HardDrive size={20}/></span><span>SVF Exports</span></div><h2>Welcome back</h2><p className="muted">Sign in to access your live company workspace.</p><label>Email address<input type="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="name@company.com" required autoComplete="username"/></label><label>Password<input type="password" value={password} onChange={e=>setPassword(e.target.value)} placeholder="Enter your password" required autoComplete="current-password"/></label>{error&&<div className="alert">{error}</div>}<button className="primary full" disabled={authBusy}>{authBusy?'Signing in...':'Sign in'} <ArrowUpRight size={17}/></button><button type="button" className="secondary full" onClick={()=>{setDemoMode(true);setError('')}}>Back to demo preview</button><p className="login-foot"><ShieldCheck size={14}/> Secure access to SVF Exports</p></form></div>

  return <div className="app-shell">
    <aside className={'sidebar '+(mobileNav?'show':'')}>
      <div className="side-brand"><span className="brand-mark"><HardDrive size={21}/></span><div><strong>SVF EXPORTS</strong><small>MANAGEMENT SYSTEM</small></div><button className="icon-btn mobile-close" onClick={()=>setMobileNav(false)}><X size={18}/></button></div>
      <div className="workspace-label">WORKSPACE</div>
      <div className="org-switch"><span className="org-avatar">S</span><span><b>{workspace?.name||'SVF Exports'}</b><small>{workspace?.role||(demoMode?'Demo preview':'User')}</small></span><ChevronDown size={15}/></div>
      <nav>{navGroups.map(group=><div className="nav-group" key={group.name}><div className="menu-label">{group.name.toUpperCase()}</div>{group.items.map(item=>{const Icon=item.icon;return <button key={item.key} className={'nav-item '+(active===item.key?'selected':'')} onClick={()=>{setActive(item.key);setSearch('');setMobileNav(false);setError('')}}><Icon size={17}/><span>{item.label}</span>{item.key==='dashboard'&&<span className="nav-dot"/>}</button>})}</div>)}</nav>
      <div className="sidebar-bottom"><div className="help-card"><CircleHelp size={17}/><div><b>Need assistance?</b><small>Contact your system administrator.</small></div></div><div className="profile"><span className="profile-avatar">{(sessionUser?.email||'D').slice(0,1).toUpperCase()}</span><div><b>{sessionUser?.email||'Demo Preview'}</b><small>{workspace?.role||(demoMode?'Sample data':'Account')}</small></div>{sessionUser&&<button className="icon-btn" title="Sign out" onClick={signOut}><LogOut size={17}/></button>}</div></div>
    </aside>
    {mobileNav&&<button className="scrim" onClick={()=>setMobileNav(false)} aria-label="Close navigation"/>}
    <main className="main-area">
      <header className="topbar"><button className="icon-btn mobile-menu" onClick={()=>setMobileNav(true)}><Menu size={20}/></button><div className="crumb">SVF Exports <span>/</span> {config?.title||'Overview'}</div><div className="top-right"><span className="live-indicator"><i/> {demoMode?'Demo preview':'System connected'}</span>{!sessionUser&&<button className="secondary admin-login" onClick={()=>{setDemoMode(false);setError('')}}>Admin login</button>}<div className="top-avatar">{(sessionUser?.email||'D').slice(0,1).toUpperCase()}</div></div></header>
      <div className="page-content">
        {demoMode&&<div className="demo-banner"><ShieldCheck size={16}/><span><b>DEMO MODE</b> Sample data only. Sign in with the admin account to use all modules with real company records.</span></div>}
        {workspaceError&&<div className="alert">{workspaceError}</div>}
        {error&&<div className="alert dismiss"><span>{error}</span><button onClick={()=>setError('')}><X size={15}/></button></div>}
        {notice&&<div className="notice dismiss"><Check size={16}/>{notice}<button onClick={()=>setNotice('')}><X size={15}/></button></div>}
        {active==='dashboard'?<Dashboard records={records} setActive={setActive}/>:active==='reports'?<>
          <div className="page-heading"><div><span className="eyebrow">REPORTING</span><h1>Reports & Statements</h1><p>Filter attendance, payroll, advances, load operations, materials and maintenance by date and business records.</p></div></div>
          <div className="report-filters">
            <label>Report<select value={reportTable} onChange={e=>setReportTable(e.target.value as TableName)}>{tableNames.filter(t=>!['org_payroll_settings','vehicle_maintenance_settings','shift_rotation_rules','devices'].includes(t)).map(t=><option key={t} value={t}>{configs[t].title}</option>)}</select></label>
            <label>From<input type="date" value={reportStart} onChange={e=>setReportStart(e.target.value)}/></label>
            <label>To<input type="date" value={reportEnd} onChange={e=>setReportEnd(e.target.value)}/></label>
            <label>Contractor<select value={reportContractor} onChange={e=>setReportContractor(e.target.value)}><option value="">All contractors</option>{records.contractors.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
            <label>Employee<select value={reportEmployee} onChange={e=>setReportEmployee(e.target.value)}><option value="">All employees</option>{records.employees.map(x=><option key={x.id} value={x.id}>{x.full_name}</option>)}</select></label>
            <button className="secondary report-export" onClick={exportReportCsv}><FileDown size={15}/> Export CSV</button>
          </div>
          {reportTable==='attendance_punches'&&<div className="module-note"><Clock3 size={17}/> Working time is calculated from valid IN/OUT pairs. Unmatched punches are flagged. Overnight OUT punches are paired with the preceding IN punch.</div>}
          <div className="table-card"><div className="table-wrap"><table><thead><tr>{(reportTable==='attendance_punches'?[{key:'employee_name',label:'Employee'},{key:'contractor_id',label:'Contractor'},{key:'attendance_date',label:'Date'},{key:'shift_name',label:'Shift'},{key:'punches',label:'Punches (24h)'},{key:'working_hours',label:'Working Hours'},{key:'late_minutes',label:'Late (min)'},{key:'early_departure_minutes',label:'Early Out (min)'},{key:'attendance_status',label:'Status'},{key:'payable_fraction',label:'Payable Fraction'},{key:'has_exception',label:'Punch Exception'}]:configs[reportTable].columns).map(col=><th key={col.key}>{col.label}</th>)}</tr></thead><tbody>{reportRows.length===0?<tr><td colSpan={reportTable==='attendance_punches'?11:configs[reportTable].columns.length} className="empty"><b>No records for the selected filters</b><small>Change the date range or remove a contractor/employee filter.</small></td></tr>:reportRows.map((row:any)=><tr key={row.id}>{(reportTable==='attendance_punches'?[{key:'employee_name',label:'Employee'},{key:'contractor_id',label:'Contractor'},{key:'attendance_date',label:'Date'},{key:'shift_name',label:'Shift'},{key:'punches',label:'Punches (24h)'},{key:'working_hours',label:'Working Hours'},{key:'late_minutes',label:'Late (min)'},{key:'early_departure_minutes',label:'Early Out (min)'},{key:'attendance_status',label:'Status'},{key:'payable_fraction',label:'Payable Fraction'},{key:'has_exception',label:'Punch Exception'}]:configs[reportTable].columns).map(col=><td key={col.key}>{cell(row,col.key)}</td>)}</tr>)}</tbody></table></div><div className="table-footer"><span>{reportRows.length} report rows</span><span>SVF Exports • {configs[reportTable].title}</span></div></div>
        </>:config?<>
          <div className="page-heading"><div><span className="eyebrow">{config.group.toUpperCase()}</span><h1>{config.title}</h1><p>{config.subtitle}</p></div>{!demoMode&&<div className="page-actions">
            {current==='payroll_runs'&&<button className="secondary" onClick={generatePayroll}><Calculator size={16}/> Generate from Attendance</button>}
            {current==='contractor_settlements'&&<button className="secondary" onClick={createSettlements}><Wallet size={16}/> Create from Latest Payroll</button>}
            {current==='org_payroll_settings'||current==='vehicle_maintenance_settings'?<button className="primary" onClick={()=>showModal(rows[0])}><Settings size={16}/> Configure Settings</button>:!['contractor_settlements','payment_vouchers','employee_contractor_transfers','audit_logs'].includes(current)&&<button className="primary" onClick={()=>showModal()}><Plus size={17}/> Add {config.singular}</button>}
          </div>}</div>
          {current==='attendance_punches'&&<div className="module-note"><ScanFace size={17}/> Web attendance entry is manual/admin-approved. Camera face verification and offline Android kiosk sync are separate development work.</div>}
          {current==='outgoing_loads'&&<div className="module-note"><Truck size={17}/> Driver records can be selected here. Face scanning from the shared Android device is not yet connected.</div>}
          {current==='incoming_loads'&&<div className="module-note">You can link an incoming entry to an outgoing load or record it independently.</div>}
          {current==='contractor_advances'&&<div className="module-note">Record contractor advances only. Weekly contractor payments are excluded from this register.</div>}
          {current==='contractor_settlements'&&<div className="module-note">Positive balance is carried forward as contractor advance. Negative balance indicates contractor payment due after approval.</div>}
          {current==='material_measurements'&&<div className="module-note">Area = height × width for feet, or (height × width) ÷ 144 for inches. Amount = area × rate per sq ft.</div>}
          {current==='payroll_items'&&<div className="module-note">Net pay = basic + overtime + incentives + other earnings − advance deduction − other deductions. Payroll detail rows are generated from approved attendance and can be reviewed while the payroll run is still a draft.</div>}
          {current==='payroll_runs'&&<div className="module-note">Configure the payroll divisor, standard daily hours, half-day threshold and overtime multiplier before generating payroll. The payroll run is locked after approval.</div>}
          {current==='attendance_day_overrides'&&<div className="module-note">Use this register for approved leave, weekly offs, holidays and attendance status corrections. Set the payable fraction explicitly according to SVF Exports policy.</div>}
          {current==='shift_rotation_rules'&&<div className="module-note">A rotation rule contains the ordered shift sequence. Assign it to employees through Shift Assignments. Rotation rules do not change historical assignments.</div>}
          {current==='org_payroll_settings'&&<div className="module-note">The requirement documents leave salary proration and overtime rates for client policy confirmation. Enter the approved company values here before generating operational payroll.</div>}
          {current==='payment_vouchers'&&<div className="module-note">Vouchers are created automatically when an approved contractor settlement has a negative balance. Mark the voucher paid only after the actual payment is completed.</div>}
          {current==='vehicle_services'&&<div className="module-note">Upcoming and overdue service reminders are shown using the next due date, the vehicle's current reading and the reminder lead time in settings.</div>}
          <div className="toolbar"><div className="search-box"><Search size={17}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder={'Search '+config.title.toLowerCase()+'...'}/>{search&&<button onClick={()=>setSearch('')}><X size={14}/></button>}</div><div className="toolbar-meta"><span>{demoMode?'Sample records · View only':filtered.length+' records'}</span>{!demoMode&&<><button className="secondary" onClick={()=>workspace&&refresh(workspace.id)}><RefreshCw size={14}/> Refresh</button><button className="secondary" onClick={exportCsv}><FileDown size={14}/> Export CSV</button></>}</div></div>
          <div className="table-card"><div className="table-wrap"><table><thead><tr>{config.columns.map(c=><th key={c.key}>{c.label}</th>)}{!demoMode&&<th className="action-col">Actions</th>}</tr></thead><tbody>{loading?<tr><td colSpan={config.columns.length+(demoMode?0:1)} className="empty">Loading records...</td></tr>:filtered.length===0?<tr><td colSpan={config.columns.length+(demoMode?0:1)} className="empty"><span className="empty-icon"><Search size={21}/></span><b>No {config.title.toLowerCase()} found</b><small>{demoMode?'No sample records are available.':'Add your first '+config.singular.toLowerCase()+' record to begin.'}</small>{!demoMode&&!['employee_contractor_transfers','audit_logs'].includes(current)&&<button className="primary small" onClick={()=>showModal()}><Plus size={15}/> Add {config.singular}</button>}</td></tr>:filtered.map(row=><tr key={row.id}>{config.columns.map(c=><td key={c.key}>{cell(row,c.key)}</td>)}{!demoMode&&<td><div className="row-actions">{!(['contractor_settlements','payment_vouchers','employee_contractor_transfers','audit_logs'].includes(current)||((current==='payroll_runs')&&['approved','paid','cancelled'].includes(row.status)))&&<button className="icon-btn edit-btn" title="Edit" onClick={()=>showModal(row)}><Pencil size={15}/></button>}{(['contractor_settlements','payroll_runs','incentive_entries','attendance_day_overrides','payment_vouchers'].includes(current))&&((current==='contractor_settlements'&&row.status==='pending_approval')||(current==='payroll_runs'&&['draft','review'].includes(row.status))||(['incentive_entries','attendance_day_overrides'].includes(current)&&row.approval_status==='pending')||(current==='payment_vouchers'&&row.status==='prepared'))&&<button className="text-action activate" onClick={()=>approveRecord(row)}>Approve</button>}{current==='payment_vouchers'&&row.status==='approved'&&<button className="text-action activate" onClick={()=>markVoucherPaid(row)}>Mark Paid</button>}{['payment_vouchers','supplier_bills'].includes(current)&&<button className="text-action activate" onClick={()=>printRecord(row)}>Print</button>}{['contractors','drivers','vehicles','employees','shifts','devices'].includes(current)&&<button className={'text-action '+((row.is_active===false||row.employment_status==='inactive')?'activate':'deactivate')} onClick={()=>toggleStatus(row)}>{(row.is_active===false||row.employment_status==='inactive')?'Activate':'Deactivate'}</button>}</div></td>}</tr>)}</tbody></table></div><div className="table-footer"><span>Showing {filtered.length} of {rows.length} records</span><span>{demoMode?'Sample data only':'SVF Exports • Live data'}</span></div></div>
        </>:null}
      </div>
      <footer className="footer"><span>© {new Date().getFullYear()} SVF Exports</span><span>Management System <i>•</i> Version 0.5</span></footer>
    </main>
    {modal&&config&&<div className="modal-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)setModal(false)}}><form className="modal" onSubmit={save}><div className="modal-head"><div><span className="eyebrow">{editing?'UPDATE RECORD':'NEW MASTER RECORD'}</span><h2>{editing?'Edit':'Add'} {config.singular}</h2></div><button type="button" className="icon-btn" onClick={()=>setModal(false)}><X size={19}/></button></div><div className="form-grid">{config.fields.map(f=>{const options=f.ref?referenceOptions(f.ref,f.refLabel||'name'):f.options;return <label key={f.name} className={['address','description','remarks','payment_reference'].includes(f.name)?'span-2':''}>{f.label}{f.type==='select'?<select required={f.required} value={form[f.name]??''} onChange={e=>setForm({...form,[f.name]:e.target.value})}><option value="">Select {f.label.toLowerCase()}</option>{options?.map(o=><option key={o.value} value={o.value}>{o.label}</option>)}</select>:<input type={f.type||'text'} required={f.required} min={f.type==='number'?0:undefined} step={f.type==='number'?'0.01':undefined} placeholder={f.placeholder||''} value={form[f.name]??''} onChange={e=>setForm({...form,[f.name]:e.target.value})}/>}</label>})}</div>
      {current==='material_measurements'&&<div className="calc-preview"><span>Calculated area</span><b>{((Number(form.height||0)*Number(form.width||0))/(form.dimension_unit==='in'?144:1)).toFixed(2)} sq ft</b><span>Estimated amount</span><b>{money((Number(form.height||0)*Number(form.width||0))/(form.dimension_unit==='in'?144:1)*Number(form.rate_per_sqft||0))}</b></div>}
      {current==='supplier_bills'&&<div className="calc-preview"><span>Net bill amount</span><b>{money(Number(form.subtotal||0)+Number(form.tax_amount||0)+Number(form.other_charges||0))}</b></div>}
      {current==='payroll_items'&&<div className="calc-preview"><span>Calculated net pay</span><b>{money(Number(form.basic_amount||0)+Number(form.overtime_amount||0)+Number(form.incentive_amount||0)+Number(form.other_earnings||0)-Number(form.advance_deduction||0)-Number(form.other_deductions||0))}</b></div>}
      {current==='contractor_settlements'&&<div className="calc-preview"><span>Settlement balance</span><b>{money(Number(form.opening_advance||0)+Number(form.new_advances||0)-Number(form.net_employee_payroll||0))}</b></div>}
      {error&&<div className="alert">{error}</div>}<div className="modal-actions"><button type="button" className="secondary" onClick={()=>setModal(false)}>Cancel</button><button className="primary" disabled={saving}>{saving?'Saving...':<><Check size={16}/> Save {config.singular}</>}</button></div></form></div>}
  </div>
}

function Dashboard({records,setActive}:{records:Record<TableName,any[]>;setActive:(s:string)=>void}) {
  const reminderDays=Number(records.vehicle_maintenance_settings[0]?.remind_before_days??7)
  const baseDay=new Date(today()+'T00:00:00')
  const limitDay=new Date(baseDay);limitDay.setDate(limitDay.getDate()+reminderDays)
  const serviceReminders=records.vehicle_services.map(service=>{
    const vehicle=records.vehicles.find(v=>v.id===service.vehicle_id)
    const dueDate=service.next_due_date?String(service.next_due_date).slice(0,10):''
    const dateDue=dueDate?new Date(dueDate+'T00:00:00'):null
    const readingDue=service.next_due_reading!==null&&service.next_due_reading!==undefined&&vehicle
      ?Number(vehicle.current_reading||0)>=Number(service.next_due_reading):false
    const dateOverdue=Boolean(dateDue&&dateDue<baseDay)
    const withinDateReminder=Boolean(dateDue&&dateDue<=limitDay)
    const due=dateOverdue||withinDateReminder||readingDue
    if(!due)return null
    return {service,vehicle,overdue:dateOverdue||readingDue,readingDue}
  }).filter(Boolean).sort((a:any,b:any)=>{
    if(a.overdue!==b.overdue)return a.overdue?-1:1
    return String(a.service.next_due_date||'9999-12-31').localeCompare(String(b.service.next_due_date||'9999-12-31'))
  })
  const cards=[
    {label:'Total Employees',value:records.employees.length,icon:Users,sub:'Registered workforce',go:'employees'},
    {label:'Contractors',value:records.contractors.length,icon:Building2,sub:'Contractor accounts',go:'contractors'},
    {label:'Outgoing Loads',value:records.outgoing_loads.length,icon:Truck,sub:'Load register entries',go:'outgoing_loads'},
    {label:'Vehicles',value:records.vehicles.length,icon:CarFront,sub:'Fleet records',go:'vehicles'}
  ]
  const groups=[
    {title:'Attendance & Payroll',items:['attendance_punches','shifts','shift_assignments','employee_advances','contractor_advances','payroll_runs','payroll_items','contractor_settlements']},
    {title:'Materials & Operations',items:['material_measurements','supplier_bills','outgoing_loads','incoming_loads','coir_cakes','vehicle_services','devices']}
  ]
  return <><div className="page-heading"><div><span className="eyebrow">OVERVIEW</span><h1>Good to see you.</h1><p>Here is the current snapshot of your SVF Exports workspace.</p></div><span className="date-pill"><Clock3 size={15}/>{new Date().toLocaleDateString('en-IN',{day:'2-digit',month:'short',year:'numeric'})}</span></div><div className="stat-grid">{cards.map(c=>{const Icon=c.icon;return <button className="stat-card" key={c.label} onClick={()=>setActive(c.go)}><div className="stat-top"><span>{c.label}</span><i><Icon size={19}/></i></div><strong>{c.value.toLocaleString('en-IN')}</strong><small>{c.sub}</small><span className="stat-link">View records <ArrowUpRight size={14}/></span></button>})}</div><div className="dashboard-grid"><div className="panel"><div className="panel-head"><div><h3>Master data</h3><p>Quick access to core business records.</p></div><span className="panel-tag">LIVE</span></div><div className="quick-list">{['contractors','employees','drivers','suppliers','vehicles'].map(key=>{const c=configs[key as TableName],Icon=c.icon;return <button key={key} onClick={()=>setActive(key)}><span className="quick-icon"><Icon size={17}/></span><span><b>{c.title}</b><small>{records[key as TableName].length} records</small></span><ArrowUpRight size={16}/></button>})}</div></div><div className="panel operation-panel"><div className="panel-head"><div><h3>Operations modules</h3><p>Open a module to add or review records.</p></div></div>{groups.map(g=><div className="dash-module-group" key={g.title}><b>{g.title}</b><div className="dash-module-list">{g.items.map(key=>{const c=configs[key as TableName];return <button key={key} onClick={()=>setActive(key)}>{c.title}<span>{records[key as TableName].length}</span></button>})}</div></div>)}</div>
    <div className="panel maintenance-reminders"><div className="panel-head"><div><h3>Vehicle Service Reminders</h3><p>Due within {reminderDays} days or already overdue, including meter-based due items.</p></div><span className={'panel-tag '+(serviceReminders.length?'warning-tag':'')}>{serviceReminders.length} DUE</span></div>
      {serviceReminders.length===0?<div className="reminder-empty"><Check size={18}/> No upcoming or overdue service reminders.</div>:<div className="reminder-list">{serviceReminders.slice(0,8).map((item:any)=><button key={item.service.id} onClick={()=>setActive('vehicle_services')}><span className="reminder-icon"><Wrench size={16}/></span><span className="reminder-info"><b>{item.vehicle?.name||'Vehicle'} · {String(item.service.service_type||'service').replaceAll('_',' ')}</b><small>{item.service.next_due_date?'Due '+fmtDate(item.service.next_due_date):'Meter reading due'}{item.service.next_due_reading!==null&&item.service.next_due_reading!==undefined?' · Next reading '+Number(item.service.next_due_reading).toLocaleString('en-IN'):''}</small></span><span className={'status '+(item.overdue?'off':'on')}>{item.overdue?'Overdue':'Upcoming'}</span></button>)}</div>}
    </div></div></>
}
