/* BriefReady Round 3 feature interactions.
 * NOTE: Superseded by frontend/award-features.js (loaded by index.html).
 * Kept for reference only so no duplicate event listeners attach.
 */
(() => {
  const $ = (id) => document.getElementById(id);
  const base = () => (localStorage.getItem('briefready_api_base') || 'http://127.0.0.1:8000').replace(/\/+$/, '');
  async function call(path, options={}) {
    const headers = {...(options.headers||{})};
    const key = localStorage.getItem('briefready_api_key');
    if (key) headers['X-API-Key'] = key;
    const response = await fetch(base()+path,{...options,headers});
    const data = await response.json().catch(()=>({detail:response.statusText}));
    if(!response.ok) throw new Error(data.detail || 'Request failed');
    return data;
  }
  const show=(id,text)=>{const el=$(id); if(el) el.textContent=text;};
  $('round3-extract')?.addEventListener('click',async()=>{
    const file=$('round3-file')?.files?.[0]; if(!file){show('round3-result','Choose a file first.');return;}
    show('round3-result','Extracting file…'); const body=new FormData(); body.append('file',file);
    try {const data=await call('/api/v1/intake/extract',{method:'POST',body}); const input=$('source-input'); if(input){input.value=(input.value+'\n\n'+data.extracted_text).trim();input.dispatchEvent(new Event('input',{bubbles:true}));} show('round3-result',`Extracted ${data.filename}. ${data.note}\n\n${data.extracted_text}`);}
    catch(e){show('round3-result','Extraction failed: '+e.message);}
  });
  $('round3-localize')?.addEventListener('click',async()=>{
    const text=$('source-input')?.value?.trim(); if(!text){show('round3-result','Paste or extract a client request first.');return;}
    show('round3-result','Translating and localizing…');
    try{const data=await call('/api/v1/localize',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({text,builder_language:$('round3-builder-language')?.value||'English',client_language:$('round3-client-language')?.value||null})});show('round3-result',JSON.stringify(data,null,2));}
    catch(e){show('round3-result','Localization failed: '+e.message);}
  });
  $('round3-chat-send')?.addEventListener('click',async()=>{
    const message=$('round3-chat-message')?.value?.trim(); if(!message)return;
    const context=[$('source-input')?.value||'', $('audit-list')?.innerText||'', $('mirror-list')?.innerText||'', $('brief-fields')?.innerText||''].join('\n\n').slice(0,17000);
    show('round3-chat-result','Thinking…');
    try{const data=await call('/api/v1/negotiation/chat',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({project_context:context||'No project context is available yet.',message,response_language:'English'})});show('round3-chat-result',data.answer+'\n\n'+data.disclaimer);}
    catch(e){show('round3-chat-result','Assistant unavailable: '+e.message);}
  });
})();
