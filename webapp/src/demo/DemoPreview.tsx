import { useState } from 'react'

type Page = 'overview' | 'reports' | 'contracts' | 'supervisors' | 'analytics'
const nav: {id:Page;label:string}[] = [
  {id:'overview',label:'نمای کلی'},{id:'reports',label:'گزارش‌های روزانه'},
  {id:'contracts',label:'قراردادها'},{id:'supervisors',label:'ساختار نظارت'},{id:'analytics',label:'آمار و تحلیل'}
]
const reports = [
  ['۱۴۰۴/۱۰/۱۰','۴۰۲/الف','محور مشهد–چناران','علی رضایی','تأیید شده'],
  ['۱۴۰۴/۱۰/۰۹','۴۰۱/ب','محور نیشابور–سبزوار','مهدی کریمی','در انتظار بررسی'],
  ['۱۴۰۴/۱۰/۰۸','۳۹۸/ج','محور تربت‌حیدریه','رضا احمدی','نیازمند اصلاح'],
  ['۱۴۰۴/۱۰/۰۷','۴۰۲/الف','محور مشهد–چناران','علی رضایی','تأیید شده'],
]
const contracts = [
  ['۴۰۲/الف','بهسازی و روکش آسفالت محور مشهد–چناران','شرکت راه‌سازان شرق','۱۲٬۰۰۰','۷٬۸۵۰',65],
  ['۴۰۱/ب','بهسازی محور نیشابور–سبزوار','پیمانکاری توسعه راه','۸٬۵۰۰','۵٬۱۲۰',60],
  ['۳۹۸/ج','احداث راه دسترسی تربت‌حیدریه','شرکت عمران خراسان','۶٬۲۰۰','۴٬۹۰۰',79],
]
const panel='rounded-2xl border border-slate-200 bg-white p-5 shadow-sm'
export default function DemoPreview(){
 const [page,setPage]=useState<Page>('overview')
 const [menu,setMenu]=useState(false)
 const title=nav.find(x=>x.id===page)?.label
 return <div dir="rtl" lang="fa" className="min-h-screen bg-[#f3f6fb] text-slate-800">
  <div className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-center text-sm font-bold text-amber-900">محیط نمایشی Roaddep — تمام اطلاعات این نسخه ساختگی و صرفاً برای معرفی سامانه هستند.</div>
  <div className="flex min-h-[calc(100vh-40px)]">
   <aside className="hidden w-64 shrink-0 flex-col bg-[#142b4b] text-white lg:flex">
    <div className="border-b border-white/10 px-6 py-6"><b className="text-xl">سامانه نظارت</b><p className="mt-1 text-xs text-blue-200">مدیریت گزارش‌های روزانه</p></div>
    <p className="px-5 pb-2 pt-7 text-xs font-bold text-blue-200">منوی اصلی</p>
    <nav className="space-y-1 px-3">{nav.map(n=><button key={n.id} onClick={()=>setPage(n.id)} className={`w-full rounded-xl px-3 py-3 text-right text-sm font-semibold ${page===n.id?'bg-[#284b7d] text-white':'text-blue-100 hover:bg-white/10'}`}>{n.label}</button>)}</nav>
    <p className="mt-auto border-t border-white/10 px-5 py-4 text-xs text-blue-200">نسخه نمایشی</p>
   </aside>
   <main className="min-w-0 flex-1">
    <header className="sticky top-0 z-10 flex min-h-[68px] items-center justify-between border-b border-slate-200 bg-white/95 px-4 backdrop-blur sm:px-7">
     <div className="flex items-center gap-3"><button className="rounded-lg border px-3 py-2 lg:hidden" onClick={()=>setMenu(!menu)}>☰</button><span className="text-sm text-slate-400">سامانه نظارت /</span><b>{title}</b></div>
     <span className="rounded-full bg-blue-50 px-3 py-2 text-xs font-bold text-blue-800">مشاهده عمومی</span>
    </header>
    {menu&&<nav className="grid grid-cols-2 gap-2 bg-[#142b4b] p-3 text-white lg:hidden">{nav.map(n=><button key={n.id} onClick={()=>{setPage(n.id);setMenu(false)}} className="rounded-lg p-3 text-right">{n.label}</button>)}</nav>}
    <div className="mx-auto max-w-[1450px] space-y-5 p-4 sm:p-7">
     <section className="rounded-2xl bg-gradient-to-l from-[#102747] to-[#24548b] p-7 text-white shadow-lg"><p className="text-xs font-bold text-blue-200">ROADDEP / سامانه جامع نظارت کارگاهی</p><h1 className="mt-3 text-2xl font-black sm:text-3xl">{page==='overview'?'پایش روزانه گزارش‌ها و وضعیت پروژه‌ها':title}</h1><p className="mt-2 text-sm leading-7 text-blue-100">نمای یکپارچه برای ثبت، بررسی و پایش گزارش‌های روزانه پروژه‌ها، مدیریت قراردادها و مشاهده عملکرد ناظران.</p></section>
     {page==='overview'&&<>
      <section className="grid grid-cols-2 gap-3 xl:grid-cols-4">{[['کل گزارش‌ها','۲۴۸','گزارش ثبت‌شده'],['تأیید شده','۱۹۶','۷۹٪ از کل گزارش‌ها'],['در انتظار بررسی','۳۲','نیازمند اقدام'],['نیازمند اصلاح','۲۰','بازگشت برای اصلاح']].map((x,i)=><article className={panel} key={x[0]}><p className="text-sm font-semibold text-slate-500">{x[0]}</p><b className="mt-2 block text-3xl">{x[1]}</b><p className="mt-2 text-xs text-slate-400">{x[2]}</p><div className="mt-4 h-1.5 rounded-full bg-slate-100"><div className="h-full rounded-full bg-blue-600" style={{width:[100,79,13,8][i]+'%'}}/></div></article>)}</section>
      <div className="grid gap-5 xl:grid-cols-[1.5fr_1fr]"><section className={panel}><div className="flex justify-between"><h2 className="font-extrabold">آخرین گزارش‌های ثبت‌شده</h2><button className="text-sm font-bold text-blue-700" onClick={()=>setPage('reports')}>مشاهده همه</button></div><ReportTable rows={reports.slice(0,3)}/></section><section className={panel}><h2 className="font-extrabold">وضعیت گزارش‌ها</h2><div className="my-6 flex justify-center"><div className="grid size-36 place-items-center rounded-full" style={{background:'conic-gradient(#159875 0 79%,#d99a25 79% 92%,#c84d50 92% 100%)'}}><div className="grid size-28 place-content-center rounded-full bg-white text-center"><b className="text-3xl">۲۴۸</b><small className="text-slate-400">کل گزارش‌ها</small></div></div></div><Legend/></section></div>
     </>}
     {page==='reports'&&<section className={panel}><h2 className="font-extrabold">فهرست گزارش‌های روزانه</h2><ReportTable rows={reports}/></section>}
     {page==='contracts'&&<section className={panel}><h2 className="mb-4 font-extrabold">قراردادهای فعال</h2><div className="space-y-3">{contracts.map(c=><article key={c[0]} className="rounded-xl border border-slate-200 p-4"><b>{c[0]} — {c[1]}</b><p className="mt-2 text-sm text-slate-500">پیمانکار: {c[2]} · تناژ کل: {c[3]} تن · مصرف‌شده: {c[4]} تن</p><div className="mt-3 h-2 rounded-full bg-slate-100"><div className="h-full rounded-full bg-blue-600" style={{width:c[5]+'%'}}/></div></article>)}</div></section>}
     {page==='supervisors'&&<section className={panel}><h2 className="mb-5 font-extrabold">ساختار نظارت پروژه‌ها</h2><div className="mx-auto max-w-2xl space-y-4 text-center"><div className="rounded-xl border-2 border-blue-200 bg-blue-50 p-4"><b>مدیریت و نظارت عالی</b><p className="text-sm text-slate-500">۲ ناظر عالی فعال</p></div><div className="grid gap-3 sm:grid-cols-2">{[['مهندس مهدی کریمی','۳ ناظر مقیم','۶ قرارداد'],['مهندس رضا احمدی','۴ ناظر مقیم','۸ قرارداد']].map(x=><div key={x[0]} className="rounded-xl border p-4"><b>{x[0]}</b><p className="mt-2 text-sm text-slate-500">{x[1]}</p><p className="text-xs text-slate-400">{x[2]} تحت نظارت</p></div>)}</div></div></section>}
     {page==='analytics'&&<div className="grid gap-5 lg:grid-cols-2"><section className={panel}><h2 className="font-extrabold">مصرف آسفالت قراردادها</h2><div className="mt-5 space-y-5">{contracts.map(c=><div key={c[0]}><div className="mb-2 flex justify-between text-sm"><b>{c[0]}</b><span>{c[5]}٪ مصرف</span></div><div className="h-3 rounded-full bg-slate-100"><div className="h-full rounded-full bg-blue-600" style={{width:c[5]+'%'}}/></div></div>)}</div></section><section className={panel}><h2 className="font-extrabold">خلاصه عملکرد پروژه‌ها</h2><div className="mt-6 grid grid-cols-2 gap-3">{[['تناژ کل قراردادها','۲۶٬۷۰۰ تن'],['تناژ مصرف‌شده','۱۷٬۸۷۰ تن'],['قراردادهای فعال','۳'],['میانگین مصرف','۶۷٪']].map(x=><div key={x[0]} className="rounded-xl bg-blue-50 p-4"><p className="text-sm text-blue-700">{x[0]}</p><b className="mt-2 block text-2xl text-blue-950">{x[1]}</b></div>)}</div></section></div>}
     <footer className="pb-3 text-center text-xs text-slate-400">Roaddep · نسخه نمایشی · بدون اتصال به سرور و اطلاعات واقعی</footer>
    </div>
   </main>
  </div>
 </div>
}
function Legend(){return <div className="space-y-3 text-sm">{[['#159875','تأیید شده','۱۹۶'],['#d99a25','در انتظار بررسی','۳۲'],['#c84d50','نیازمند اصلاح','۲۰']].map(x=><div key={x[1]} className="flex items-center gap-2"><i className="size-2.5 rounded-full" style={{background:x[0]}}/><span className="flex-1">{x[1]}</span><b>{x[2]}</b></div>)}</div>}
function ReportTable({rows}:{rows:string[][]}){return <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[620px] text-right text-sm"><thead className="bg-slate-50 text-slate-500"><tr>{['تاریخ','قرارداد','محور','ناظر مقیم','وضعیت'].map(x=><th key={x} className="px-3 py-3">{x}</th>)}</tr></thead><tbody>{rows.map(r=><tr key={r[0]} className="border-b border-slate-100">{r.map((x,i)=><td key={i} className="px-3 py-3">{i===4?<span className={`rounded-full px-2 py-1 text-xs font-bold ${x==='تأیید شده'?'bg-emerald-50 text-emerald-700':x==='در انتظار بررسی'?'bg-amber-50 text-amber-700':'bg-red-50 text-red-700'}`}>{x}</span>:x}</td>)}</tr>)}</tbody></table></div>}
