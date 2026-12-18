// Apex Pro looks (DECISIONS: Looks): the premium avatar decorations and profile banners, drawn in code.
// Source of truth for the Pro set; scripts/looks/build-looks.mjs turns it into src/features/looks/art/*.generated.*.
// Everything here is deterministic (seeded rnd), so a rebuild without changes gives the same output.
const r1 = n => Math.round(n * 10) / 10;
let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

/* ------------------------------------------------------------------ CSS */
const css = `
.pp{background:#09090b;color:#f4f4f2;font-family:Manrope,system-ui,sans-serif}
.pp *{box-sizing:border-box}
/* avatar stage: 180 x 180, avatar 100 px in the middle */
.st{position:relative;width:180px;height:180px;flex:none}
.stw{position:relative;flex:none}
.stw>.st{position:absolute;left:0;top:0;transform-origin:0 0}
.av{position:absolute;left:40px;top:40px;width:100px;height:100px;border-radius:50%;background:#2a2a30;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:40px;color:#f4f4f2;z-index:2}
.L{position:absolute;left:0;top:0;width:180px;height:180px;overflow:visible}
.bk{z-index:1}.fr{z-index:3}
.abs{position:absolute}
.sp{animation:sp var(--d,4s) linear infinite}.rv{animation-direction:reverse}
@keyframes sp{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}
.puff{position:absolute;width:40px;height:40px;margin:-20px 0 0 -20px;border-radius:50%;background:radial-gradient(circle,rgba(236,236,242,.9) 0,rgba(236,236,242,.4) 42%,rgba(236,236,242,0) 70%);opacity:var(--o,0);transform:scale(var(--s,1));animation:puff var(--d,3s) linear var(--dl,0s) infinite}
@keyframes puff{0%{transform:scale(.3);opacity:0}4%{opacity:.9}45%{transform:scale(1.8);opacity:0}100%{transform:scale(1.8);opacity:0}}
.flw{position:absolute;left:90px;top:90px;width:0;height:0}
.fl{position:absolute;transform-origin:50% 100%;animation:flick var(--d,.5s) cubic-bezier(.45,0,.55,1) var(--dl,0s) infinite alternate}
@keyframes flick{from{transform:scaleY(.8) scaleX(1.08)}to{transform:scaleY(1.14) scaleX(.9)}}
.ember{position:absolute;width:4px;height:4px;border-radius:50%;background:#ffb03a;box-shadow:0 0 6px 1px #ff7a00;opacity:0;animation:rise var(--d,1.8s) ease-out var(--dl,0s) infinite}
@keyframes rise{0%{transform:translate(0,0) scale(1);opacity:0}12%{opacity:1}100%{transform:translate(var(--rx,0px),var(--ry,-70px)) scale(.3);opacity:0}}
.pulse{animation:pulse var(--d,1.4s) cubic-bezier(.45,0,.55,1) var(--dl,0s) infinite alternate}
@keyframes pulse{from{opacity:var(--o1,.35)}to{opacity:1}}
.flash{animation:flash 1.1s linear var(--dl,0s) infinite}
@keyframes flash{0%,5%{opacity:1}7%,11%{opacity:.12}12%,18%{opacity:1}20%,100%{opacity:.12}}
.tw{opacity:0;animation:tw var(--d,2.4s) cubic-bezier(.45,0,.55,1) var(--dl,0s) infinite}
@keyframes tw{0%,100%{transform:scale(0) rotate(0deg);opacity:0}50%{transform:scale(1) rotate(45deg);opacity:1}}
.sweep{animation:sweep var(--d,3.6s) cubic-bezier(.45,0,.55,1) var(--dl,0s) infinite;transform:translateX(-200%) skewX(-20deg)}
@keyframes sweep{0%{transform:translateX(-200%) skewX(-20deg)}55%,100%{transform:translateX(420%) skewX(-20deg)}}
.bob{animation:bob var(--d,.9s) cubic-bezier(.45,0,.55,1) infinite}
@keyframes bob{0%,100%{transform:translateY(0)}50%{transform:translateY(var(--by,-1.5px))}}
.beam{transform-origin:50% 100%;animation:beam var(--d,3.2s) cubic-bezier(.45,0,.55,1) var(--dl,0s) infinite alternate}
@keyframes beam{from{transform:rotate(var(--a1,-30deg))}to{transform:rotate(var(--a2,-8deg))}}

/* banners: inner box always 390 x 220, scaled to fit */
.bn{position:relative;overflow:hidden;flex:none;border-radius:var(--br,0px)}
.bi{position:absolute;left:0;top:0;width:390px;height:220px;transform-origin:0 0;overflow:hidden}
.full{position:absolute;left:0;top:0;width:390px;height:220px}
.strip{position:absolute;top:0;left:0;width:780px;height:220px;animation:slide var(--d,3s) linear infinite}
@keyframes slide{from{transform:translateX(0)}to{transform:translateX(-390px)}}
.plane{position:absolute;left:-305px;width:1000px;height:420px;transform-origin:50% 0;transform:perspective(var(--pv,150px)) rotateX(var(--rx3,68deg));overflow:hidden}
.mv{position:absolute;left:0;width:100%;animation:mv var(--d,.5s) linear infinite}
@keyframes mv{from{transform:translateY(0)}to{transform:translateY(var(--step,40px))}}
.wheel{position:absolute;animation:sp var(--d,.4s) linear infinite}
.smoke{position:absolute;width:46px;height:46px;margin:-23px 0 0 -23px;border-radius:50%;background:radial-gradient(circle,rgba(220,220,228,.85) 0,rgba(200,200,210,.35) 45%,rgba(200,200,210,0) 70%);opacity:0;animation:smoke var(--d,2.4s) cubic-bezier(.2,.6,.4,1) var(--dl,0s) infinite}
@keyframes smoke{0%{transform:translate(0,0) scale(.3);opacity:0}8%{opacity:var(--so,.8)}100%{transform:translate(var(--sx,-190px),var(--sy,-70px)) scale(var(--ss,3.2));opacity:0}}
.lt{opacity:1;animation:6s linear infinite}
.lt1{animation-name:lt1}.lt2{animation-name:lt2}.lt3{animation-name:lt3}.lt4{animation-name:lt4}.lt5{animation-name:lt5}
@keyframes lt1{0%,9.9%{opacity:0}10%,59.9%{opacity:1}60%,100%{opacity:0}}
@keyframes lt2{0%,19.9%{opacity:0}20%,59.9%{opacity:1}60%,100%{opacity:0}}
@keyframes lt3{0%,29.9%{opacity:0}30%,59.9%{opacity:1}60%,100%{opacity:0}}
@keyframes lt4{0%,39.9%{opacity:0}40%,59.9%{opacity:1}60%,100%{opacity:0}}
@keyframes lt5{0%,49.9%{opacity:0}50%,59.9%{opacity:1}60%,100%{opacity:0}}
.launch{animation:launch 6s linear infinite}
@keyframes launch{0%{transform:translateX(0);opacity:1}59%{transform:translateX(0);opacity:1;animation-timing-function:cubic-bezier(.55,0,.85,.4)}78%{transform:translateX(520px);opacity:1}79%{transform:translateX(520px);opacity:0}94%{transform:translateX(0);opacity:0}100%{transform:translateX(0);opacity:1}}
.jit{animation:jit .09s linear infinite alternate}
@keyframes jit{from{transform:translateY(0)}to{transform:translateY(.8px)}}
.burst{opacity:0;animation:burst 6s linear var(--dl,0s) infinite}
@keyframes burst{0%,59%{transform:translateX(160px) scaleX(.2);opacity:0}62%{opacity:var(--bo,.9)}76%{transform:translateX(-460px) scaleX(1);opacity:0}100%{transform:translateX(-460px);opacity:0}}
.lflash{opacity:0;animation:lflash 6s linear infinite}
@keyframes lflash{0%,59.5%{opacity:0}61%{opacity:.22}68%,100%{opacity:0}}
.rain{position:absolute;left:0;top:-180px;width:510px;height:400px;animation:rain var(--d,.5s) linear infinite}
@keyframes rain{from{transform:translate(0,0)}to{transform:translate(-60px,180px)}}
.rise2{opacity:0;animation:rise2 var(--d,6s) linear var(--dl,0s) infinite}
@keyframes rise2{0%{transform:translateY(0);opacity:0}15%{opacity:var(--po,1)}85%{opacity:var(--po,1)}100%{transform:translateY(-200px);opacity:0}}
.blink{animation:blink var(--d,3s) steps(1,end) var(--dl,0s) infinite}
@keyframes blink{0%,70%{opacity:1}71%,100%{opacity:.15}}

/* still (feed, lists), the reduced-motion preview switch and the real setting: rest pose */
.still *,.rm .st *,.rm .bn *{animation:none!important}
@media (prefers-reduced-motion:reduce){.st *,.bn *{animation:none!important}}
`;

/* ------------------------------------------------------- shared SVG defs */
/* ------------------------------------------------------- extra CSS (v3) */
const css3 = `
.tilt{transform:perspective(520px) rotateY(-7deg);animation:tilt 3.4s cubic-bezier(.45,0,.55,1) infinite alternate}
@keyframes tilt{from{transform:perspective(520px) rotateY(-9deg) rotateX(3deg)}to{transform:perspective(520px) rotateY(9deg) rotateX(-2deg)}}
.holo{animation:holo 5s linear infinite}
@keyframes holo{from{transform:translateX(0)}to{transform:translateX(-84px)}}
.fall{opacity:0;animation:fall var(--d,3s) linear var(--dl,0s) infinite}
@keyframes fall{0%{transform:translate(0,0) rotate(0deg);opacity:0}8%{opacity:1}85%{opacity:1}100%{transform:translate(var(--fx,10px),205px) rotate(var(--fr,540deg));opacity:0}}
.popup{transform-origin:0 100%;animation:popup 6s linear infinite}
@keyframes popup{0%,59%{transform:rotate(0deg)}62%,100%{transform:rotate(-62deg)}}
.lamp{opacity:0;animation:lamp 6s linear infinite}
@keyframes lamp{0%,60%{opacity:0}63%,100%{opacity:1}}
.bulb{opacity:0;animation:bulb var(--d,2.6s) linear var(--dl,0s) infinite}
@keyframes bulb{0%,100%{opacity:0;transform:scale(.3)}3%{opacity:1;transform:scale(1.1)}10%{opacity:0;transform:scale(1.5)}}
.scan{position:absolute;left:0;top:0;width:390px;height:220px;pointer-events:none;background:repeating-linear-gradient(rgba(0,0,0,.12) 0 1px,rgba(0,0,0,0) 1px 3px),radial-gradient(ellipse at 50% 50%,rgba(0,0,0,0) 55%,rgba(0,0,0,.45) 100%)}
`;

/* ------------------------------------------------------- shared SVG defs */
const arches = 'L251 72 C251 59 241 49 228 49 C215 49 205 59 205 72 L99 72 C99 59 89 49 76 49 C63 49 53 59 53 72';
const bodyStyle = 'style="fill:var(--body,#111);stroke:var(--rim,rgba(255,255,255,.35))" stroke-width="1.4"';
/* ---------------------------------------------------- v4: car bodies */
const CAR_BODY = {};
const carSym = (id, body, inner, top, hl) => (CAR_BODY[id] = body, `<symbol id="${id}" viewBox="0 0 300 100">
<ellipse cx="152" cy="92" rx="148" ry="5" fill="url(#gShadow)"></ellipse>
<clipPath id="${id}K"><path d="${body}"></path></clipPath>
<path d="${body}" ${bodyStyle}></path>
<g clip-path="url(#${id}K)"><rect width="300" height="100" fill="url(#gShine)"></rect></g>
${inner}${top}
<path d="${hl}" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="1.1" stroke-linecap="round"></path>
</symbol>`);
const css4 = `
.sway{animation:sway var(--d,2.6s) cubic-bezier(.45,0,.55,1) infinite alternate}
@keyframes sway{from{transform:rotate(-24deg)}to{transform:rotate(24deg)}}
.sway2{animation:sway2 var(--d,3.2s) cubic-bezier(.45,0,.55,1) infinite alternate}
@keyframes sway2{from{transform:rotate(-4deg)}to{transform:rotate(5deg)}}
.needle{animation:needle var(--d,4s) var(--dl,0s) infinite}
@keyframes needle{0%{transform:rotate(-108deg)}28%{transform:rotate(92deg)}31%{transform:rotate(28deg)}55%{transform:rotate(104deg)}58%{transform:rotate(44deg)}80%{transform:rotate(112deg)}88%,100%{transform:rotate(-108deg)}}
.shift{opacity:.15;animation:shift var(--d,4s) linear var(--dl,0s) infinite}
@keyframes shift{0%,22%{opacity:.15}23%,30%{opacity:1}31%,49%{opacity:.15}50%,57%{opacity:1}58%,73%{opacity:.15}74%,87%{opacity:1}88%,100%{opacity:.15}}
.swing{transform-origin:50% 0;animation:swing var(--d,1.6s) cubic-bezier(.45,0,.55,1) infinite alternate}
@keyframes swing{from{transform:rotate(-16deg)}to{transform:rotate(16deg)}}
.eq{transform-origin:50% 100%;animation:eq var(--d,.5s) cubic-bezier(.45,0,.55,1) var(--dl,0s) infinite alternate}
@keyframes eq{from{transform:scaleY(.2)}to{transform:scaleY(1)}}
.seg{animation:seg var(--d,2.4s) linear var(--dl,0s) infinite}
@keyframes seg{0%{opacity:.1}1%,55%{opacity:1}56%,100%{opacity:.1}}
.mq{animation:mq var(--d,9s) linear infinite}
@keyframes mq{from{transform:translateX(0)}to{transform:translateX(-50%)}}
`;

