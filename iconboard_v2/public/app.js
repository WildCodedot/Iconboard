const board = document.querySelector('#board');
async function loadAds(){
  try { const res=await fetch('/api/ads'); if(!res.ok) throw new Error(); const ads=await res.json();
    document.querySelector('#adCount').textContent=ads.length;
    if(!ads.length){board.innerHTML='<div class="empty">The board is waiting for its first approved brands.</div>';return;}
    board.innerHTML=ads.map(ad=>`<a class="tile" href="${escapeAttr(ad.websiteUrl)}" target="_blank" rel="noopener noreferrer" title="Visit ${escapeAttr(ad.brandName)}"><img src="/uploads/${encodeURIComponent(ad.imageFilename)}" alt="${escapeAttr(ad.brandName)}"><span>${escapeHtml(ad.brandName)}</span></a>`).join('');
  } catch { board.innerHTML='<div class="empty">Could not load the billboard. Please refresh.</div>'; }
}
function escapeHtml(s){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function escapeAttr(s){return escapeHtml(s);}
document.querySelector('#submitForm').addEventListener('submit',async e=>{
 e.preventDefault(); const form=e.currentTarget, msg=document.querySelector('#submitMessage'), btn=form.querySelector('button');
 btn.disabled=true; msg.textContent='Submitting…';
 try {const res=await fetch('/api/ads',{method:'POST',body:new FormData(form)}); const data=await res.json(); if(!res.ok) throw new Error(data.error||'Submission failed.'); form.reset(); msg.textContent=data.message; msg.className='message success';}
 catch(err){msg.textContent=err.message;msg.className='message error';} finally{btn.disabled=false;}
});
loadAds();
