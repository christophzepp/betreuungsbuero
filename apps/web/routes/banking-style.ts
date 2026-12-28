const css=`
:root{--canvas:#f3f6f7;--paper:#fff;--ink:#172e3b;--muted:#526772;--line:#cbd8dc;--link:#075f69;--control:#116354;--warning:#fff2db;--success:#def4ec;--focus:#bc650c}
@media(prefers-color-scheme:dark){:root{color-scheme:dark;--canvas:#142328;--paper:#1e3338;--ink:#e7f2ef;--muted:#bdd1cd;--line:#496563;--link:#8dd9dc;--control:#26756a;--warning:#573e20;--success:#244b42;--focus:#ffb664}}
*{box-sizing:border-box}body{margin:0;background:var(--canvas);color:var(--ink);font:16px/1.5 system-ui,sans-serif}
main{width:min(1140px,100%);margin:auto;padding:28px 32px 80px;overflow-wrap:anywhere}
header,.split,.rule,.inline{display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap}
header{color:var(--muted);font-size:.9rem}h1{font-size:clamp(1.7rem,4vw,2.4rem);line-height:1.14;letter-spacing:-.03em;margin:28px 0 16px}
h2{font-size:1.16rem;margin:20px 0 12px}a{color:var(--link);font-weight:600;text-underline-offset:.2em}
nav{display:flex;flex-wrap:wrap;gap:10px 18px;align-items:center}.tabs{gap:4px;border-bottom:1px solid var(--line);margin-bottom:20px}
.tabs a{padding:10px 14px;text-decoration:none;border-bottom:3px solid transparent;color:var(--muted)}
.tabs [aria-current],.tabs a:hover{color:var(--link);border-color:var(--link)}
article,.filters,.group,.metric{background:var(--paper);border:1px solid var(--line);border-radius:12px;padding:20px 22px;margin:12px 0}
input,button,select{font:inherit;border:1px solid var(--line);border-radius:7px;min-height:44px;background:var(--paper);color:inherit;padding:8px 10px;display:block;width:100%;margin-top:5px}
:focus-visible{outline:3px solid var(--focus);outline-offset:3px}input[type=checkbox]{width:21px;height:21px;min-height:0;margin:0}
label{font-size:.91rem;font-weight:600}.fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(158px,100%),1fr));gap:12px;align-items:end}.fields>*{min-width:0}
button,.primary{width:auto;padding:9px 16px;border:0;color:white;background:var(--control);font-weight:600;border-radius:7px;text-decoration:none;cursor:pointer}
button:hover,.primary:hover{filter:brightness(1.12)}.actions{margin-top:15px;font-size:.94rem}small{display:block;color:var(--muted);margin:4px 0;font-size:.9rem}
.metrics{display:grid;grid-template-columns:repeat(6,1fr);gap:10px}.metric{margin:0;padding:14px 12px;text-decoration:none;font-size:.9rem}
.metric strong{display:block;font-size:1.75rem;color:var(--ink);font-variant-numeric:tabular-nums}
.metric:hover,.metric.active{border-color:var(--link)}.metric.active{box-shadow:inset 0 -3px var(--link)}.balance{text-align:right;font-variant-numeric:tabular-nums}.balance strong{font-size:1.25rem}
.tag{display:inline-block;font-size:.8rem;background:var(--canvas);border-radius:6px;padding:2px 9px;margin-left:4px}
.warnings{padding:0;margin:12px 0;list-style:none;font-size:.94rem}.warnings li{margin:5px 0;display:grid;grid-template-columns:165px auto;gap:10px}
.warnings .risk,.warnings .status{padding:9px 10px;background:var(--warning);border-radius:8px;grid-template-columns:155px auto}.warnings b{color:var(--muted)}.good,.warn,[role=alert]{padding:10px 14px;border-radius:8px;background:var(--success)}
.warn,[role=alert]{background:var(--warning)}details{border-top:1px solid var(--line);margin-top:16px;padding-top:12px}
summary{cursor:pointer;color:var(--link);font-weight:600}details form{margin-top:10px}.rule{margin:8px 0}
@media(max-width:1020px){.metrics{grid-template-columns:repeat(auto-fit,minmax(130px,1fr))}}
@media(max-width:600px){main{padding:16px 14px 54px}article,.filters,.group,.metric{padding:14px}.balance{text-align:left}
 .tabs a{padding:7px 8px}.warnings li,.warnings .risk,.warnings .status{grid-template-columns:1fr;gap:0;margin:10px 0}.fields{grid-template-columns:1fr}
 .actions a{padding-block:7px}.metric{padding:9px 12px}.split>*{max-width:100%}input,select{font-size:16px}.metric strong{font-size:1.45rem}}
`;
export const loader=()=>new Response(css,{headers:{'Content-Type':'text/css; charset=utf-8','Cache-Control':'private, no-store'}});