/* ---------------------------------------------------- v5: lit cars, real wheels */
const circ = (r, cx = 0, cy = 0) => `M${r1(cx - r)} ${r1(cy)} a${r} ${r} 0 1 0 ${r1(2 * r)} 0 a${r} ${r} 0 1 0 ${r1(-2 * r)} 0`;
const CAR = {
  cWedge: { belt: 50, sill: 68, glass: 'M128 31 L166 30 L200 43 L136 43 Z', streak: [146, 172], mirror: [199, 44], handle: [144, 48.5], doors: 'M136 44 L141 68 M200 45 L204 68', head: [289, 58], tail: [17, 53] },
  cCoupe: { belt: 47, sill: 70, glass: 'M50 44 L96 31 L158 30 L164 32 L190 45 Z', streak: [70, 140], mirror: [188, 46], handle: [138, 49.5], doors: 'M128 46 L130 70 M192 47 L196 70', head: [285, 55], tail: [17, 53] },
  cGull: { belt: 46, sill: 70, glass: 'M108 43 L114 32 L172 31 L204 43 Z', streak: [124, 176], mirror: [204, 44], handle: [126, 48.5], doors: 'M116 44 L114 62 M200 44 L202 62', head: [286, 53], tail: [18, 56] },
  cClassic: { belt: 45, sill: 70, glass: 'M100 37 Q124 25 140 25 Q160 26 176 36 L180 41 L104 41 Z', streak: [118, 150], mirror: [178, 41], handle: [118, 46.5], doors: 'M108 42 L104 66 M180 42 L184 66', head: [282, 49], tail: [16, 54] },
  cMuscle: { belt: 46, sill: 70, glass: 'M100 42 L106 31 L148 30 L172 42 Z', streak: [114, 140], mirror: [172, 43], handle: [118, 48.5], doors: 'M104 44 L106 68 M174 44 L178 68', head: [287, 51], tail: [15, 55] },
};
let carN = 0;
const css5 = `
.sheen{animation:sheen var(--d,3s) cubic-bezier(.45,0,.55,1) var(--dl,0s) infinite}
@keyframes sheen{0%{transform:translateX(0)}45%,100%{transform:translateX(470px)}}
.afire{opacity:0;animation:afire var(--d,2.4s) linear var(--dl,0s) infinite}
@keyframes afire{0%,78%{opacity:0;transform:scale(.3)}80%{opacity:1;transform:scale(1.15)}84%{opacity:0;transform:scale(.6)}87%{opacity:1;transform:scale(1)}92%,100%{opacity:0;transform:scale(.4)}}
.onc{opacity:0;animation:onc 7s linear infinite}
@keyframes onc{0%,66%{opacity:0;transform:translate(0,0) scale(.15)}70%{opacity:1;transform:translate(-8px,1px) scale(.3)}86%{opacity:1;transform:translate(-190px,36px) scale(2.4)}88%,100%{opacity:0;transform:translate(-210px,42px) scale(2.6)}}
.cab{opacity:0;animation:cab 7s linear infinite}
@keyframes cab{0%,76%{opacity:0}85%{opacity:1}91%,100%{opacity:0}}
`;

const defs = `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
<radialGradient id="gRimDish"><stop offset="0" stop-color="#f4f6f8"></stop><stop offset=".6" stop-color="#c3c8cf"></stop><stop offset="1" stop-color="#7d838c"></stop></radialGradient>
<radialGradient id="gDisc"><stop offset="0" stop-color="#6d737c"></stop><stop offset=".55" stop-color="#a7adb5"></stop><stop offset=".85" stop-color="#7d838c"></stop><stop offset="1" stop-color="#4a4f57"></stop></radialGradient>
<radialGradient id="gDiscHot"><stop offset="0" stop-color="#6d737c"></stop><stop offset=".45" stop-color="#ffb347"></stop><stop offset=".8" stop-color="#ff3d1f"></stop><stop offset="1" stop-color="#7a1a08"></stop></radialGradient>
<linearGradient id="gGroundRef" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity=".55"></stop><stop offset=".6" stop-color="#000" stop-opacity=".28"></stop><stop offset="1" stop-color="#000" stop-opacity=".12"></stop></linearGradient>
<radialGradient id="gTailBloom"><stop offset="0" stop-color="#ff2a3d" stop-opacity=".9"></stop><stop offset=".35" stop-color="#ff2a3d" stop-opacity=".4"></stop><stop offset="1" stop-color="#ff2a3d" stop-opacity="0"></stop></radialGradient>
<radialGradient id="gHeadBloom"><stop offset="0" stop-color="#fffbe6" stop-opacity=".95"></stop><stop offset=".3" stop-color="#fffbe6" stop-opacity=".45"></stop><stop offset="1" stop-color="#fffbe6" stop-opacity="0"></stop></radialGradient>
<radialGradient id="gFire"><stop offset="0" stop-color="#fff3c4"></stop><stop offset=".35" stop-color="#ff9a1f" stop-opacity=".9"></stop><stop offset=".7" stop-color="#3d6bff" stop-opacity=".45"></stop><stop offset="1" stop-color="#3d6bff" stop-opacity="0"></stop></radialGradient>
<linearGradient id="gShine" gradientUnits="userSpaceOnUse" x1="0" y1="24" x2="0" y2="74"><stop offset="0" stop-color="#fff" stop-opacity=".42"></stop><stop offset=".28" stop-color="#fff" stop-opacity=".1"></stop><stop offset=".5" stop-color="#fff" stop-opacity="0"></stop><stop offset=".62" stop-color="#000" stop-opacity="0"></stop><stop offset="1" stop-color="#000" stop-opacity=".5"></stop></linearGradient>
<radialGradient id="gShadow"><stop offset="0" stop-color="#000" stop-opacity=".7"></stop><stop offset="1" stop-color="#000" stop-opacity="0"></stop></radialGradient>
<linearGradient id="gWood" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#b8692c"></stop><stop offset=".25" stop-color="#7a3a14"></stop><stop offset=".5" stop-color="#c9823f"></stop><stop offset=".75" stop-color="#6b3010"></stop><stop offset="1" stop-color="#a85e26"></stop></linearGradient>
<linearGradient id="gDash" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1c1c22"></stop><stop offset=".4" stop-color="#101014"></stop><stop offset="1" stop-color="#060608"></stop></linearGradient>
<linearGradient id="gFlame" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#ff2d00"></stop><stop offset=".45" stop-color="#ff8a00"></stop><stop offset="1" stop-color="#ffe066"></stop></linearGradient>
<linearGradient id="gCore" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#ffd23f"></stop><stop offset="1" stop-color="#fff7d1"></stop></linearGradient>
<linearGradient id="gNos" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#1e6bff"></stop><stop offset=".6" stop-color="#5ad1ff"></stop><stop offset="1" stop-color="#e6fbff"></stop></linearGradient>
<linearGradient id="gSteel" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f2f4f7"></stop><stop offset=".45" stop-color="#8a9099"></stop><stop offset=".55" stop-color="#5d636b"></stop><stop offset="1" stop-color="#d6dae0"></stop></linearGradient>
<linearGradient id="gBrushed" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#eef0f3"></stop><stop offset=".35" stop-color="#b9bec6"></stop><stop offset=".5" stop-color="#8d939c"></stop><stop offset=".7" stop-color="#c8ccd3"></stop><stop offset="1" stop-color="#7d838c"></stop></linearGradient>
<linearGradient id="gGold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff1b8"></stop><stop offset=".4" stop-color="#e6c56f"></stop><stop offset=".7" stop-color="#c8a97a"></stop><stop offset="1" stop-color="#8f6b2e"></stop></linearGradient>
<linearGradient id="gGoldV" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff3c4"></stop><stop offset=".45" stop-color="#e6c56f"></stop><stop offset="1" stop-color="#7d5a22"></stop></linearGradient>
<linearGradient id="gSilver" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f4f6f8"></stop><stop offset="1" stop-color="#7c828b"></stop></linearGradient>
<linearGradient id="gBronze" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f1c49a"></stop><stop offset="1" stop-color="#7a4a24"></stop></linearGradient>
<linearGradient id="gGlass" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4a5466"></stop><stop offset=".45" stop-color="#11141a"></stop><stop offset=".6" stop-color="#2a303b"></stop><stop offset="1" stop-color="#0d1015"></stop></linearGradient>
<linearGradient id="gSun" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff07a"></stop><stop offset=".55" stop-color="#ff9a3d"></stop><stop offset="1" stop-color="#ff3d8b"></stop></linearGradient>
<pattern id="pChk" width="8" height="8" patternUnits="userSpaceOnUse"><rect width="8" height="8" fill="#f4f4f2"></rect><rect width="4" height="4" fill="#111"></rect><rect x="4" y="4" width="4" height="4" fill="#111"></rect></pattern>
<pattern id="pRain" width="60" height="180" patternUnits="userSpaceOnUse"><g stroke="#9fc4ff" stroke-linecap="round"><line x1="40" y1="0" x2="34" y2="18" stroke-width="1.2" stroke-opacity=".55"></line><line x1="12" y1="70" x2="6" y2="88" stroke-width="1" stroke-opacity=".4"></line><line x1="52" y1="120" x2="46" y2="138" stroke-width="1.4" stroke-opacity=".6"></line><line x1="26" y1="150" x2="21" y2="165" stroke-width=".9" stroke-opacity=".35"></line></g></pattern>
<filter id="fBlur4" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="4"></feGaussianBlur></filter>
<filter id="fBlur2" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="2"></feGaussianBlur></filter>

${carSym('cWedge', 'M14 66 L14 48 L60 40 L98 33 L132 27 L168 27 L214 44 L286 56 L292 60 L291 66 L286 70 L251 70 L244 50 L212 50 L205 70 L99 70 L92 50 L60 50 L53 70 L18 70 Z',
 `<path d="M128 31 L166 30 L200 43 L136 43 Z" fill="url(#gGlass)"></path>
<path d="M150 30 L157 43" stroke="var(--body,#111)" stroke-width="3"></path>
<path d="M98 36 L126 31 L128 43 L102 43 Z" fill="#000" fill-opacity=".6"></path>
<path d="M104 41 L126 37.5 M104 38.5 L125 35 M105 36 L124 32.5" stroke="var(--body,#111)" stroke-width="1"></path>
<path d="M156 50 L192 46 L188 51 Z" fill="#000" fill-opacity=".65"></path>
<path d="M136 44 L141 68" stroke="#000" stroke-opacity=".35" stroke-width="1"></path>
<path d="M100 65 L204 65" stroke="#000" stroke-opacity=".45" stroke-width="3"></path>
<path d="M14 50 L23 49 L23 57 L14 58 Z" fill="#ff2a2a"></path>
<path d="M281 57 L290 59 L290 62 L281 61 Z" fill="#ffb03a"></path>`,
 `<path d="M30 41 L24 26 M56 37 L52 26" stroke="var(--body,#111)" stroke-width="3.2"></path>
<path d="M2 21 L78 21 L76 28 L4 30 Z" ${bodyStyle}></path>
<path d="M138 32 L150 31 L146 41 L140 41 Z" fill="#fff" fill-opacity=".18"></path>`,
 'M60 45 L132 31 M170 31 L214 47 L284 58')}

${carSym('cCoupe', `M14 70 L13 52 Q14 46 22 45 L34 44 L92 30 Q96 28 102 28 L158 28 Q164 28 168 31 L200 46 L276 50 Q286 51 288 56 L289 66 L285 72 ${arches} L18 72 Z`,
 `<path d="M13 58 L289 58 L289 66 L285 72 ${arches} L18 72 L14 70 Z" style="fill:var(--lower,#111)"></path>
<path d="M50 44 L96 31 L158 30 L164 32 L190 45 Z" fill="url(#gGlass)"></path>
<path d="M128 30 L128 45 M98 32 L94 44" stroke="var(--body,#111)" stroke-width="3"></path>
<path d="M154 46 L156 70" stroke="#000" stroke-opacity=".3" stroke-width="1"></path>
<path d="M13 50 L24 49 L24 56 L13 56 Z" fill="#ff2a2a"></path>
<path d="M278 52 L287 54 L287 57 L278 56 Z" fill="#ffb03a"></path>
<path d="M212 47 L270 50" stroke="#000" stroke-opacity=".25" stroke-width="1"></path>`,
 `<path d="M38 44 L46 40 L62 40 L60 44 Z" style="fill:var(--lower,#111)"></path>
<path d="M120 32 L132 31 L126 43 L116 43 Z" fill="#fff" fill-opacity=".16"></path>`,
 'M24 48 L276 52')}

${carSym('cGull', `M14 70 L14 50 L22 47 L80 44 L104 30 L176 29 L208 43 L282 47 Q289 48 289 53 L289 68 L285 72 ${arches} L18 72 Z`,
 `<path d="M14 62 L289 62 L289 68 L285 72 ${arches} L18 72 L14 70 Z" fill="#1a1b1f"></path>
<path d="M108 43 L114 32 L172 31 L204 43 Z" fill="url(#gGlass)"></path>
<path d="M84 44 L104 32 M88 44 L107 33 M92 44 L110 34 M96 44 L112 36 M100 44 L114 38" stroke="#16171a" stroke-width="2"></path>
<path d="M116 32 L114 62 M200 43 L202 62 M114 44 L200 44" stroke="#000" stroke-opacity=".3" stroke-width="1"></path>
<path d="M280 50 L289 52 L289 58 L280 57 Z" fill="#141518"></path>
<path d="M14 53 L24 52 L24 60 L14 60 Z" fill="#ff2a2a"></path>
${[...Array(14)].map((_, i) => `<path d="M${30 + i * 18} 48 L${30 + i * 18} 61" stroke="#fff" stroke-opacity=".07" stroke-width="6"></path>`).join('')}`,
 `<path d="M150 32 L164 32 L170 42 L156 42 Z" fill="#fff" fill-opacity=".16"></path>`,
 'M22 49 L282 48')}

${carSym('cClassic', `M14 68 Q12 54 22 50 Q30 44 52 40 Q88 22 130 21 Q160 21 184 35 L230 42 Q252 40 266 43 Q282 47 288 56 L289 66 L285 72 ${arches} L18 72 Z`,
 `<path d="M100 37 Q124 25 140 25 Q160 26 176 36 L180 41 L104 41 Z" fill="url(#gGlass)"></path>
<path d="M146 25 Q143 33 146 41" stroke="var(--body,#111)" stroke-width="2.6" fill="none"></path>
<path d="M44 53 Q76 43 106 53" fill="none" style="stroke:var(--rim,rgba(255,255,255,.35))" stroke-width="1.2" stroke-opacity=".6"></path>
<path d="M200 54 Q228 44 256 54" fill="none" style="stroke:var(--rim,rgba(255,255,255,.35))" stroke-width="1.2" stroke-opacity=".6"></path>
<path d="M24 62 C90 60 200 59 284 62" fill="none" style="stroke:var(--stripe,#ff7a1a)" stroke-width="4"></path>
<ellipse cx="282" cy="49" rx="3.5" ry="6" style="fill:var(--head,#fffbe6)"></ellipse>
<path d="M12 52 L22 51 L22 57 L12 58 Z" fill="#ff2a2a"></path>`,
 `<path d="M6 40 Q24 34 48 35 L50 41 Q28 42 10 47 Z" ${bodyStyle}></path>
<path d="M8 46 Q28 41 50 41" stroke="#111" stroke-width="1.6" fill="none"></path>
<path d="M124 27 L136 27 L130 39 L118 39 Z" fill="#fff" fill-opacity=".18"></path>`,
 'M52 42 Q90 24 130 23 M196 40 L264 45')}

${carSym('cMuscle', `M12 70 L12 50 L18 46 L64 44 L98 30 L150 28 L178 42 L246 42 L252 39 L268 39 L272 42 L282 44 L290 46 L290 66 L286 72 ${arches} L16 72 Z`,
 `<path d="M100 42 L106 31 L148 30 L172 42 Z" fill="url(#gGlass)"></path>
