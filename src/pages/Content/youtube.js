// Read only the transcript the viewer has opened. No caption requests or storage.
export function installCaptions(enabled,auto) {
  let cleanup, player, video, url;
  function reset() {
    cleanup?.();
    cleanup = player = video = url = undefined;
  }
  function attach(root, media) {
    player=root;
    video=media;
    url=new URL(location.href).searchParams.get('v');
    const control=document.createElement('button');
    control.type='button';
    control.textContent='Vaulto CC';
    control.style.cssText='position:absolute;z-index:58;top:12%;right:2%;font:600 14px system-ui;color:white;background:#14213ee6;border:1px solid #ffffff80;border-radius:10px;padding:7px 12px;cursor:pointer';
    const box=document.createElement('div');
    box.style.cssText='position:absolute;z-index:57;bottom:17%;left:6%;width:88%;pointer-events:none;text-align:center;line-height:1.5';
    const line=document.createElement('span');
    line.dir='auto';
    line.dataset.vaultoSubtitle='';
    line.style.cssText='pointer-events:auto;background:#060a15ed;color:white;font:500 clamp(16px,2vw,36px)/1.5 system-ui;box-decoration-break:clone;-webkit-box-decoration-break:clone;padding:2px 6px;cursor:help;overflow-wrap:anywhere;user-select:text';
    box.append(line);
    let active=false, rows=[], previous='';

    function draw() {
      const t=media.currentTime;
      const ad=root.classList.contains('ad-showing');
      control.hidden=ad || !rows.length || (root.classList.contains('ytp-autohide') && !control.matches(':focus'));
      let value='';
      if(active && !ad && !media.ended && !root.querySelector('.ytp-caption-segment:not(:empty)')) {
        let low=0,high=rows.length;
        while(low<high) {
          const mid=(low+high)>>1;
          if(rows[mid].start<=t) low=mid+1;
          else high=mid;
        }
        const row=rows[low-1];
        if(row && t-row.start<15) value=row.text;
      }
      if(line.textContent!==value) line.textContent=value;
      box.hidden=!value;
    }
    function toggle(e) {
      if(e && !e.isTrusted) return;
      e?.stopPropagation();
      active=!active;
      control.setAttribute('aria-pressed',String(active));
      control.style.background=active?'#2156ce':'#14213ee6';
      draw();
    }
    control.setAttribute('aria-pressed','false');
    control.title=/^ru/.test(navigator.language)?'Показать расшифровку поверх видео · Alt/Option + клик по слову':'Show transcript over video · Alt/Option-click a word';
    control.onclick=toggle;
    for(const event of ['click','dblclick','mousedown','mouseup']) {
      box.addEventListener(event,e=>e.stopPropagation());
      control.addEventListener(event,e=>e.stopPropagation());
    }
    function refresh() {
      const nodes=document.querySelectorAll('transcript-segment-view-model,ytd-transcript-segment-renderer');
      const signature=nodes.length && [nodes.length,nodes[0].textContent,nodes[nodes.length-1].textContent].join('|');
      if(nodes.length && signature!==previous) {
        previous=signature;
        const next=[];
        for(const node of nodes) {
          const stamp=node.querySelector('.ytwTranscriptSegmentViewModelTimestamp,.segment-timestamp')?.textContent.trim();
          // Linked entity names remove role=text from the containing span.
          const text=node.querySelector(':scope > .ytAttributedStringHost, [role=text], .segment-text')?.textContent.trim();
          if(!text || !/^\d+(:\d{2}){1,2}$/.test(stamp)) continue;
          const start=stamp.split(':').reduce((sum,n)=>sum*60+Number(n),0);
          if(next.at(-1)?.start===start) next.at(-1).text+=' '+text;
          else next.push({start,text});
        }
        if(next.length) rows=next.sort((a,b)=>a.start-b.start);
      }
      draw();
      if(rows.length && !control.isConnected) {
        root.append(box,control);
        if(auto() && !active)toggle();
      }
    }
    const events=['timeupdate','seeked','seeking','ended','play','pause'];
    for(const name of events) media.addEventListener(name,draw);
    const observer=new MutationObserver(draw);
    observer.observe(root,{attributes:true,attributeFilter:['class']});
    refresh();
    cleanup=()=>{
      observer.disconnect();
      for(const name of events) media.removeEventListener(name,draw);
      box.remove();
      control.remove();
    };
    return refresh;
  }
  let refresh;
  document.addEventListener('yt-navigate-start',reset);
  setInterval(()=>{
    const root=enabled() && location.pathname==='/watch' && document.getElementById('movie_player');
    const media=root && root.querySelector('video');
    const page=root && root.closest('ytd-watch-flexy');
    if(!media || (page?.getAttribute('video-id') && page.getAttribute('video-id')!==new URL(location.href).searchParams.get('v'))) return reset();
    if(player!==root || media!==video || url!==new URL(location.href).searchParams.get('v')) {
      reset();
      refresh=attach(root,media);
    } else refresh();
  },1200);
}
