/* One visual identity from the live game to the reveal and saved result. */
(() => {
  'use strict';
  const COLORS = ['#ffd460','#f89b9d','#77deda','#c0a2ff','#b6e67e','#f3acd8','#88bafa','#ffb074'];
  const MODES = ['wheel','ball','duck','line','circle','dual'];
  const hex = value => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
  const index = value => Number.isInteger(value) && value >= 0 ? value % COLORS.length : 0;
  function decorate(entry) {
    if (!entry || typeof entry !== 'object') return entry;
    const i = index(Number.isInteger(entry.colorIndex) ? entry.colorIndex : entry.id);
    return { ...entry, colorIndex:i, color:hex(entry.color) ? entry.color.toLowerCase() : COLORS[i] };
  }
  function normalize(raw, fallback = {}) {
    const e = decorate(fallback.entry || {id:0});
    if (raw != null && (typeof raw !== 'object' || Array.isArray(raw))) throw Error('Invalid winner appearance.');
    if (raw && (!MODES.includes(raw.mode) || !hex(raw.color))) throw Error('Invalid winner game or color.');
    if (raw?.prizeColor != null && !hex(raw.prizeColor)) throw Error('Invalid prize color.');
    if (raw?.colorIndex != null && (!Number.isInteger(raw.colorIndex) || raw.colorIndex < 0 || raw.colorIndex >= COLORS.length)) throw Error('Invalid winner color index.');
    return { version:1, mode:raw?.mode || (MODES.includes(fallback.mode) ? fallback.mode : 'ball'),
      color:raw?.color?.toLowerCase() || e.color, colorIndex:index(raw?.colorIndex ?? e.colorIndex),
      ...(raw?.prizeColor ? {prizeColor:raw.prizeColor.toLowerCase(),prizeColorIndex:index(raw.prizeColorIndex)} : {}) };
  }
  function capture(sc, entry, prize, options = {}) {
    const e = decorate(entry), mode = sc?.mode || options.mode || 'ball';
    let color=e.color, colorIndex=e.colorIndex;
    if(mode==='wheel'||mode==='dual') color=options.wheelColor || color;
    if(mode==='ball') {
      const ball=sc?.ballMachine?.balls?.find(b=>b.id===entry?.id);
      if(ball) {color=ball.color || color;colorIndex=index(ball.colorIndex);}
    }
    if(mode==='duck') {
      const hit=sc?.duckHitboxes?.find(b=>b.entry.id===entry?.id);
      if(hit) {color=hit.racer?.color || hit.color || color;colorIndex=index(hit.entry.colorIndex ?? colorIndex);}
    }
    if(mode==='circle') {
      const ball=sc?.physics?.balls?.find(b=>b.entry.id===entry?.id);
      if(ball) {color=ball.color || ball.entry.color || color;colorIndex=index(ball.entry.colorIndex ?? colorIndex);}
    }
    return normalize({mode,color,colorIndex,...(prize?{prizeColor:options.prizeColor || decorate(prize).color,prizeColorIndex:decorate(prize).colorIndex}:{})});
  }
  function ink(color) {
    const rgb=[1,3,5].map(i=>parseInt(color.slice(i,i+2),16));
    return rgb[0]*.299+rgb[1]*.587+rgb[2]*.114>155 ? '#152c3b' : '#ffffff';
  }
  function lines(context, text, width) {
    const out=[];let line='';
    for(const word of String(text).split(/\s+/)) {
      if(context.measureText(word).width>width) {
        if(line){out.push(line);line='';}
        for(const letter of word) {if(line && context.measureText(line+letter).width>width){out.push(line);line='';}line+=letter;}
      } else if(line && context.measureText(line+' '+word).width>width) {out.push(line);line=word;}
      else line+=(line?' ':'')+word;
    }
    if(line)out.push(line);
    return out;
  }
  function textBlock(c,value,x,y,width,height,max,color) {
    let lo=7,hi=max,size=7,rows=[String(value)];
    for(let i=0;i<13;i++) {
      const next=(lo+hi)/2;c.font=`900 ${next}px system-ui`;
      const test=lines(c,value,width);
      if(test.length*next*1.08<=height&&test.every(row=>c.measureText(row).width<=width)){size=next;rows=test;lo=next;}else hi=next;
    }
    c.font=`900 ${size}px system-ui`;c.fillStyle=color;c.textAlign='center';c.textBaseline='middle';
    rows.forEach((row,i)=>c.fillText(row,x,y+(i-(rows.length-1)/2)*size*1.08,width));
    return {fontSize:size,rows};
  }
  function round(c,x,y,w,h,r,fill) {c.beginPath();c.roundRect(x,y,w,h,r);c.fillStyle=fill;c.fill();}
  function paint(c,width,height,name,appearance) {
    const a=normalize(appearance),mode=a.mode;
    c.clearRect(0,0,width,height);
    c.save();c.scale(width/400,height/360);
    let textLayout;
    if(mode==='duck') {
      const sprite=typeof duckSprite==='function'?duckSprite(a.colorIndex,a.color):null;
      if(sprite)c.drawImage(sprite,18,8,364,243);
      round(c,24,265,352,78,18,'#fffdf5');
      c.strokeStyle=a.color;c.lineWidth=5;c.stroke();
      textLayout=textBlock(c,name,200,304,322,60,56,'#18313d');
    } else if(mode==='ball'||mode==='circle') {
      const radius=166,cx=200,cy=179;
      const g=c.createRadialGradient(cx-60,cy-70,0,cx,cy,radius);
      g.addColorStop(0,'#fffdf6');g.addColorStop(.26,a.color);g.addColorStop(.72,a.color);g.addColorStop(1,'#34445a');
      c.beginPath();c.arc(cx,cy,radius,0,Math.PI*2);c.fillStyle=g;c.fill();
      c.beginPath();c.arc(cx,cy,radius*.76,0,Math.PI*2);c.fillStyle='#fffdf7';c.fill();
      c.strokeStyle='#ffffff88';c.lineWidth=2;c.stroke();
      const numeric=/^\d+$/.test(name);
      textLayout=textBlock(c,name,cx,cy,numeric?218:182,numeric?145:170,numeric?162:80,'#182b3c');
    } else {
      const hanging=mode==='line',top=hanging?78:44;
      if(hanging){c.strokeStyle=a.color;c.lineWidth=8;c.beginPath();c.moveTo(200,0);c.lineTo(200,top+10);c.stroke();}
      round(c,20,top+7,360,267,20,'#00000020');
      round(c,20,top,360,267,20,a.color);
      c.strokeStyle='#ffffff66';c.lineWidth=3;c.stroke();
      c.fillStyle=ink(a.color);c.textAlign='center';c.textBaseline='middle';c.font='800 19px system-ui';
      c.fillText(mode==='line'?'SURVIVING ENTRY':mode==='dual'?'SELECTED ENTRY':'WINNING SEGMENT',200,top+37,320);
      textLayout=textBlock(c,name,200,top+154,314,163,100,ink(a.color));
    }
    c.restore();return {mode,color:a.color,label:String(name),...textLayout};
  }
  function element(name,appearance,options={}) {
    const a=normalize(appearance),wrap=document.createElement('div');
    wrap.className='winner-art';wrap.dataset.mode=a.mode;wrap.dataset.color=a.color;
    wrap.style.setProperty('--entry-color',a.color);
    const canvas=document.createElement('canvas');canvas.width=600;canvas.height=540;
    canvas.setAttribute('aria-hidden','true');
    paint(canvas.getContext('2d'),canvas.width,canvas.height,String(name),a);
    wrap.append(canvas);wrap.title=String(name);
    if(options.placeholder)wrap.classList.add('is-placeholder');
    return wrap;
  }
  window.WinnerVisuals={COLORS,decorate,normalize,capture,paint,element,ink};
})();