<path d="M282 44 L290 46 L290 58 L282 58 Z" fill="#0a0a0c"></path>
<path d="M283 48 L290 49 M283 51 L290 52 M283 54 L290 55" stroke="#2a2b30" stroke-width="1"></path>
<path d="M26 46 L33 46 L31 72 L24 72 Z M37 46 L44 46 L42 72 L35 72 Z" style="fill:var(--stripe,#f4f4f2)"></path>
<path d="M70 58 C140 55 220 54 280 56" stroke="#000" stroke-opacity=".35" stroke-width="1.4" fill="none"></path>
<path d="M286 58 L291 58 L291 63 L286 63 Z" fill="#cfd3da"></path>
<path d="M12 52 L20 52 L20 60 L12 60 Z" fill="#ff2a2a"></path>
<path d="M60 74 L46 76" stroke="#888" stroke-width="3" stroke-linecap="round"></path>`,
 `<path d="M124 32 L136 31 L132 41 L120 41 Z" fill="#fff" fill-opacity=".16"></path>`,
 'M20 48 L246 45 M272 45 L288 47')}

<symbol id="wDial" viewBox="-20 -20 40 40"><path d="${circ(13.6)} ${[0, 1, 2, 3, 4, 5, 6, 7].map(i => { const a = i * Math.PI / 4; return circ(2.7, 8.4 * Math.sin(a), -8.4 * Math.cos(a)); }).join(' ')}" fill="url(#gRimDish)" fill-rule="evenodd"></path><circle r="13.6" fill="none" stroke="#eef0f3" stroke-width="1.3"></circle><circle r="12.5" fill="none" stroke="#6d737c" stroke-width=".5"></circle><circle r="3.6" fill="#9aa0a8" stroke="#5d636b" stroke-width=".5"></circle><circle r="1.5" fill="#e8ebef"></circle><circle cx="0" cy="-11.4" r=".9" fill="#ffd23f"></circle></symbol>
<symbol id="wFan" viewBox="-20 -20 40 40"><circle r="13.6" fill="url(#gRimDish)"></circle>
${[...Array(12)].map((_, i) => `<path transform="rotate(${i * 30})" d="M0 -3.6 C3.4 -6 4.6 -9.2 3.4 -12.8 L1.8 -12.9 C2.6 -9.4 1.6 -6.4 -1 -4 Z" fill="#5b616a" fill-opacity=".85"></path>`).join('')}<circle r="13.6" fill="none" stroke="#f4f6f8" stroke-width="1.3"></circle><circle r="12.5" fill="none" stroke="#5d636b" stroke-width=".5"></circle><circle r="3.6" fill="#2a2c31"></circle><circle r="1.4" fill="#ffd23f"></circle></symbol>
<symbol id="wMesh" viewBox="-20 -20 40 40">${[...Array(8)].map((_, i) => `<line transform="rotate(${i * 22.5})" x1="0" y1="-12.6" x2="0" y2="12.6" stroke="#e6c56f" stroke-width="1.1"></line>`).join('')}<circle r="9.2" fill="none" stroke="#c8a97a" stroke-width=".6"></circle><circle r="13.6" fill="none" stroke="url(#gGold)" stroke-width="2.4"></circle><circle r="12.2" fill="none" stroke="#6e5122" stroke-width=".5"></circle><circle r="4" fill="url(#gGold)" stroke="#6e5122" stroke-width=".5"></circle><circle r="1.5" fill="#fff1b8"></circle></symbol>
<symbol id="wSteel" viewBox="-20 -20 40 40">${[...Array(5)].map((_, i) => `<path transform="rotate(${i * 72})" d="M-1.7 -3.6 L-2.9 -12.6 L2.9 -12.6 L1.7 -3.6 Z" fill="#cfd3da" stroke="#6d737c" stroke-width=".5"></path>`).join('')}<circle r="13.3" fill="none" stroke="#e3e6ea" stroke-width="2"></circle><circle r="12.1" fill="none" stroke="#5d636b" stroke-width=".6"></circle><circle r="4.2" fill="#b9bec6" stroke="#6d737c" stroke-width=".5"></circle>${[...Array(5)].map((_, i) => { const a = (i * 72 + 36) * Math.PI / 180; return `<circle cx="${(2.7 * Math.sin(a)).toFixed(2)}" cy="${(-2.7 * Math.cos(a)).toFixed(2)}" r=".55" fill="#4a4f57"></circle>`; }).join('')}<circle r="1.3" fill="#6d737c"></circle></symbol>
<symbol id="carTop" viewBox="0 0 40 72">
<path d="M8 12 Q8 2 20 1 Q32 2 32 12 L35 58 Q35 70 20 70 Q5 70 5 58 Z" fill="#e63946" stroke="#111" stroke-width="1.4"></path>
<path d="M10 22 Q20 17 30 22 L29 44 Q20 46 11 44 Z" fill="#14161b"></path>
<path d="M12 25 Q20 21 28 25 L27 31 L13 31 Z" fill="#4a5466"></path>
<path d="M9 9 L16 9 L16 13 L9 13 Z M24 9 L31 9 L31 13 L24 13 Z" fill="#b8202e" stroke="#111" stroke-width=".6"></path>
<path d="M14 14 L26 14 M14 16.5 L26 16.5 M14 19 L26 19" stroke="#111" stroke-opacity=".5" stroke-width=".8"></path>
<rect x="4" y="62" width="32" height="5" rx="1.5" fill="#111"></rect>
<rect x="8" y="58" width="6" height="2.5" rx="1" fill="#ff2a2a"></rect><rect x="26" y="58" width="6" height="2.5" rx="1" fill="#ff2a2a"></rect>
<rect x="2" y="24" width="4" height="3" rx="1" fill="#111"></rect><rect x="34" y="24" width="4" height="3" rx="1" fill="#111"></rect><path d="M11 8 Q20 3.5 29 8" stroke="#fff" stroke-opacity=".6" stroke-width="1" fill="none"></path><path d="M7.5 30 L8.5 56 M32.5 30 L31.5 56" stroke="#fff" stroke-opacity=".3" stroke-width="1"></path>
</symbol>

<symbol id="rearWedge" viewBox="0 0 200 100">
<path d="M10 22 L190 22 L188 29 L12 29 Z" fill="#0c0d11" stroke="rgba(255,255,255,.3)" stroke-width="1.2"></path>
<path d="M40 29 L44 40 M160 29 L156 40" stroke="#0c0d11" stroke-width="4"></path>
<path d="M16 80 L18 54 L40 46 L60 34 L140 34 L160 46 L182 54 L184 80 Q184 86 176 86 L24 86 Q16 86 16 80 Z" fill="#0c0d11" stroke="rgba(255,255,255,.28)" stroke-width="1.4"></path>
<path d="M64 37 L136 37 L152 46 L48 46 Z" fill="url(#gGlass)"></path>
<path d="M58 40 L142 40 M54 43 L146 43" stroke="#0c0d11" stroke-width="1.4"></path>
<rect x="20" y="54" width="160" height="14" rx="3" fill="#050506"></rect>
<rect x="84" y="70" width="32" height="9" rx="2" fill="#d9d9d9" fill-opacity=".85"></rect>
<circle cx="66" cy="84" r="3.5" fill="#1d1f24" stroke="#888" stroke-width="1"></circle><circle cx="76" cy="84" r="3.5" fill="#1d1f24" stroke="#888" stroke-width="1"></circle><circle cx="124" cy="84" r="3.5" fill="#1d1f24" stroke="#888" stroke-width="1"></circle><circle cx="134" cy="84" r="3.5" fill="#1d1f24" stroke="#888" stroke-width="1"></circle>
<rect x="18" y="84" width="34" height="14" rx="3" fill="#050506"></rect><rect x="148" y="84" width="34" height="14" rx="3" fill="#050506"></rect>
</symbol>
</defs></svg>`;

/* ------------------------------------------------------------- helpers */
const polar = (deg, r, cx = 90, cy = 90) => [cx + r * Math.sin((deg * Math.PI) / 180), cy - r * Math.cos((deg * Math.PI) / 180)];
// a side-view car with separate (spinnable) wheels, in banner px
// caliper: a block between two radii, a1..a2 degrees (0 = right, clockwise)
const caliperPath = (ra, rb, a1, a2) => { const p = (r, a) => `${r1(r * Math.cos(a * Math.PI / 180))} ${r1(r * Math.sin(a * Math.PI / 180))}`; return `M${p(rb, a1)} A${rb} ${rb} 0 0 1 ${p(rb, a2)} L${p(ra, a2)} A${ra} ${ra} 0 0 0 ${p(ra, a1)} Z`; };
// a wheel in three layers: still tyre + disc + caliper, the spinning rim, still highlights (+ blur when spinning)
function wheelSet(cx, cy, wr, { wheel, spin = 0, caliper = '#c1121f', hot = false, tone = '#c9ced6', still = false }) {
  const box = `left:${r1(cx - wr)}px;top:${r1(cy - wr)}px;width:${r1(2 * wr)}px;height:${r1(2 * wr)}px`;
  let holes = '';
  for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6; holes += `<circle cx="${(8.4 * Math.cos(a)).toFixed(2)}" cy="${(8.4 * Math.sin(a)).toFixed(2)}" r=".7" fill="#2a2c31"></circle>`; }
  const base = `<svg class="abs" style="${box}" viewBox="-20 -20 40 40" aria-hidden="true"><circle r="20" fill="#0b0b0d"></circle><circle r="18.4" fill="none" stroke="#2c2d33" stroke-width="1.1"></circle><circle r="14.2" fill="#040405"></circle><circle r="11" fill="url(#${hot ? 'gDiscHot' : 'gDisc'})"></circle>${holes}<circle r="4" fill="#2a2c31"></circle><path d="${caliperPath(9.6, 13, -62, 2)}" fill="${caliper}" stroke="#000" stroke-opacity=".45" stroke-width=".5"></path></svg>`;
  const rimSvg = `<svg class="${spin && !still ? 'wheel' : 'abs'}" style="${box}${spin && !still ? `;--d:${spin}s` : ''}" viewBox="-20 -20 40 40" aria-hidden="true"><use href="#${wheel}" x="-20" y="-20" width="40" height="40"></use></svg>`;
  if (still) return base + rimSvg;
  const over = `<svg class="abs" style="${box}" viewBox="-20 -20 40 40" aria-hidden="true">${spin ? `<circle r="11.5" fill="${tone}" fill-opacity=".3" filter="url(#fBlur2)"></circle>` : ''}<path d="M-14.5 -11.5 A18.6 18.6 0 0 1 3 -18.4" fill="none" stroke="#fff" stroke-opacity=".2" stroke-width="1.3" stroke-linecap="round"></path></svg>`;
  return base + rimSvg + over;
}
// a side-view car lit by its scene: sky in the paint, a hard horizon line, road bounce light, sweeping highlights
function carSide({ x, y, w, sym = 'cWedge', wheel = 'wFan', body = '#111', rim = 'rgba(255,255,255,.35)', head = '#f4f4f2', lower = '#111', stripe = '#f4f4f2', spinRear = 0, spinFront = 0, popup = false, extra = '',
  sky = ['#3a3a44', '#c9ced6'], skyO = 0.3, bounce = '#ffffff', bounceO = 0.25, sweep = 0, sweepDl = 0, sweepC = '#ffffff', caliper = '#c1121f', hotRear = false, reflect = 0, groundO = 1 }) {
  const k = w / 300, h = 100 * k, wr = 20 * k, c = CAR[sym], n = ++carN;
  const tone = wheel === 'wMesh' ? '#e6c56f' : '#c9ced6';
  const box = `left:${r1(x)}px;top:${r1(y)}px;width:${r1(w)}px;height:${r1(h)}px`;
  const vars = `--body:${body};--rim:${rim};--head:${head};--lower:${lower};--stripe:${stripe}`;
  const base = `<svg class="abs" style="${box};${vars}" viewBox="0 0 300 100" aria-hidden="true"><use href="#${sym}"></use></svg>`;
  const [s1, s2] = c.streak, [mx, my] = c.mirror, [hx, hy] = c.handle;
  const light = `<svg class="abs" style="${box};${vars}" viewBox="0 0 300 100" aria-hidden="true"><defs><clipPath id="K${n}"><path d="${CAR_BODY[sym]}"></path></clipPath><clipPath id="G${n}"><path d="${c.glass}"></path></clipPath><linearGradient id="S${n}" gradientUnits="userSpaceOnUse" x1="0" y1="22" x2="0" y2="${c.belt}"><stop offset="0" stop-color="${sky[0]}"></stop><stop offset="1" stop-color="${sky[1]}"></stop></linearGradient></defs>` +
    `<g clip-path="url(#K${n})"><rect width="300" height="${c.belt}" fill="url(#S${n})" opacity="${skyO}"></rect><rect y="${c.belt}" width="300" height="${100 - c.belt}" fill="url(#gGroundRef)" opacity="${groundO}"></rect><rect y="${c.belt - 0.4}" width="300" height=".9" fill="#fff" opacity=".5"></rect><rect y="${c.sill - 5}" width="300" height="6" fill="${bounce}" opacity="${bounceO}" filter="url(#fBlur2)"></rect>` +
      (sweep ? `<g class="sheen" style="--d:${sweep}s;--dl:${sweepDl}s"><rect x="-90" y="0" width="34" height="100" fill="${sweepC}" opacity=".6" transform="skewX(-24)" filter="url(#fBlur2)"></rect></g>` : '') + `</g>` +
    `<g clip-path="url(#G${n})"><path d="${c.glass}" fill="url(#S${n})" opacity=".3"></path><path d="M${s1} 47 L${s1 + 17} 22 M${s2} 47 L${s2 + 11} 30" stroke="#fff" stroke-opacity=".24" stroke-width="6"></path></g>` +
    `<path d="${c.glass}" fill="none" stroke="#e6e9ee" stroke-opacity=".6" stroke-width=".9"></path>` +
    `<path d="${c.doors}" fill="none" stroke="#000" stroke-opacity=".5" stroke-width=".9"></path><path d="${c.doors}" fill="none" stroke="#fff" stroke-opacity=".14" stroke-width=".6" transform="translate(.9 0)"></path>` +
    `<rect x="${hx}" y="${hy}" width="9" height="1.8" rx=".9" fill="#000" fill-opacity=".55"></rect><rect x="${hx}" y="${hy - 0.5}" width="9" height=".6" fill="#fff" fill-opacity=".4"></rect>` +
    `<path d="M${mx} ${my} l2 -5.5 l8 -.8 l.8 4.6 Z" style="fill:var(--body,#111);stroke:var(--rim)" stroke-width=".8"></path>` +
    `<circle cx="${c.tail[0]}" cy="${c.tail[1]}" r="9" fill="url(#gTailBloom)"></circle><circle cx="${c.head[0]}" cy="${c.head[1]}" r="11" fill="url(#gHeadBloom)"></circle></svg>`;
  const wheels = still => wheelSet(x + 76 * k, y + 74 * k, wr, { wheel, spin: spinRear, caliper, hot: hotRear, tone, still }) + wheelSet(x + 228 * k, y + 74 * k, wr, { wheel, spin: spinFront, caliper, tone, still });
  const g = y + 94 * k, fade = g + 44 * k;
  const mask = `linear-gradient(rgba(0,0,0,0) ${r1(g)}px,#000 ${r1(g)}px,rgba(0,0,0,0) ${r1(fade)}px)`;
  const refl = reflect ? `<div class="abs" style="left:0;top:0;width:390px;height:220px;opacity:${reflect};-webkit-mask-image:${mask};mask-image:${mask};filter:blur(.8px)"><div class="abs" style="left:0;top:0;width:390px;height:220px;transform:translateY(${r1(2 * g)}px) scaleY(-1);transform-origin:0 0">${base}${wheels(true)}</div></div>` : '';
  const pop = popup
    ? `<span class="abs lamp" style="left:${r1(x + 262 * k)}px;top:${r1(y + 36 * k)}px;width:${r1(26 * k)}px;height:${r1(16 * k)}px;border-radius:50%;background:radial-gradient(circle,rgba(255,251,230,.95),rgba(255,251,230,0) 70%)"></span>` +
      `<span class="abs popup" style="left:${r1(x + 248 * k)}px;top:${r1(y + 44 * k)}px;width:${r1(22 * k)}px;height:${r1(4.5 * k)}px;background:${body};border-top:1px solid ${rim}"></span>`
    : '';
  return `<div class="abs" style="left:0;top:0;width:390px;height:220px${extra}">` + refl + base + light + pop + wheels(false) + `</div>`;
}
const svgL = (inner, cls = '', style = '') => `<svg class="L ${cls}" style="${style}" viewBox="0 0 180 180" aria-hidden="true">${inner}</svg>`;
const star4 = (fill = '#fff8d6') => `<path d="M7 0 L8.2 5.8 L14 7 L8.2 8.2 L7 14 L5.8 8.2 L0 7 L5.8 5.8 Z" fill="${fill}"></path>`;

