export const fintsStyle = `
.fints{overflow-wrap:anywhere;font-variant-numeric:tabular-nums}
.fints h2{font-size:1.28rem;margin:0 0 .45rem}
.fints h3{margin:.5rem 0}
.fints p{margin-block:.65rem}
.fints .account{background:#153952;color:#fff;padding:1.15rem 1.4rem;border-radius:.65rem;margin-bottom:1.3rem}
.fints .account small{color:#d5e7f2}
.fints .account strong{font-size:1.28rem;letter-spacing:.04em}
.fints nav{gap:4px 1.1rem;margin-block:1.15rem}
.fints nav a{padding:.65rem .15rem;text-decoration:none}
.fints nav a:hover,.fints nav [aria-current]{text-decoration:underline;text-underline-offset:.48rem;text-decoration-thickness:3px}
.fints nav [aria-current]{font-weight:680}
.fints .parts{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,15rem),1fr));gap:0 1rem}
.fints .parts>*{min-width:0}
.fints fieldset{border:0;border-top:1px solid #879baa;padding:0;min-width:0;margin:1.1rem 0 .4rem}
.fints legend{padding:0 .65rem 0 0;font-weight:650}
.fints input{margin-top:.25rem}
.fints button{background:#106257;color:#fff;border:1px solid #106257;border-radius:.45rem;cursor:pointer}
.fints button:hover{background:#154c44}
.fints button.danger{background:#982e2b;border-color:#982e2b}
.fints button.secondary{background:transparent;color:inherit;border-color:currentColor}
.fints summary{font-weight:650;cursor:pointer;margin-block:.6rem;padding:.45rem 0}
.fints .review{white-space:pre-wrap;border-left:4px solid #319789;padding:.7rem 1rem}
.fints img{display:block;max-width:100%;height:auto;margin:.9rem auto;background:white}
.fints .optical:not([open]) img{display:none}
.fints .optical .check{display:inline-flex;margin:5px 16px 5px 0}
.fints .optical input[type=radio]{display:inline-block;width:20px;min-height:20px}
.fints .optical img{width:240px;image-rendering:pixelated}
.fints .optical fieldset:has([value="160"]:checked) img{width:160px}
.fints .optical fieldset:has([value="200"]:checked) img{width:200px}
.fints .optical fieldset:has([value="280"]:checked) img{width:280px}
.fints .optical fieldset:has([value="320"]:checked) img{width:320px}
.fints .amount{font-weight:680;font-size:1.25rem}
.fints ol{list-style:none;padding:0}
.fints li{border-top:1px solid #879baa;margin:0;padding:1rem 0}
.fints li div{display:flex;flex-wrap:wrap;justify-content:space-between;gap:.25rem 1rem;align-items:baseline}
.fints :focus-visible{outline:3px solid #c88116;outline-offset:3px}
.fints .cancel{border:0;padding:0;margin:0;background:transparent}
.fints .check{display:flex;align-items:center;gap:.6rem}
.fints input[type=checkbox]{flex-shrink:0;height:20px;min-height:0;width:20px}
@media(max-width:500px){.fints button{width:100%;margin-right:0}.fints nav{gap:.15rem .8rem}.fints .account{padding:1rem}.fints .account strong{font-size:1rem}}
`;