/* ======================================================= AVATAR DECORATIONS */
const decos = [];

// 1. Drift King: a red pop-up-light coupe drifts round the avatar, leaving smoke and tyre marks
{
  const T = 3;
  let puffs = '';
  for (let i = 0; i < 20; i++) {
    const a = i * 18, [x, y] = polar(a, 68);
    const behind = ((360 - a) % 360) / 360;
    const o = a === 0 ? 0 : Math.max(0, 0.75 - behind * 2.2);
    puffs += `<span class="puff" style="left:${r1(x)}px;top:${r1(y)}px;--d:${T}s;--dl:${r1((a / 360) * T - T)}s;--o:${r1(o)};--s:${r1(1 + behind * 2)}"></span>`;
  }
  decos.push({ id: 'drift', name: 'Drift King', tier: 'Legendary', desc: 'A red pop-up-light coupe drifts laps round you, smoke and tyre marks behind it.', html:
    svgL(`<circle cx="90" cy="90" r="68" fill="none" stroke="#fff" stroke-opacity=".07" stroke-width="14"></circle><circle cx="90" cy="90" r="64" fill="none" stroke="#000" stroke-opacity=".7" stroke-width="2.4" stroke-dasharray="30 6 12 8"></circle><circle cx="90" cy="90" r="72" fill="none" stroke="#000" stroke-opacity=".7" stroke-width="2.4" stroke-dasharray="26 8 16 6"></circle>`, 'bk') +
    `<div class="L fr">${puffs}</div>` +
    `<div class="L fr sp" style="--d:${T}s"><svg class="abs" style="left:75px;top:-2px;width:30px;height:54px;transform:rotate(118deg)" viewBox="0 0 40 72" aria-hidden="true"><use href="#carTop"></use></svg></div>` });
}

// 2. Nitro: orange flames outside, blue nitrous flames inside, embers rising
{
  const ring = (n, inner, grad, core, rMin, base, dur) => {
    let fl = '';
    for (let i = 0; i < n; i++) {
      const a = (i * 360) / n + (inner ? 360 / n / 2 : 0), size = rMin + (1 - rMin) * ((1 + Math.cos((a * Math.PI) / 180)) / 2);
      const w = r1(26 * size * (inner ? 0.7 : 1)), h = r1(54 * size * (inner ? 0.6 : 1));
      fl += `<div class="flw" style="transform:rotate(${r1(a)}deg)"><svg class="fl" style="left:${-w / 2}px;top:${r1(-base - h)}px;width:${w}px;height:${h}px;--d:${r1(dur + rnd() * 0.25)}s;--dl:${r1(-rnd())}s" viewBox="0 0 28 56" preserveAspectRatio="none" aria-hidden="true"><path d="M14 0 C18 14 28 22 26 38 C25 50 20 56 14 56 C8 56 3 50 2 38 C1 26 10 18 14 0 Z" fill="url(#${grad})"></path>${core ? '<path d="M14 22 C16 30 21 35 20 44 C19 51 17 54 14 54 C11 54 9 51 8 44 C7 36 12 30 14 22 Z" fill="url(#gCore)" fill-opacity=".9"></path>' : ''}</svg></div>`;
    }
    return fl;
  };
  let em = '';
  for (let i = 0; i < 11; i++) em += `<span class="ember" style="left:${r1(52 + rnd() * 76)}px;top:${r1(26 + rnd() * 22)}px;--d:${r1(1.2 + rnd())}s;--dl:${r1(-rnd() * 2)}s;--rx:${r1((rnd() - 0.5) * 34)}px;--ry:${r1(-50 - rnd() * 44)}px"></span>`;
  decos.push({ id: 'nitro', name: 'Nitro', tier: 'Mythic', desc: 'A ring of fire with a blue nitrous core, embers flying off the top.', html:
    `<div class="L bk pulse" style="--o1:.55;--d:.9s;border-radius:50%;background:radial-gradient(circle,rgba(255,120,0,.6) 0,rgba(255,60,0,.25) 45%,rgba(255,60,0,0) 70%)"></div>` +
    `<div class="L bk">${ring(16, false, 'gFlame', true, 0.55, 44, 0.32)}</div>` +
    `<div class="L bk">${ring(16, true, 'gNos', false, 0.7, 46, 0.22)}</div>` +
    `<div class="L fr">${em}</div>` +
    svgL(`<circle cx="90" cy="90" r="51" fill="none" stroke="#5ad1ff" stroke-width="2.5"></circle><circle cx="90" cy="90" r="53.5" fill="none" stroke="#ff9a1f" stroke-width="1.5"></circle>`, 'fr') });
}

// 3. Turbo: compressor wheel spools behind, boost glow, blow-off puffs
{
  let blades = '';
  for (let i = 0; i < 14; i++) blades += `<path transform="translate(90 90) rotate(${r1((i * 360) / 14)})" d="M-3 -50 C4 -56 8 -64 5 -72 L0 -72 C1 -64 -2 -57 -8 -51 Z" fill="url(#gSteel)"></path>`;
  let bolts = '';
  for (let i = 0; i < 10; i++) { const [x, y] = polar(i * 36 + 18, 78); bolts += `<circle cx="${r1(x)}" cy="${r1(y)}" r="2.2" fill="#c9ced6"></circle><circle cx="${r1(x)}" cy="${r1(y)}" r=".9" fill="#5d636b"></circle>`; }
  let bov = '';
  for (let i = 0; i < 4; i++) bov += `<span class="smoke" style="left:160px;top:46px;width:26px;height:26px;margin:-13px 0 0 -13px;--d:2.2s;--dl:${r1(-i * 0.12)}s;--sx:${r1(18 + i * 4)}px;--sy:${r1(-22 - i * 5)}px;--ss:2;--so:.7"></span>`;
  decos.push({ id: 'turbo', name: 'Turbo', tier: 'Epic', desc: 'A turbo spools up behind you: blue boost glow and a blow-off puff.', html:
    svgL(`<circle cx="90" cy="90" r="62" fill="none" stroke="#38bdf8" stroke-width="9" filter="url(#fBlur4)"></circle>`, 'bk pulse', '--d:.8s;--o1:.25') +
    `<div class="L bk sp" style="--d:.55s">${svgL(blades)}</div>` +
    `<div class="L bk sp" style="--d:.55s;opacity:.35"><div class="L" style="transform:rotate(9deg)">${svgL(blades)}</div></div>` +
    svgL(`<circle cx="90" cy="90" r="78" fill="none" stroke="url(#gSteel)" stroke-width="8"></circle><circle cx="90" cy="90" r="73.5" fill="none" stroke="#000" stroke-opacity=".6" stroke-width="1"></circle><circle cx="90" cy="90" r="82.5" fill="none" stroke="#000" stroke-opacity=".6" stroke-width="1"></circle>${bolts}<path d="M146 32 L162 18 L170 26 L156 40 Z" fill="url(#gSteel)" stroke="#5d636b" stroke-width="1"></path>`, 'fr') +
    `<div class="L fr">${bov}</div>` });
}

// 4. Pursuit: a light bar on top, red and blue flashing, beacon beams turning behind
decos.push({ id: 'pursuit', name: 'Pursuit', tier: 'Epic', desc: 'A light bar on your head: red and blue flashes, beacon beams sweeping.', html:
  `<div class="L bk flash" style="border-radius:50%;background:radial-gradient(circle at 22% 45%,rgba(255,40,60,.75) 0,rgba(255,40,60,0) 55%)"></div>` +
  `<div class="L bk flash" style="--dl:.55s;border-radius:50%;background:radial-gradient(circle at 78% 45%,rgba(40,110,255,.8) 0,rgba(40,110,255,0) 55%)"></div>` +
  `<div class="L bk" style="overflow:hidden;border-radius:50%"><div class="abs sp" style="--d:1.4s;left:-30px;top:-90px;width:240px;height:240px"><div class="abs" style="left:0;top:110px;width:120px;height:20px;clip-path:polygon(0 0,100% 40%,100% 60%,0 100%);background:linear-gradient(90deg,rgba(255,60,80,0),rgba(255,60,80,.55))"></div><div class="abs" style="left:120px;top:110px;width:120px;height:20px;clip-path:polygon(0 40%,100% 0,100% 100%,0 60%);background:linear-gradient(90deg,rgba(60,120,255,.55),rgba(60,120,255,0))"></div></div></div>` +
  svgL(`<rect x="84" y="38" width="12" height="8" fill="#2b2d33"></rect><rect x="40" y="18" width="100" height="24" rx="9" fill="#17181c" stroke="#6a6e76" stroke-width="1.4"></rect><rect x="86" y="22" width="8" height="16" rx="2" fill="#cfd3da"></rect>`, 'fr') +
  svgL(`<rect x="40" y="16" width="48" height="28" rx="10" fill="#ff4a5a" fill-opacity=".8" filter="url(#fBlur4)"></rect><rect x="45" y="22" width="38" height="16" rx="6" fill="#ff2a3d"></rect><rect x="49" y="25" width="30" height="4" rx="2" fill="#ffd0d5"></rect>`, 'fr flash') +
  svgL(`<rect x="92" y="16" width="48" height="28" rx="10" fill="#5a8dff" fill-opacity=".8" filter="url(#fBlur4)"></rect><rect x="97" y="22" width="38" height="16" rx="6" fill="#2a6bff"></rect><rect x="101" y="25" width="30" height="4" rx="2" fill="#d0dcff"></rect>`, 'fr flash', '--dl:.55s') });

// 5. Podium: P1 on the podium, full laurel, falling confetti, glints
{
  const leafPath = 'M0 0 C5 -6 5 -17 0 -24 C-5 -17 -5 -6 0 0 Z';
  let laurel = '', stems = '';
  const branch = side => {
    let s = '', pts = [];
    for (let a = 196; a <= 330; a += 4) pts.push(polar(a, 60));
    const d = 'M' + pts.map(([x, y]) => `${r1(side < 0 ? x : 180 - x)} ${r1(y)}`).join(' L');
    stems += `<path d="${d}" fill="none" stroke="#b08a43" stroke-width="2.2" stroke-linecap="round"></path>`;
    let i = 0;
    for (let a = 200; a <= 324; a += 10, i++) {
      const sz = 1 - (a - 200) / 124 * 0.35;
      for (const tilt of [-34, 34]) {
        let [x, y] = polar(a, 60);
        let rot = a + 90 + tilt * -1;
        if (side > 0) { x = 180 - x; rot = -rot; }
        s += `<g transform="translate(${r1(x)} ${r1(y)}) rotate(${r1(rot)}) scale(${r1(sz)})"><path d="${leafPath}" fill="url(#gGold)" stroke="#6e5122" stroke-width=".7"></path><path d="M0 -2 L0 -20" stroke="#fff1b8" stroke-opacity=".7" stroke-width=".8"></path></g>`;
      }
      if (i % 3 === 1) { let [bx, by] = polar(a + 3, 66); if (side > 0) bx = 180 - bx; s += `<circle cx="${r1(bx)}" cy="${r1(by)}" r="2.4" fill="#fff1b8" stroke="#8f6b2e" stroke-width=".6"></circle>`; }
    }
    // tip leaf
    let [tx, ty] = polar(334, 60); let tr = 334 + 90; if (side > 0) { tx = 180 - tx; tr = -tr; }
    s += `<g transform="translate(${r1(tx)} ${r1(ty)}) rotate(${r1(tr)}) scale(.6)"><path d="${leafPath}" fill="url(#gGold)" stroke="#6e5122" stroke-width=".7"></path></g>`;
    return s;
  };
  laurel = branch(-1) + branch(1);
  const podium = `<path d="M30 160 L62 160 L62 180 L30 180 Z" fill="url(#gSilver)"></path><path d="M118 166 L150 166 L150 180 L118 180 Z" fill="url(#gBronze)"></path>` +
    `<path d="M60 146 L120 146 L120 180 L60 180 Z" fill="url(#gGoldV)" stroke="#7d5a22" stroke-width="1"></path><path d="M60 146 L120 146 L117 150 L63 150 Z" fill="#fff3c4" fill-opacity=".7"></path>` +
    `<text x="90" y="174" text-anchor="middle" font-family="Manrope,system-ui,sans-serif" font-weight="800" font-size="20" fill="#5a3f12">1</text>` +
    `<text x="46" y="176" text-anchor="middle" font-family="Manrope,system-ui,sans-serif" font-weight="800" font-size="11" fill="#4b5058">2</text>` +
    `<text x="134" y="178" text-anchor="middle" font-family="Manrope,system-ui,sans-serif" font-weight="800" font-size="10" fill="#5a3418">3</text>`;
  let conf = '';
  const cc = ['#ffd23f', '#e6c56f', '#ffffff', '#c8a97a', 'url(#pChk)', '#fff1b8'];
  for (let i = 0; i < 18; i++) {
    const c = cc[i % cc.length], w = r1(3 + rnd() * 3), h = r1(6 + rnd() * 4);
    conf += `<svg class="abs fall" style="left:${r1(8 + rnd() * 164)}px;top:-12px;width:${w}px;height:${h}px;--d:${r1(2.4 + rnd() * 1.8)}s;--dl:${r1(-rnd() * 4)}s;--fx:${r1((rnd() - 0.5) * 40)}px;--fr:${r1(360 + rnd() * 540)}deg" viewBox="0 0 ${w} ${h}" aria-hidden="true"><rect width="${w}" height="${h}" fill="${c}"></rect></svg>`;
  }
  let glints = '';
  [[-250, 66], [-310, 62], [236, 66], [300, 62], [90, 0]].forEach(([a, r], i) => {
    const [x, y] = a === 90 ? [90, 146] : polar(a, r);
    glints += `<svg class="abs tw" style="left:${r1(x - 7)}px;top:${r1(y - 7)}px;width:14px;height:14px;--dl:${r1(i * 0.5)}s" viewBox="0 0 14 14" aria-hidden="true">${star4()}</svg>`;
  });
  decos.push({ id: 'podium', name: 'Podium', tier: 'Legendary', desc: 'P1: you on the top step in a full gold laurel, confetti falling.', html:
    `<div class="L bk pulse" style="--d:1.8s;--o1:.5;border-radius:50%;background:radial-gradient(circle,rgba(230,197,111,.45) 0,rgba(230,197,111,0) 62%)"></div>` +
    svgL(stems + laurel, 'bk') + svgL(podium, 'fr') +
    `<div class="L bk" style="overflow:hidden;border-radius:12px">${conf}</div><div class="L fr">${glints}</div>` });
}

// 6. Holo card: a proper Apex card that tilts, with moving holo foil, glare and sparkles
{
  let sparks = '';
  for (let i = 0; i < 7; i++) sparks += `<svg class="abs tw" style="left:${r1(8 + rnd() * 108)}px;top:${r1(8 + rnd() * 150)}px;width:12px;height:12px;--d:${r1(1.8 + rnd() * 1.4)}s;--dl:${r1(-rnd() * 3)}s" viewBox="0 0 14 14" aria-hidden="true">${star4('#ffffff')}</svg>`;
  decos.push({ id: 'holo', name: 'Holo Card', tier: 'Mythic', desc: 'You as a Mythic Apex card: it tilts, the holo foil shifts, glare and sparkles run over it.', html:
    `<div class="abs bk tilt" style="left:26px;top:2px;width:128px;height:176px">` +
      `<div class="abs" style="left:-14px;top:-14px;width:156px;height:204px;border-radius:24px;background:radial-gradient(ellipse,rgba(160,120,255,.35),rgba(160,120,255,0) 70%)"></div>` +
      `<div class="abs" style="left:0;top:0;width:128px;height:176px;border-radius:14px;overflow:hidden">` +
        `<div class="abs sp" style="--d:5s;left:-64px;top:-40px;width:256px;height:256px;background:conic-gradient(#ffd23f,#ff7ad9,#7ad7ff,#9bff9b,#ffd23f,#ff7ad9,#7ad7ff,#ffd23f)"></div>` +
        `<div class="abs" style="left:4px;top:4px;right:4px;bottom:4px;border-radius:10px;background:linear-gradient(165deg,#22203a,#0f0e1a 55%,#1b1830);overflow:hidden">` +
          `<div class="abs" style="left:-60px;top:-60px;width:260px;height:300px;transform:rotate(-28deg)"><div class="abs holo" style="left:0;top:0;width:520px;height:300px;opacity:.32;background:repeating-linear-gradient(90deg,#ff7ad9 0,#ffd23f 14px,#9bff9b 28px,#7ad7ff 42px,#b08cff 56px,#ff7ad9 70px,#ff7ad9 84px)"></div></div>` +
          `<div class="abs" style="left:0;top:0;right:0;bottom:0;background:repeating-linear-gradient(45deg,rgba(255,255,255,.05) 0 2px,rgba(255,255,255,0) 2px 7px)"></div>` +
          sparks +
          `<div class="abs sweep" style="--d:3.4s;left:0;top:-30px;width:40px;height:240px;background:linear-gradient(90deg,rgba(255,255,255,0),rgba(255,255,255,.5),rgba(255,255,255,0))"></div>` +
        `</div>` +
        `<div class="abs" style="left:10px;top:9px;font-size:8px;font-weight:800;letter-spacing:.12em;color:rgba(255,255,255,.75)">#001</div>` +
        `<div class="abs" style="right:10px;top:9px;font-size:8px;font-weight:800;letter-spacing:.18em;color:#ffd23f">APEX</div>` +
        `<div class="abs" style="left:10px;right:10px;top:142px;height:1px;background:rgba(255,255,255,.22)"></div>` +
        `<div class="abs" style="left:0;right:0;top:147px;text-align:center;font-size:9px;font-weight:800;letter-spacing:.3em;color:#ffd23f">MYTHIC</div>` +
        `<div class="abs" style="left:0;right:0;top:160px;text-align:center;font-size:7px;font-weight:700;letter-spacing:.12em;color:rgba(255,255,255,.7)">999 SPOTS · 1 OF 1</div>` +
      `</div>` +
    `</div>` +
    svgL(`<circle cx="90" cy="90" r="52.5" fill="none" stroke="#ffd23f" stroke-width="2"></circle><circle cx="90" cy="90" r="55.5" fill="none" stroke="#ff7ad9" stroke-opacity=".6" stroke-width="1"></circle><path d="M90 28 L95 34 L90 40 L85 34 Z" fill="#ffd23f" stroke="#111" stroke-width=".8"></path>`, 'fr') });
}

// 7. Premiere: spotlights sweep, city bokeh, camera flashes pop
{
  let bokeh = '';
  const cols = ['#ffd23f', '#ffffff', '#ff6b6b', '#7ad7ff', '#ffb03a'];
  for (let i = 0; i < 14; i++) {
    const a = rnd() * 360, r = 58 + rnd() * 26, [x, y] = polar(a, r), s = r1(3 + rnd() * 7);
    bokeh += `<span class="abs pulse" style="left:${r1(x - s / 2)}px;top:${r1(y - s / 2)}px;width:${s}px;height:${s}px;border-radius:50%;background:${cols[i % 5]};--o1:.15;--d:${r1(0.8 + rnd() * 1.6)}s;--dl:${r1(-rnd() * 2)}s;opacity:.6"></span>`;
  }
  let bulbs = '';
  for (let i = 0; i < 6; i++) {
    const a = 200 + rnd() * 320, r = 64 + rnd() * 16, [x, y] = polar(a, r);
    bulbs += `<div class="abs bulb" style="left:${r1(x - 14)}px;top:${r1(y - 14)}px;width:28px;height:28px;--d:${r1(2.2 + rnd() * 1.6)}s;--dl:${r1(-rnd() * 3)}s"><div class="abs" style="left:0;top:0;width:28px;height:28px;border-radius:50%;background:radial-gradient(circle,#fff 0,rgba(255,255,255,.6) 25%,rgba(255,255,255,0) 65%)"></div><svg class="abs" style="left:4px;top:4px;width:20px;height:20px" viewBox="0 0 14 14" aria-hidden="true">${star4('#ffffff')}</svg></div>`;
  }
  const beam = (a1, a2, dl) => `<div class="abs beam" style="left:60px;top:-10px;width:60px;height:140px;--a1:${a1}deg;--a2:${a2}deg;--dl:${dl}s;clip-path:polygon(0 0,100% 0,58% 100%,42% 100%);background:linear-gradient(to top,rgba(255,244,214,.7),rgba(255,244,214,0))"></div>`;
  decos.push({ id: 'premiere', name: 'Premiere', tier: 'Epic', desc: 'A car-reveal night: spotlights sweep, city lights twinkle, camera flashes pop.', html:
    `<div class="L bk">${beam(-40, -12, 0)}${beam(40, 12, -1.6)}</div><div class="L bk">${bokeh}</div><div class="L fr">${bulbs}</div>` +
    svgL(`<circle cx="90" cy="90" r="52" fill="none" stroke="#fff4d6" stroke-opacity=".8" stroke-width="1.5"></circle><path d="M40 160 Q90 172 140 160 L136 168 Q90 178 44 168 Z" fill="#b3122e"></path>`, 'fr') });
}

// 8. Apex Aura: gold rays, a turning foil ring, orbiting sparks, the Apex chevron
{
  const orb = (d, r, size, col, dl) => `<div class="L fr sp" style="--d:${d}s;animation-delay:${dl}s"><span class="abs" style="left:${r1(90 - size / 2)}px;top:${r1(90 - r - size / 2)}px;width:${size}px;height:${size}px;border-radius:50%;background:${col};box-shadow:0 0 8px 2px ${col}"></span></div>`;
  decos.push({ id: 'aura', name: 'Apex Aura', tier: 'Mythic', desc: 'Gold rays turn behind a foil ring, sparks orbit, the Apex chevron floats on top.', html:
    `<div class="abs bk sp rv" style="--d:24s;left:-20px;top:-20px;width:220px;height:220px;border-radius:50%;background:repeating-conic-gradient(rgba(255,210,63,.5) 0 6deg,rgba(255,210,63,0) 6deg 20deg);-webkit-mask:radial-gradient(circle,transparent 0 60px,#000 64px,transparent 110px);mask:radial-gradient(circle,transparent 0 60px,#000 64px,transparent 110px)"></div>` +
    `<div class="L bk sp" style="--d:6s;border-radius:50%;background:conic-gradient(#ffd23f,#fff6c7,#c8a97a,#ff9f1c,#ffd23f,#fff6c7,#c8a97a,#ffd23f);-webkit-mask:radial-gradient(circle,transparent 0 55px,#000 56px 66px,transparent 67px);mask:radial-gradient(circle,transparent 0 55px,#000 56px 66px,transparent 67px)"></div>` +
    `<div class="L bk sp" style="--d:6s;border-radius:50%;filter:blur(8px);opacity:.55;background:conic-gradient(#ffd23f,rgba(255,210,63,0),#ff9f1c,rgba(255,210,63,0),#ffd23f);-webkit-mask:radial-gradient(circle,transparent 0 50px,#000 56px 70px,transparent 78px);mask:radial-gradient(circle,transparent 0 50px,#000 56px 70px,transparent 78px)"></div>` +
    orb(2.6, 75, 5, '#fff6c7', 0) + orb(4.2, 80, 4, '#ffd23f', -1.3) + orb(3.4, 72, 3, '#ffb03a', -2.2) +
    `<div class="abs fr bob" style="left:76px;top:0;width:28px;height:22px;--d:1.6s;--by:-3px"><svg viewBox="0 0 28 22" width="28" height="22" aria-hidden="true"><path d="M14 0 L28 20 L20 20 L14 11 L8 20 L0 20 Z" fill="#ffd23f" stroke="#111" stroke-width="1.2"></path></svg></div>` });
}

/* ================================================================ BANNERS */
const banners = [];
const scan = '<div class="scan"></div>';

// 1. Midnight Highway: a wedge supercar from behind, quad round taillights
{
  let wins = '';
  const bld = [[0, 112, 30], [30, 96, 26], [56, 120, 22], [78, 84, 30], [108, 108, 24], [132, 70, 26], [158, 100, 22], [180, 90, 30], [210, 116, 20], [230, 78, 28], [258, 104, 24], [282, 92, 30], [312, 118, 22], [334, 86, 28], [362, 110, 28]];
  let sky = '';
  bld.forEach(([x, top, w]) => {
    sky += `<rect x="${x}" y="${top}" width="${w}" height="${150 - top}" fill="#07070d"></rect>`;
    for (let wy = top + 6; wy < 146; wy += 9) for (let wx = x + 4; wx < x + w - 4; wx += 7) if (rnd() < 0.22) wins += `<rect x="${wx}" y="${wy}" width="3" height="4" fill="${rnd() < 0.7 ? '#ffd88a' : rnd() < 0.5 ? '#ff7ad9' : '#7ad7ff'}" fill-opacity="${r1(0.35 + rnd() * 0.5)}"></rect>`;
  });
  let stars = '';
  for (let i = 0; i < 14; i++) stars += `<span class="abs pulse" style="left:${r1(rnd() * 390)}px;top:${r1(rnd() * 60)}px;width:2px;height:2px;border-radius:50%;background:#fff;--o1:.15;--d:${r1(1 + rnd() * 2)}s;--dl:${r1(-rnd() * 3)}s"></span>`;
  const lights = [[38, 61], [56, 61], [144, 61], [162, 61]].map(([cx, cy]) => `<circle cx="${cx}" cy="${cy}" r="5.5" fill="#ff1f3a"></circle><circle cx="${cx}" cy="${cy}" r="2.2" fill="#ffd0d5"></circle>`).join('');
  banners.push({ id: 'highway', name: 'Midnight Highway', tier: 'Epic', desc: 'An 80s wedge supercar heads out of the city at night: road rushing past, four round taillights glowing.', html:
    `<div class="full" style="background:linear-gradient(#04050c 0%,#0f1633 46%,#4a1f5f 64%,#ff5fa2 67.6%,#1a0f22 68.3%)"></div>` + stars +
    `<svg class="full" viewBox="0 0 390 220" aria-hidden="true">${sky}${wins}</svg>` +
    `<div class="plane" style="top:150px;--pv:400px;--rx3:80deg;background:linear-gradient(#24242e,#121218 40%)"><div class="abs" style="left:440px;top:0;width:3px;height:100%;background:#ff7ad9;opacity:.85"></div><div class="abs" style="left:557px;top:0;width:3px;height:100%;background:#ff7ad9;opacity:.85"></div><div class="mv" style="top:-50px;height:520px;--d:.28s;--step:50px"><div class="abs" style="left:497px;top:0;width:5px;height:100%;background:repeating-linear-gradient(#f4f4f2 0 22px,transparent 22px 50px)"></div></div></div>` +
    `<div class="abs bob" style="left:206px;top:132px;width:160px;height:80px;--d:.5s;--by:-1px"><svg class="abs pulse" style="left:0;top:0;width:160px;height:80px;--d:1.2s;--o1:.45" viewBox="0 0 200 100" aria-hidden="true"><rect x="22" y="50" width="156" height="22" rx="10" fill="#ff2a3d" filter="url(#fBlur4)"></rect></svg><svg class="abs" style="left:0;top:0;width:160px;height:80px" viewBox="0 0 200 100" aria-hidden="true"><use href="#rearWedge"></use><defs><clipPath id="KR"><path d="M16 80 L18 54 L40 46 L60 34 L140 34 L160 46 L182 54 L184 80 Q184 86 176 86 L24 86 Q16 86 16 80 Z"></path></clipPath><linearGradient id="SR" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ff5fa2"></stop><stop offset="1" stop-color="#4a1f5f"></stop></linearGradient></defs><g clip-path="url(#KR)"><rect x="0" y="34" width="200" height="20" fill="url(#SR)" opacity=".38"></rect><rect x="0" y="53.6" width="200" height=".8" fill="#fff" opacity=".45"></rect><rect x="0" y="80" width="200" height="8" fill="#ff2a3d" opacity=".35" filter="url(#fBlur2)"></rect><g class="sheen" style="--d:2.2s"><rect x="-90" y="20" width="30" height="80" fill="#ffd9a0" opacity=".5" transform="skewX(-24)" filter="url(#fBlur2)"></rect></g></g>${lights}</svg>${[[52.8, 0], [60.8, .05], [99.2, 0], [107.2, .05]].map(([ex, dl]) => `<span class="abs afire" style="left:${ex - 8}px;top:61px;width:16px;height:14px;border-radius:50%;background:radial-gradient(circle,#fff3c4 0,#ff9a1f 35%,rgba(61,107,255,.45) 70%,rgba(61,107,255,0) 100%);--d:2.6s;--dl:${dl}s"></span>`).join("")}</div>` + scan });
}

// 2. Synthwave Drift: the black wedge with a neon rim, turbofan wheels, pink smoke, cyan underglow
{
  let puffs = '';
  for (let i = 0; i < 7; i++) puffs += `<span class="smoke" style="left:120px;top:190px;--d:1.6s;--dl:${r1(-i * 0.23)}s;--sx:-150px;--sy:-30px;--ss:2.4;--so:.55;background:radial-gradient(circle,rgba(255,170,230,.8) 0,rgba(200,120,255,.3) 45%,rgba(200,120,255,0) 70%)"></span>`;
  banners.push({ id: 'synthwave', name: 'Synthwave Drift', tier: 'Legendary', desc: 'Outrun sunset: a black 80s wedge with a neon edge slides over a racing grid, tyres smoking pink.', html:
    `<div class="full" style="background:linear-gradient(#12032a 0%,#4b0d5e 40%,#b3246e 62%,#ff8a5b 74%,#ffb86b 75%)"></div>` +
    `<svg class="full" viewBox="0 0 390 220" aria-hidden="true"><defs><clipPath id="cSun"><rect x="120" y="40" width="150" height="54"></rect><rect x="120" y="97" width="150" height="5"></rect><rect x="120" y="105" width="150" height="4"></rect><rect x="120" y="112" width="150" height="3"></rect><rect x="120" y="118" width="150" height="3"></rect></clipPath></defs><circle cx="195" cy="110" r="62" fill="url(#gSun)" clip-path="url(#cSun)"></circle><path d="M0 128 L40 104 L72 118 L110 92 L150 120 L190 108 L232 124 L270 98 L310 116 L350 100 L390 122 L390 165 L0 165 Z" fill="#2a0a3d"></path><path d="M0 128 L40 104 L72 118 L110 92 L150 120 L190 108 L232 124 L270 98 L310 116 L350 100 L390 122" fill="none" stroke="#ff4fd8" stroke-width="1.2" stroke-opacity=".7"></path></svg>` +
    `<div class="plane" style="top:164px;--pv:110px;--rx3:70deg;background:#14031f"><div class="mv" style="top:-40px;height:480px;--d:.42s;--step:40px;background-image:linear-gradient(#ff4fd8 2px,transparent 2px),linear-gradient(90deg,#ff4fd8 2px,transparent 2px);background-size:40px 40px;background-position:0 0,20px 0"></div></div>` +
    `<div class="abs" style="left:0;top:163px;width:390px;height:3px;background:#ff8ae6;box-shadow:0 0 12px 3px #ff4fd8"></div>` +
    `<div class="abs pulse" style="left:112px;top:186px;width:180px;height:14px;border-radius:50%;background:#33e1ff;filter:blur(7px);--d:.6s;--o1:.5"></div>` +
    puffs +
    carSide({ x: 92, y: 124, w: 210, sym: 'cWedge', wheel: 'wFan', body: '#0b0711', rim: '#ff4fd8', head: '#9ff6ff', spinRear: 0.18, spinFront: 0.18, sky: ['#b3246e', '#ffb86b'], skyO: .62, bounce: '#33e1ff', bounceO: .75, sweep: 3.2, sweepC: '#ffd0f0', caliper: '#33e1ff', reflect: .32, extra: ';transform:rotate(-2deg)' }) + scan });
}

// 3. Launch Control: a yellow two-tone pop-up coupe; lights out, pop-ups flip up, it launches
{
  let pods = '';
  for (let i = 0; i < 5; i++) {
    const x = 79 + i * 50;
    pods += `<div class="abs" style="left:${x}px;top:30px;width:32px;height:74px;border-radius:8px;background:#151519;border:1px solid #2a2b31"></div>`;
    for (const yy of [38, 70]) pods += `<span class="abs" style="left:${x + 5}px;top:${yy}px;width:22px;height:22px;border-radius:50%;background:#2a0b0e"></span><span class="abs lt lt${i + 1}" style="left:${x + 5}px;top:${yy}px;width:22px;height:22px;border-radius:50%;background:#ff1f2d;box-shadow:0 0 14px 4px rgba(255,31,45,.75)"></span>`;
  }
  let streaks = '';
  for (let i = 0; i < 9; i++) streaks += `<span class="abs burst" style="left:${r1(rnd() * 200)}px;top:${r1(120 + rnd() * 90)}px;width:${r1(90 + rnd() * 120)}px;height:2px;border-radius:2px;background:linear-gradient(90deg,rgba(255,255,255,0),#fff);--dl:${r1(rnd() * 0.12)}s;--bo:${r1(0.5 + rnd() * 0.5)}"></span>`;
  banners.push({ id: 'launch', name: 'Launch Control', tier: 'Epic', desc: 'Five red lights. Lights out: the pop-up headlights flip up and the 80s coupe launches.', html:
    `<div class="full" style="background:radial-gradient(ellipse at 50% 30%,#1a1a22 0,#08080a 70%)"></div>` +
    `<div class="abs" style="left:60px;top:20px;width:270px;height:6px;border-radius:3px;background:#2a2b31"></div>` + pods +
    `<div class="abs" style="left:0;top:198px;width:390px;height:22px;background:repeating-linear-gradient(90deg,#f4f4f2 0 14px,#111 14px 28px);opacity:.15"></div>` +
    `<div class="abs" style="left:0;top:196px;width:390px;height:2px;background:#fff;opacity:.5"></div>` +
    streaks +
    `<div class="abs launch" style="left:0;top:0;width:390px;height:220px"><div class="jit abs" style="left:0;top:0;width:390px;height:220px">${carSide({ x: 14, y: 140, w: 172, sym: 'cCoupe', wheel: 'wSteel', body: '#ffd23f', lower: '#141518', rim: '#111', head: '#fffbe6', spinRear: 0.12, spinFront: 0.12, popup: true, sky: ['#2a2a33', '#e6e6ec'], skyO: .14, groundO: .5, bounceO: .15, sweep: 6, sweepDl: -2.6, caliper: '#c1121f', reflect: .16 })}</div></div>` +
    `<div class="full lflash" style="background:#fff"></div>` + scan });
}

// 4. Burnout: a red 70s fastback with white stripes, rear wheel spinning, smoke rolling
{
  let sm = '';
  for (let i = 0; i < 12; i++) sm += `<span class="smoke" style="left:${r1(150 + rnd() * 10)}px;top:${r1(172 + rnd() * 6)}px;--d:2.4s;--dl:${r1(-i * 0.2)}s;--sx:${r1(-160 - rnd() * 60)}px;--sy:${r1(-40 - rnd() * 60)}px;--ss:${r1(2.6 + rnd() * 1.4)}"></span>`;
  let sparks = '';
  for (let i = 0; i < 8; i++) sparks += `<span class="ember" style="left:150px;top:176px;--d:${r1(0.5 + rnd() * 0.4)}s;--dl:${r1(-rnd())}s;--rx:${r1(-60 - rnd() * 80)}px;--ry:${r1(-5 - rnd() * 25)}px"></span>`;
  banners.push({ id: 'burnout', name: 'Burnout', tier: 'Legendary', desc: 'A red 70s fastback with white stripes lights up its rear tyre; smoke rolls over the banner.', html:
    `<div class="full" style="background:linear-gradient(#0b0807 0%,#1c120d 70%,#0b0807 100%)"></div>` +
    `<div class="abs" style="left:0;top:184px;width:390px;height:36px;background:linear-gradient(#17110d,#060504)"></div>` +
    `<div class="abs pulse" style="left:90px;top:150px;width:130px;height:60px;border-radius:50%;background:radial-gradient(ellipse,rgba(255,110,20,.6),rgba(255,110,20,0) 70%);--d:.25s;--o1:.5"></div>` +
    sm + sparks +
    carSide({ x: 104, y: 98, w: 250, sym: 'cMuscle', wheel: 'wSteel', body: '#c1121f', rim: 'rgba(255,220,200,.55)', stripe: '#f4f4f2', head: '#fff4d6', spinRear: 0.14, sky: ['#1c120d', '#ff9a5a'], skyO: .34, bounce: '#ff7a1a', bounceO: .8, sweep: 4, sweepC: '#ffd0a0', caliper: '#ffd23f', hotRear: true }) + scan });
}

// 5. Rain Run: a stainless gullwing in neon city rain
{
  let lamps = '';
  for (const x of [60, 255, 450, 645]) lamps += `<div class="abs" style="left:${x}px;top:34px;width:3px;height:150px;background:#1a2433"></div><div class="abs" style="left:${x - 8}px;top:30px;width:22px;height:5px;border-radius:3px;background:#2a3546"></div><div class="abs" style="left:${x - 38}px;top:6px;width:80px;height:80px;border-radius:50%;background:radial-gradient(circle,rgba(255,196,110,.65) 0,rgba(255,196,110,.15) 40%,rgba(255,196,110,0) 70%)"></div>`;
  let bok = '';
  for (let i = 0; i < 18; i++) { const s = r1(6 + rnd() * 14); bok += `<span class="abs" style="left:${r1(rnd() * 390)}px;top:${r1(70 + rnd() * 70)}px;width:${s}px;height:${s}px;border-radius:50%;background:${['#ff6b6b', '#ffd27a', '#7ad7ff', '#ff7ad9'][i % 4]};opacity:${r1(0.12 + rnd() * 0.2)}"></span>`; }
  const neon = (x, y, w, h, c, blink) => `<div class="abs${blink ? ' blink' : ''}" style="left:${x}px;top:${y}px;width:${w}px;height:${h}px;border:2px solid ${c};border-radius:4px;box-shadow:0 0 10px 2px ${c},inset 0 0 6px ${c}${blink ? ';--d:2.6s' : ''}"></div>`;
  banners.push({ id: 'rain', name: 'Rain Run', tier: 'Epic', desc: 'A stainless gullwing through neon city rain, streetlights flying past.', html:
    `<div class="full" style="background:linear-gradient(#050a14 0%,#0c1a2e 70%,#05080f 100%)"></div>` + bok +
    neon(24, 40, 54, 18, '#ff4fd8', false) + neon(300, 26, 30, 48, '#33e1ff', true) + neon(196, 58, 40, 12, '#ffd23f', false) +
    `<div class="strip" style="--d:1.6s">${lamps}</div>` +
    `<div class="abs" style="left:0;top:186px;width:390px;height:34px;background:linear-gradient(#0a1424,#04070c)"></div>` +
    `<div class="abs" style="left:24px;top:188px;width:54px;height:26px;background:linear-gradient(rgba(255,79,216,.35),rgba(255,79,216,0));filter:blur(3px)"></div>` +
    `<div class="abs pulse" style="left:225px;top:186px;width:26px;height:30px;background:linear-gradient(rgba(255,240,210,.5),rgba(255,240,210,0));filter:blur(3px);--d:.7s;--o1:.4"></div>` +
    `<div class="abs pulse" style="left:78px;top:186px;width:22px;height:30px;background:linear-gradient(rgba(255,40,60,.55),rgba(255,40,60,0));filter:blur(3px);--d:.7s;--o1:.4"></div>` +
    `<div class="abs" style="left:252px;top:140px;width:138px;height:56px;clip-path:polygon(0 30%,100% 0,100% 100%,0 60%);background:linear-gradient(90deg,rgba(255,244,214,.55),rgba(255,244,214,0))"></div>` +
    carSide({ x: 64, y: 118, w: 196, sym: 'cGull', wheel: 'wSteel', body: 'url(#gBrushed)', rim: 'rgba(255,255,255,.75)', head: '#fffbe6', spinRear: 0.22, spinFront: 0.22, sky: ['#0c1a2e', '#7ad7ff'], skyO: .38, bounce: '#ff4fd8', bounceO: .55, sweep: .8, sweepC: '#ffd9a0', caliper: '#c1121f', reflect: .4 }) +
    `<div class="rain" style="--d:.42s"><svg width="510" height="400" aria-hidden="true"><rect width="510" height="400" fill="url(#pRain)"></rect></svg></div>` +
    `<div class="rain" style="--d:.6s;opacity:.6;transform:scale(1.4)"><svg width="510" height="400" aria-hidden="true"><rect width="510" height="400" fill="url(#pRain)"></rect></svg></div>` + scan });
}

// 6. Golden Hour: a cream rear-engine classic with an orange stripe on the coast road
{
  const hill = (base, amp, col, seedOff) => { let d = `M0 ${base}`; for (let x = 0; x <= 780; x += 65) { const t = (x % 390) / 390; d += ` L${x} ${r1(base - amp * (0.5 + 0.5 * Math.sin(t * Math.PI * 2 * 2 + seedOff)))}`; } return `<path d="${d} L780 220 L0 220 Z" fill="${col}"></path>`; };
  const palm = x => `<g transform="translate(${x} 0)"><path d="M0 186 C2 160 6 140 14 118" stroke="#1a0c14" stroke-width="3" fill="none"></path><path d="M14 118 C0 112 -10 116 -16 124 M14 118 C26 108 38 110 44 118 M14 118 C10 104 2 98 -6 98 M14 118 C22 102 32 98 40 100 M14 118 C14 106 18 98 24 94" stroke="#1a0c14" stroke-width="3" fill="none" stroke-linecap="round"></path></g>`;
  banners.push({ id: 'golden', name: 'Golden Hour', tier: 'Legendary', desc: 'A cream rear-engine classic with an orange stripe cruises the coast road at sunset.', html:
    `<div class="full" style="background:linear-gradient(#2b1b3d 0%,#7a2f5c 35%,#e0606a 58%,#ffa45c 74%,#ffd27a 84%)"></div>` +
    `<div class="abs pulse" style="left:230px;top:60px;width:140px;height:140px;border-radius:50%;background:radial-gradient(circle,#fff3c4 0,#ffd27a 22%,rgba(255,180,90,0) 65%);--d:3s;--o1:.8"></div>` +
    `<div class="strip" style="--d:30s"><svg width="780" height="220" viewBox="0 0 780 220" aria-hidden="true">${hill(150, 40, '#6b2f4a', 0.6)}</svg></div>` +
    `<div class="strip" style="--d:12s"><svg width="780" height="220" viewBox="0 0 780 220" aria-hidden="true">${hill(176, 22, '#3a1a2e', 2.1)}</svg></div>` +
    `<div class="abs" style="left:0;top:184px;width:390px;height:36px;background:#1a0c14"></div><div class="abs" style="left:0;top:184px;width:390px;height:2px;background:#ffb36b;opacity:.6"></div>` +
    `<div class="strip" style="--d:3.2s"><svg width="780" height="220" viewBox="0 0 780 220" aria-hidden="true">${palm(40)}${palm(250)}${palm(430)}${palm(640)}</svg></div>` +
    `<div class="abs bob" style="left:0;top:0;width:390px;height:220px;--d:1.1s;--by:-1px">${carSide({ x: 92, y: 132, w: 178, sym: 'cClassic', wheel: 'wDial', body: '#efe3c8', rim: 'rgba(120,60,30,.6)', stripe: '#ff7a1a', head: '#fff4d6', spinRear: 0.3, spinFront: 0.3, sky: ['#7a2f5c', '#ffa45c'], skyO: .2, groundO: .42, bounce: '#ffd27a', bounceO: .4, sweep: 2.6, sweepC: '#fff1c4', caliper: '#8a9099' })}</div>` + `<div class="abs pulse" style="left:0;top:129px;width:390px;height:2px;background:linear-gradient(90deg,rgba(255,233,176,0),rgba(255,233,176,.6) 77%,rgba(255,233,176,0));--d:3s;--o1:.4"></div>` + `<div class="abs pulse" style="left:0;top:0;width:390px;height:220px;--d:3s;--o1:.45">` + [[237, 118, 14, "rgba(255,210,122,.3)"], [184, 108, 24, "rgba(255,154,90,.2)"], [142, 100, 8, "rgba(255,243,196,.4)"], [100, 92, 34, "rgba(255,122,217,.13)"]].map(([x, y, sz, cl]) => `<span class="abs" style="left:${x - sz / 2}px;top:${y - sz / 2}px;width:${sz}px;height:${sz}px;border-radius:50%;background:${cl};border:1px solid rgba(255,240,200,.2)"></span>`).join("") + `</div>` + `<div class="strip" style="--d:.8s"><svg width="780" height="220" viewBox="0 0 780 220" aria-hidden="true" style="filter:blur(1.4px)">${[...Array(6)].map((_, i) => `<rect x="${i * 130 + 30}" y="172" width="8" height="48" rx="1.5" fill="#140a10"></rect><rect x="${i * 130 + 31}" y="176" width="6" height="4" rx="1" fill="#ffb36b"></rect>`).join("")}</svg></div>` + scan });
}

// 7. Apex Ascension: a gold-lined black wedge, gold rays, sparks rising
{
  let parts = '';
  for (let i = 0; i < 22; i++) { const s = r1(2 + rnd() * 3.5); parts += `<span class="abs rise2" style="left:${r1(rnd() * 390)}px;top:${r1(150 + rnd() * 80)}px;width:${s}px;height:${s}px;border-radius:50%;background:#ffe08a;box-shadow:0 0 6px 1px #ffd23f;--d:${r1(4 + rnd() * 4)}s;--dl:${r1(-rnd() * 8)}s;--po:${r1(0.5 + rnd() * 0.5)}"></span>`; }
  banners.push({ id: 'ascension', name: 'Apex Ascension', tier: 'Mythic', desc: 'Gold light rays turn behind a gold-lined wedge supercar on gold mesh wheels; sparks rise.', html:
    `<div class="full" style="background:radial-gradient(ellipse at 50% 85%,#2a1f07 0,#0b0905 55%,#050403 100%)"></div>` +
    `<div class="abs sp" style="--d:40s;left:-155px;top:-110px;width:700px;height:700px;border-radius:50%;opacity:.4;background:repeating-conic-gradient(rgba(255,210,63,.55) 0 4deg,rgba(255,210,63,0) 4deg 15deg);-webkit-mask:radial-gradient(circle,#000 0,rgba(0,0,0,.6) 30%,transparent 60%);mask:radial-gradient(circle,#000 0,rgba(0,0,0,.6) 30%,transparent 60%)"></div>` +
    parts +
    `<div class="abs" style="left:40px;top:184px;width:310px;height:2px;background:linear-gradient(90deg,rgba(200,169,122,0),#e6c56f,rgba(200,169,122,0))"></div>` +
    carSide({ x: 80, y: 108, w: 230, sym: 'cWedge', wheel: 'wMesh', body: '#0d0b07', rim: '#e6c56f', head: '#fff1b8', sky: ['#2a1f07', '#e6c56f'], skyO: .48, bounce: '#ffd23f', bounceO: .6, sweep: 4.5, sweepC: '#fff1b8', caliper: '#ffd23f', reflect: .36 }) +
    `<div class="abs" style="left:0;top:0;width:390px;height:220px;overflow:hidden"><div class="abs sweep" style="--d:4.5s;left:0;top:-40px;width:70px;height:300px;background:linear-gradient(90deg,rgba(255,240,190,0),rgba(255,240,190,.22),rgba(255,240,190,0))"></div></div>` +
    `<div class="abs" style="left:183px;top:22px"><svg viewBox="0 0 28 22" width="24" height="19" aria-hidden="true"><path d="M14 0 L28 20 L20 20 L14 11 L8 20 L0 20 Z" fill="#ffd23f"></path></svg></div>` + scan });
}


/* ===================================================== v4 additions */
// 9. Wheelman: a 70s wood-rim racing wheel with drilled spokes; you are the horn
{
  let spokes = '', rivets = '', grain = '';
  for (const a of [90, 180, 270]) spokes += `<g transform="rotate(${a} 90 90)"><rect x="82" y="25" width="16" height="22" rx="2" fill="url(#gSteel)" stroke="#4a4f57" stroke-width=".8"></rect><circle cx="90" cy="31" r="2.6" fill="#16171b"></circle><circle cx="90" cy="39" r="2.6" fill="#16171b"></circle></g>`;
  for (let i = 0; i < 18; i++) { const [x, y] = polar(i * 20 + 10, 61.5); rivets += `<circle cx="${r1(x)}" cy="${r1(y)}" r="1.4" fill="#e6c56f"></circle>`; }
  [[65.5, '3 5 8 4'], [68, '10 3 4 6'], [70.5, '6 4 12 3'], [73, '4 7 9 2'], [75, '12 5 3 4']].forEach(([r, da]) => grain += `<circle cx="90" cy="90" r="${r}" fill="none" stroke="#3a1d0a" stroke-opacity=".45" stroke-width=".7" stroke-dasharray="${da}"></circle>`);
  const [h1x, h1y] = polar(-62, 73.5), [h2x, h2y] = polar(-14, 73.5);
  decos.push({ id: 'wheelman', name: 'Wheelman', tier: 'Legendary', desc: 'A 70s wood-rim racing wheel with drilled alloy spokes turns in your hands. You are the horn.', html:
    `<div class="L bk pulse" style="--d:2.6s;--o1:.4;border-radius:50%;background:radial-gradient(circle,rgba(255,150,60,0) 52%,rgba(255,150,60,.35) 62%,rgba(255,150,60,0) 74%)"></div>` +
    `<div class="L bk sway">${svgL(spokes +
      `<circle cx="90" cy="90" r="61.5" fill="none" stroke="url(#gSteel)" stroke-width="4"></circle>${rivets}` +
      `<circle cx="90" cy="90" r="70" fill="none" stroke="url(#gWood)" stroke-width="13"></circle>${grain}` +
      `<circle cx="90" cy="90" r="76.5" fill="none" stroke="#2a1405" stroke-width="1"></circle><circle cx="90" cy="90" r="63.5" fill="none" stroke="#2a1405" stroke-width="1"></circle>` +
      `<rect x="86" y="13" width="8" height="14" fill="#ffd23f" stroke="#7a5a10" stroke-width=".6"></rect>` +
      `<path d="M${r1(h1x)} ${r1(h1y)} A73.5 73.5 0 0 1 ${r1(h2x)} ${r1(h2y)}" fill="none" stroke="#fff" stroke-opacity=".35" stroke-width="2" stroke-linecap="round"></path>`)}</div>` });
}

// 10. Redline: you sit in an 80s tachometer; the needle revs, the shift light flashes
{
  const rpmA = r => -135 + r * 33.75;
  let ticks = '', nums = '';
  for (let r = 0; r <= 8.001; r += 0.5) {
    const a = rpmA(r), major = Math.abs(r - Math.round(r)) < 0.01, red = r >= 6.5;
    const [x1, y1] = polar(a, major ? 66 : 72), [x2, y2] = polar(a, 80);
    ticks += `<line x1="${r1(x1)}" y1="${r1(y1)}" x2="${r1(x2)}" y2="${r1(y2)}" stroke="${red ? '#ff2a3d' : '#f4f4f2'}" stroke-width="${major ? 2.4 : 1.2}"></line>`;
    if (major && r > 0) { const [nx, ny] = polar(a, 58); nums += `<text x="${r1(nx)}" y="${r1(ny + 3.2)}" text-anchor="middle" font-family="Manrope,system-ui,sans-serif" font-weight="800" font-size="9" fill="${red ? '#ff2a3d' : '#f4f4f2'}">${Math.round(r)}</text>`; }
  }
  const [rz1x, rz1y] = polar(rpmA(6.5), 76), [rz2x, rz2y] = polar(rpmA(8), 76);
  decos.push({ id: 'redline', name: 'Redline', tier: 'Epic', desc: 'You sit in an 80s tachometer: the needle revs to the redline through the gears, the shift light flashes.', html:
    svgL(`<circle cx="90" cy="90" r="86" fill="#0b0b0e"></circle><circle cx="90" cy="90" r="86" fill="none" stroke="url(#gSteel)" stroke-width="5"></circle><circle cx="90" cy="90" r="83" fill="none" stroke="#000" stroke-width="1"></circle>` +
      `<path d="M${r1(rz1x)} ${r1(rz1y)} A76 76 0 0 1 ${r1(rz2x)} ${r1(rz2y)}" fill="none" stroke="#ff2a3d" stroke-opacity=".35" stroke-width="9"></path>${ticks}${nums}` +
      `<text x="90" y="153" text-anchor="middle" font-family="Manrope,system-ui,sans-serif" font-weight="700" font-size="6.5" letter-spacing=".12em" fill="#9a9aa2">×1000 R/MIN</text>`, 'bk') +
    svgL(`<circle cx="90" cy="165" r="9" fill="#ff2a3d" filter="url(#fBlur4)"></circle><circle cx="90" cy="165" r="4.5" fill="#ff2a3d"></circle><circle cx="89" cy="164" r="1.6" fill="#ffd0d5"></circle>`, 'bk shift') +
    svgL(`<circle cx="90" cy="165" r="4.5" fill="none" stroke="#4a1016" stroke-width="1"></circle>`, 'bk') +
    `<div class="L fr needle" style="transform:rotate(70deg)">${svgL(`<path d="M88.2 10 L91.8 10 L93 44 L87 44 Z" fill="#ff7a1a" filter="url(#fBlur2)" opacity=".8"></path><path d="M88.6 10 L91.4 10 L92.4 44 L87.6 44 Z" fill="#ff8a2a"></path><path d="M89.6 11 L90.4 11 L90.6 40 L89.4 40 Z" fill="#ffe0b8"></path>`)}</div>` });
}

// Night Drive: the view from the driver's seat of an 80s coupe at night
{
  let lamps = '';
  for (const x of [40, 230, 430, 620]) lamps += `<div class="abs" style="left:${x}px;top:-34px;width:130px;height:96px;border-radius:50%;background:radial-gradient(ellipse,rgba(255,170,80,.6) 0,rgba(255,150,60,.2) 40%,rgba(255,150,60,0) 70%)"></div>`;
  let city = '';
  for (let x = 40; x < 350; x += 14 + Math.floor(rnd() * 10)) { const h = 6 + rnd() * 22; city += `<rect x="${x}" y="${r1(94 - h)}" width="${r1(10 + rnd() * 10)}" height="${r1(h)}" fill="#0a0a14"></rect>`; if (rnd() < 0.7) city += `<rect x="${x + 3}" y="${r1(94 - h + 3)}" width="2" height="2" fill="#ffd88a" fill-opacity=".7"></rect>`; }
  let ticks = '';
  for (const [cx, red] of [[100, false], [164, true]]) for (let i = 0; i <= 10; i++) { const a = -135 + i * 27, [x1, y1] = polar(a, 18, cx, 154), [x2, y2] = polar(a, 22.5, cx, 154); ticks += `<line x1="${r1(x1)}" y1="${r1(y1)}" x2="${r1(x2)}" y2="${r1(y2)}" stroke="${red && i > 7 ? '#ff2a3d' : '#ff9a3d'}" stroke-width="${i % 2 ? 1 : 1.8}"></line>`; }
  const needle = (cx, d, dl, rest) => `<div class="abs needle" style="left:${cx - 25}px;top:129px;width:50px;height:50px;--d:${d}s;--dl:${dl}s;transform:rotate(${rest}deg)"><svg viewBox="0 0 50 50" width="50" height="50" aria-hidden="true"><path d="M24 25 L25 5 L26 25 Z" fill="#ff5a1f"></path><circle cx="25" cy="25" r="3" fill="#222"></circle></svg></div>`;
  const reel = x => `<svg class="abs sp" style="left:${x - 5}px;top:174px;width:10px;height:10px;--d:1.4s" viewBox="-5 -5 10 10" aria-hidden="true"><circle r="4.6" fill="#f4f0e4"></circle><circle r="1.6" fill="#111"></circle>${[0, 60, 120, 180, 240, 300].map(a => `<rect transform="rotate(${a})" x="-.5" y="-3.8" width="1" height="1.6" fill="#111"></rect>`).join('')}</svg>`;
  let eq = '';
  for (let i = 0; i < 5; i++) eq += `<span class="abs eq" style="left:${336 + i * 5}px;top:147px;width:3px;height:15px;background:#4dffb0;--d:${r1(0.25 + rnd() * 0.35)}s;--dl:${r1(-rnd())}s"></span>`;
  banners.push({ id: 'nightdrive', name: 'Night Drive', tier: 'Mythic', desc: 'From the driver’s seat of an 80s coupe: orange gauges, a cassette playing, fuzzy dice swinging, the city road rushing in.', html:
    `<div class="full" style="background:linear-gradient(#03040b 0%,#10163a 34%,#3a1d4a 40%,#ff5fa2 42.6%,#120d18 43.6%)"></div>` +
    `<svg class="full" viewBox="0 0 390 220" aria-hidden="true">${city}</svg>` +
    `<div class="plane" style="top:94px;--pv:260px;--rx3:80deg;background:linear-gradient(#1e1e26,#0d0d11 50%)"><div class="abs" style="left:360px;top:0;width:3px;height:100%;background:#ffd27a;opacity:.45"></div><div class="abs" style="left:640px;top:0;width:3px;height:100%;background:#ffd27a;opacity:.45"></div><div class="mv" style="top:-50px;height:520px;--d:.3s;--step:50px"><div class="abs" style="left:470px;top:0;width:5px;height:100%;background:repeating-linear-gradient(#f4f4f2 0 22px,transparent 22px 50px)"></div></div></div>` +
    `<div class="abs pulse" style="left:186px;top:94px;width:26px;height:10px;--d:1.1s;--o1:.55"><span class="abs" style="left:0;top:2px;width:6px;height:4px;border-radius:2px;background:#ff2a3d;box-shadow:0 0 8px 2px rgba(255,42,61,.8)"></span><span class="abs" style="left:20px;top:2px;width:6px;height:4px;border-radius:2px;background:#ff2a3d;box-shadow:0 0 8px 2px rgba(255,42,61,.8)"></span></div>` +
    `<div class="strip" style="--d:1.3s">${lamps}</div>` + `<div class="abs onc" style="left:166px;top:90px;width:34px;height:12px"><span class="abs" style="left:0;top:3px;width:8px;height:6px;border-radius:50%;background:#fff;box-shadow:0 0 10px 4px rgba(255,251,230,.9)"></span><span class="abs" style="left:24px;top:3px;width:8px;height:6px;border-radius:50%;background:#fff;box-shadow:0 0 10px 4px rgba(255,251,230,.9)"></span></div>` +
    `<svg class="full" viewBox="0 0 390 220" aria-hidden="true">` +
      `<path d="M0 0 L390 0 L390 20 Q195 6 0 20 Z" fill="#08080b"></path>` +
      `<path d="M0 0 L60 16 L30 138 L0 146 Z" fill="#0b0b0f"></path><path d="M390 0 L330 16 L360 138 L390 146 Z" fill="#0b0b0f"></path>` +
      `<path d="M60 16 L30 138 M330 16 L360 138" stroke="#fff" stroke-opacity=".08" stroke-width="1.2"></path>` +
      `<path d="M0 144 Q60 126 195 124 Q330 126 390 144 L390 220 L0 220 Z" fill="url(#gDash)"></path>` +
      `<path d="M0 144 Q60 126 195 124 Q330 126 390 144" fill="none" stroke="#fff" stroke-opacity=".12" stroke-width="1.2"></path>` +
      `<path d="M56 140 Q130 118 208 140 L208 196 L56 196 Z" fill="#050507"></path>` +
      `<circle cx="100" cy="154" r="25" fill="#0c0c10" stroke="#2c2c33" stroke-width="2"></circle><circle cx="164" cy="154" r="25" fill="#0c0c10" stroke="#2c2c33" stroke-width="2"></circle>` +
      ticks +
      `<text x="100" y="172" text-anchor="middle" font-family="Manrope,system-ui,sans-serif" font-weight="700" font-size="5" fill="#ff9a3d" fill-opacity=".8">KM/H</text><text x="164" y="172" text-anchor="middle" font-family="Manrope,system-ui,sans-serif" font-weight="700" font-size="5" fill="#ff9a3d" fill-opacity=".8">×1000</text>` +
      `<rect x="250" y="134" width="120" height="70" rx="6" fill="#0d0d11" stroke="#2a2a30"></rect>` +
      `<rect x="256" y="140" width="108" height="56" rx="3" fill="#121216" stroke="#8a9099" stroke-width="1"></rect>` +
      `<rect x="262" y="146" width="66" height="16" rx="2" fill="#03140e"></rect><text x="267" y="158" font-family="Manrope,system-ui,sans-serif" font-weight="800" font-size="9.5" letter-spacing=".06em" fill="#4dffb0">FM 88.5</text><circle cx="322" cy="150" r="1.4" fill="#ff4a4a"></circle>` +
      `<rect x="262" y="166" width="96" height="24" rx="3" fill="#050507"></rect><rect x="268" y="168" width="84" height="20" rx="1.5" fill="#e8e2d0"></rect><rect x="268" y="168" width="84" height="3.5" fill="#ff7a1a"></rect><rect x="283" y="173" width="54" height="11" rx="5.5" fill="#26262b"></rect>` +
      `<circle cx="270" cy="200" r="2.6" fill="#8a9099"></circle><circle cx="350" cy="200" r="2.6" fill="#8a9099"></circle>` +
      `<path d="M195 0 L195 13" stroke="#1a1a1f" stroke-width="4"></path><rect x="158" y="11" width="74" height="21" rx="6" fill="#0d0d12" stroke="#2a2a30" stroke-width="1.2"></rect>` +
      `<circle cx="187" cy="22" r="2" fill="#fff8d6" fill-opacity=".6"></circle><circle cx="203" cy="22" r="2" fill="#fff8d6" fill-opacity=".6"></circle><path d="M162 14 L176 14 L168 30 L162 30 Z" fill="#fff" fill-opacity=".06"></path>` +
    `</svg>` +
    `<div class="abs pulse" style="left:66px;top:120px;width:132px;height:70px;border-radius:50%;background:radial-gradient(ellipse,rgba(255,140,40,.22),rgba(255,140,40,0) 70%);--d:2.4s;--o1:.6"></div>` +
    `<div class="abs" style="left:250px;top:136px;width:90px;height:36px;border-radius:50%;background:radial-gradient(ellipse,rgba(77,255,176,.18),rgba(77,255,176,0) 70%)"></div>` +
    needle(100, 5, 0, 40) + needle(164, 4, -1, 70) + reel(296) + reel(324) + eq +
    `<div class="abs swing" style="left:206px;top:31px;width:26px;height:52px;--d:1.4s"><svg viewBox="0 0 26 52" width="26" height="52" aria-hidden="true"><path d="M13 0 L7 22 M13 0 L19 30" stroke="#e8e2d0" stroke-width=".8"></path>` +
      `<g transform="rotate(-12 7 28)"><rect x="1" y="22" width="12" height="12" rx="3" fill="#ff5fa2" stroke="#ff9ccb" stroke-width="2" stroke-dasharray="1 1.4"></rect><circle cx="4.5" cy="25.5" r="1.1" fill="#fff"></circle><circle cx="7" cy="28" r="1.1" fill="#fff"></circle><circle cx="9.5" cy="30.5" r="1.1" fill="#fff"></circle></g>` +
      `<g transform="rotate(14 19 36)"><rect x="13" y="30" width="12" height="12" rx="3" fill="#ff5fa2" stroke="#ff9ccb" stroke-width="2" stroke-dasharray="1 1.4"></rect><circle cx="16.5" cy="33.5" r="1.1" fill="#fff"></circle><circle cx="21.5" cy="38.5" r="1.1" fill="#fff"></circle><circle cx="16.5" cy="38.5" r="1.1" fill="#fff"></circle><circle cx="21.5" cy="33.5" r="1.1" fill="#fff"></circle></g></svg></div>` +
    `<div class="abs sway2" style="left:0;top:0;width:390px;height:220px;transform-origin:131px 300px"><svg class="full" viewBox="0 0 390 220" aria-hidden="true"><circle cx="131" cy="300" r="116" fill="none" stroke="#141418" stroke-width="20"></circle><circle cx="131" cy="300" r="116" fill="none" stroke="#34343c" stroke-width="1" stroke-dasharray="2 3"></circle><circle cx="131" cy="300" r="126" fill="none" stroke="#fff" stroke-opacity=".1" stroke-width="1"></circle><rect x="127" y="174" width="8" height="20" fill="#ffd23f"></rect></svg></div>` + `<div class="full cab" style="background:radial-gradient(ellipse at 12% 40%,rgba(255,251,230,.38),rgba(255,251,230,0) 62%)"></div>` +
    scan });
}

// Digital Dash: an 80s fluorescent digital dashboard and tape deck
{
  let tach = '', nums = '';
  for (let i = 0; i < 28; i++) {
    const a = -44 + (i * 88) / 27, col = i < 18 ? '#33e1ff' : i < 24 ? '#ffd23f' : '#ff2a3d';
    tach += `<g transform="rotate(${r1(a)} 195 262)"><g class="seg" style="--d:2.6s;--dl:${r1(i * 0.05)}s${i < 17 ? ';opacity:1' : ';opacity:.1'}"><rect x="190" y="46" width="10" height="${r1(16 + i * 0.4)}" rx="1.5" fill="${col}" filter="url(#fBlur2)" opacity=".8"></rect><rect x="190.5" y="46" width="9" height="${r1(16 + i * 0.4)}" rx="1.5" fill="${col}"></rect></g></g>`;
    tach += `<g transform="rotate(${r1(a)} 195 262)"><rect x="190.5" y="46" width="9" height="${r1(16 + i * 0.4)}" rx="1.5" fill="${col}" opacity=".08"></rect></g>`;
  }
  for (let k = 0; k <= 8; k++) { const a = -44 + (k * 88) / 8, [x, y] = polar(a, 224, 195, 262); nums += `<text x="${r1(x)}" y="${r1(y)}" text-anchor="middle" font-family="Manrope,system-ui,sans-serif" font-weight="800" font-size="8" fill="#33e1ff" fill-opacity=".7">${k}</text>`; }
  let boost = '';
  for (let i = 0; i < 10; i++) boost += `<span class="abs seg" style="left:14px;top:${160 - i * 10}px;width:20px;height:7px;border-radius:1.5px;background:${i < 7 ? '#ffb03a' : '#ff2a3d'};box-shadow:0 0 6px ${i < 7 ? '#ff9a1f' : '#ff2a3d'};--d:1.3s;--dl:${r1(i * 0.06)}s;opacity:${i < 6 ? 1 : 0.1}"></span><span class="abs" style="left:14px;top:${160 - i * 10}px;width:20px;height:7px;border-radius:1.5px;background:#ffb03a;opacity:.08"></span>`;
  const title = 'SIDE A · TRACK 04 · NIGHT CRUISE · APEX FM · ';
  banners.push({ id: 'digidash', name: 'Digital Dash', tier: 'Legendary', desc: 'An 80s fluorescent dashboard: the bar-graph tacho sweeps, the boost climbs, the tape deck plays.', html:
    `<div class="full" style="background:radial-gradient(ellipse at 50% 40%,#0d1424 0,#05070d 75%)"></div>` +
    `<div class="full" style="background:repeating-linear-gradient(90deg,rgba(51,225,255,.04) 0 1px,rgba(0,0,0,0) 1px 12px),repeating-linear-gradient(rgba(51,225,255,.04) 0 1px,rgba(0,0,0,0) 1px 12px)"></div>` +
    `<svg class="full" viewBox="0 0 390 220" aria-hidden="true">${tach}${nums}</svg>` +
    `<div class="abs" style="left:117px;top:86px;width:156px;text-align:center;font-weight:800;font-size:58px;line-height:1;letter-spacing:.04em;color:#33e1ff;opacity:.07">888</div>` +
    `<div class="abs pulse" style="left:117px;top:86px;width:156px;text-align:center;font-weight:800;font-size:58px;line-height:1;letter-spacing:.04em;color:#7ff0ff;text-shadow:0 0 14px rgba(51,225,255,.9);--d:1.6s;--o1:.85">124</div>` +
    `<div class="abs" style="left:117px;top:146px;width:156px;text-align:center;font-weight:800;font-size:9px;letter-spacing:.3em;color:#33e1ff;opacity:.75">KM/H</div>` +
    boost + `<div class="abs" style="left:6px;top:172px;width:36px;text-align:center;font-weight:800;font-size:7px;letter-spacing:.14em;color:#ffb03a">BOOST</div>` +
    `<div class="abs" style="left:332px;top:126px;width:44px;height:44px;border:1.5px solid rgba(255,210,63,.6);border-radius:6px"></div><div class="abs" style="left:332px;top:131px;width:44px;text-align:center;font-weight:800;font-size:32px;line-height:1;color:#ffd23f;text-shadow:0 0 10px rgba(255,210,63,.8)">5</div><div class="abs" style="left:332px;top:174px;width:44px;text-align:center;font-weight:800;font-size:7px;letter-spacing:.18em;color:#ffd23f">GEAR</div>` +
    `<div class="abs shift" style="left:326px;top:24px;width:32px;height:14px;border-radius:3px;background:#ff2a3d;box-shadow:0 0 12px 3px rgba(255,42,61,.8);--d:2.6s;font-weight:800;font-size:8px;line-height:14px;text-align:center;color:#fff;letter-spacing:.1em">SHIFT</div>` +
    `<div class="abs blink" style="left:24px;top:24px;width:44px;height:14px;border-radius:3px;border:1px solid #ffb03a;font-weight:800;font-size:8px;line-height:14px;text-align:center;color:#ffb03a;letter-spacing:.1em;--d:1.8s">TURBO</div>` +
    `<div class="abs" style="left:60px;top:178px;width:270px;height:32px;border-radius:5px;background:linear-gradient(#2a2c32,#121317);border:1px solid #5a5f68"></div>` +
    `<div class="abs" style="left:68px;top:184px;width:70px;height:20px;border-radius:3px;background:#050507"></div>` +
    `<div class="abs" style="left:72px;top:186px;width:62px;height:16px;border-radius:2px;background:#e8e2d0"></div><div class="abs" style="left:72px;top:186px;width:62px;height:3px;background:#33e1ff"></div><div class="abs" style="left:83px;top:190px;width:40px;height:9px;border-radius:4.5px;background:#26262b"></div>` +
    `<svg class="abs sp" style="left:85px;top:190px;width:9px;height:9px;--d:1.4s" viewBox="-5 -5 10 10" aria-hidden="true"><circle r="4.6" fill="#f4f0e4"></circle><circle r="1.6" fill="#111"></circle><rect x="-.5" y="-3.8" width="1" height="1.6" fill="#111"></rect><rect transform="rotate(120)" x="-.5" y="-3.8" width="1" height="1.6" fill="#111"></rect><rect transform="rotate(240)" x="-.5" y="-3.8" width="1" height="1.6" fill="#111"></rect></svg>` +
    `<svg class="abs sp" style="left:112px;top:190px;width:9px;height:9px;--d:1.4s" viewBox="-5 -5 10 10" aria-hidden="true"><circle r="4.6" fill="#f4f0e4"></circle><circle r="1.6" fill="#111"></circle><rect x="-.5" y="-3.8" width="1" height="1.6" fill="#111"></rect><rect transform="rotate(120)" x="-.5" y="-3.8" width="1" height="1.6" fill="#111"></rect><rect transform="rotate(240)" x="-.5" y="-3.8" width="1" height="1.6" fill="#111"></rect></svg>` +
    `<div class="abs" style="left:146px;top:184px;width:176px;height:20px;border-radius:3px;background:#03140e;overflow:hidden"><div class="abs mq" style="left:0;top:0;white-space:nowrap;font-weight:800;font-size:10px;line-height:20px;letter-spacing:.12em;color:#4dffb0;--d:9s">${title}${title}${title}${title}</div></div>` +
    scan });
}
banners.splice(2, 0, ...banners.splice(-2));


export const premium = { decos, banners, defs, css: css + css3 + css4 + css5 };
