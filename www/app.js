const $=i=>document.getElementById(i);
const rp=n=>(n<0?'-':'')+'Rp'+Math.abs(n).toLocaleString('id-ID');
const angka=s=>Number(String(s).replace(/\D/g,''))||0;
const el=(t,c,x)=>{const e=document.createElement(t);if(c)e.className=c;if(x!=null)e.textContent=x;return e};
const iso=d=>new Date(d-d.getTimezoneOffset()*6e4).toISOString().slice(0,10);
const hariWIB=t=>new Date(t).toLocaleDateString('en-CA',{timeZone:'Asia/Jakarta'});
const tglKirim=n=>n.kirim||hariWIB(n.dibuat);
const periode=t=>{let [y,m,d]=t.split('-').map(Number);if(d>4){m++;if(m>12){m=1;y++}}return y+'-'+String(m).padStart(2,'0')};
const namaBulan=k=>{const [y,m]=k.split('-');return new Date(y,m-1,1).toLocaleDateString('id-ID',{month:'long',year:'numeric'})};
const tgl25=()=>{const d=new Date();return new Date(d.getFullYear(),d.getMonth()-(d.getDate()<25?1:0),25)};

const DB='saldo-beasiswa',VER=1;
let db=null,awal=null,nota=[],potong=[],siap=false,sibuk=false,sibukP=false,urlMap={},tabSekarang='beranda';

function bukaDb(){
  return new Promise((res,rej)=>{
    const r=indexedDB.open(DB,VER);
    r.onupgradeneeded=()=>{const d=r.result;['config','nota','potong','files'].forEach(s=>{if(!d.objectStoreNames.contains(s))d.createObjectStore(s,{keyPath:'id'})})};
    r.onsuccess=()=>res(r.result);
    r.onerror=()=>rej(r.error);
  });
}
function toko(n,mode){return db.transaction(n,mode||'readonly').objectStore(n)}
function minta(n,fn){return new Promise((res,rej)=>{const r=fn(toko(n));r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)})}
const getAll=n=>minta(n,s=>s.getAll());
const ambil=(n,id)=>minta(n,s=>s.get(id));
function tulis(n,val){return new Promise((res,rej)=>{const r=toko(n,'readwrite').put(val);r.onsuccess=()=>res();r.onerror=()=>rej(r.error)})}
function hapus(n,id){return new Promise((res,rej)=>{const r=toko(n,'readwrite').delete(id);r.onsuccess=()=>res();r.onerror=()=>rej(r.error)})}
function kosongkan(n){return new Promise((res,rej)=>{const r=toko(n,'readwrite').clear();r.onsuccess=()=>res();r.onerror=()=>rej(r.error)})}

const total=()=>potong.reduce((a,p)=>a+(Number(p.nominal)||0),0);
const sudah=()=>new Set(potong.flatMap(p=>p.notaIds||[]));
const menunggu=()=>{const s=sudah();return nota.filter(n=>!s.has(n.id))};
const layak=()=>menunggu().filter(n=>periode(tglKirim(n))<=$('tglP').value.slice(0,7));
function isiNominal(){const t=layak().reduce((a,n)=>a+Number(n.nominal),0);$('nomP').value=t?t.toLocaleString('id-ID'):''}
function daftarP(){
  const L=$('listP');L.textContent='';
  if(!potong.length)L.append(el('p','meta','Belum ada potongan.'));
  [...potong].sort((a,b)=>b.tgl.localeCompare(a.tgl)||b.dibuat-a.dibuat).forEach(p=>{
    const d=el('div','item'),top=el('div','top'),h=el('button','sec','Hapus');
    top.append(el('span','',p.ket||'Potongan'),el('span','num','-'+rp(Number(p.nominal))));
    konfirmasi(h,async()=>{await hapus('potong',p.id);await muat()});
    d.append(top,el('div','meta',p.tgl+' · '+(p.notaIds||[]).length+' nota'),h);L.append(d);
  });
  const k=tgl25(),ada=potong.some(p=>p.tgl>=iso(k)),next=new Date(k.getFullYear(),k.getMonth()+1,25);
  $('info25').textContent=ada?'Potongan periode ini sudah dicatat. Berikutnya '+next.toLocaleDateString('id-ID',{day:'numeric',month:'long',year:'numeric'})+'.':'Potongan '+k.toLocaleDateString('id-ID',{day:'numeric',month:'long'})+' belum dicatat.';
}
function konfirmasi(b,aksi){
  let yakin=false;
  b.onclick=async()=>{
    if(!yakin){yakin=true;b.textContent='Yakin hapus?';b.className='danger';setTimeout(()=>{yakin=false;b.textContent='Hapus';b.className='sec'},4000);return}
    b.disabled=true;
    try{await aksi()}catch(e){$('status').textContent='Gagal menghapus: '+e.message;b.disabled=false}
  };
}

document.querySelectorAll('.rp').forEach(i=>i.addEventListener('input',()=>{const n=angka(i.value);i.value=n?n.toLocaleString('id-ID'):''}));
$('tgl').value=$('tglK').value=hariWIB(Date.now());$('tglP').value=iso(tgl25());$('tglP').onchange=isiNominal;

function render(){
  const t=total();
  if(siap){
    $('status').textContent=awal===null?'Mulai dengan mengisi saldo awal.':'';
    $('sisa').textContent=awal===null?'–':rp(awal-t);
    $('sisa').style.color=awal!==null&&awal-t<0?'var(--r)':'';
    $('awal').textContent=awal===null?'–':rp(awal);
    $('pakai').textContent=rp(t);
    const jml=a=>rp(a.reduce((x,n)=>x+(Number(n.nominal)||0),0)),kini=periode(hariWIB(Date.now()));
    $('tunggu').textContent=jml(menunggu());
    $('labelBln').textContent='Nota '+namaBulan(kini);
    $('blnIni').textContent=jml(nota.filter(n=>periode(tglKirim(n))===kini));
    const totNota=nota.reduce((a,n)=>a+(Number(n.nominal)||0),0);
    const totPotong=total();
    const diff=totPotong-totNota;
    $('totalNota').textContent=rp(totNota);
    $('totalPotong').textContent=rp(totPotong);
    if(diff>0){$('labelSelisih').textContent='Selisih (potongan lebih)';$('selisih').textContent=rp(diff)}
    else if(diff<0){$('labelSelisih').textContent='Selisih (nota lebih)';$('selisih').textContent=rp(-diff)}
    else{$('labelSelisih').textContent='Selisih (pas)';$('selisih').textContent=rp(0)}
    $('fill').style.width=awal?Math.min(100,t/awal*100)+'%':'0';
    if(awal===null)$('fSaldo').classList.remove('hidden');
  }
  $('ubah').disabled=!siap;
  $('csv').disabled=!siap;
  $('kirim').disabled=!siap||sibuk;
  $('kirimP').disabled=!siap||awal===null||sibukP;
}

function rekap(){
  const B=$('bulan');B.textContent='';
  if(!nota.length&&!potong.length){B.append(el('p','meta','Belum ada data.'));return}
  const m={},bln=k=>m[k]??={t:0,j:0,p:0};
  nota.forEach(n=>{const o=bln(periode(tglKirim(n)));o.t+=Number(n.nominal)||0;o.j++});
  potong.forEach(p=>{bln(p.tgl.slice(0,7)).p+=Number(p.nominal)||0});
  const baris=(a,b)=>{const d=el('div','top');d.append(el('span','',a),el('span','num',b));return d};
  Object.keys(m).sort().reverse().forEach(k=>{
    const d=el('div','item');
    d.append(el('b','',namaBulan(k)),baris('Total nota ('+m[k].j+')',rp(m[k].t)),baris('Potongan tgl 25',rp(m[k].p)));
    const diffBln=m[k].p-m[k].t;
    let lblDiff='Selisih';
    if(diffBln>0)lblDiff='Selisih (potongan lebih)';
    else if(diffBln<0)lblDiff='Selisih (nota lebih)';
    else lblDiff='Selisih (pas)';
    d.append(baris(lblDiff,rp(Math.abs(diffBln))));
    B.append(d);
  });
}
function daftar(){
  const L=$('list');L.textContent='';
  if(!nota.length){L.append(el('p','meta','Belum ada nota. Tekan + Nota untuk menambah.'));return}
  [...nota].sort((a,b)=>String(b.tgl).localeCompare(String(a.tgl))||b.dibuat-a.dibuat).forEach(n=>{
    const d=el('div','item'),top=el('div','top'),aksi=el('div','row');
    top.append(el('span','',n.ket),el('span','num','-'+rp(Number(n.nominal)||0)));
    const url=urlMap[n.fileId];
    let buka;
    if(n.tipe==='application/pdf'){buka=el('button','sec','Buka PDF');buka.onclick=()=>bukaPdf(n)}
    else{buka=el('button','sec','Lihat foto');buka.onclick=()=>{if(url){$('foto').src=url;$('lihat').classList.remove('hidden')}}}
    const hapusBtn=el('button','sec','Hapus');
    konfirmasi(hapusBtn,async()=>{await hapus('nota',n.id);try{await hapus('files',n.fileId)}catch(e){}await muat()});
    aksi.append(buka,hapusBtn);
    d.append(top,el('div','meta',n.tgl+' · '+n.jenis+' · '+(sudah().has(n.id)?'Sudah dipotong':'Menunggu, dibayar 25 '+namaBulan(periode(tglKirim(n))))),aksi);L.append(d);
  });
}

async function bukaPdf(n){
  try{
    const f=await ambil('files',n.fileId);
    if(!f||!f.data)throw new Error('File nota tidak ditemukan.');
    if(window.Capacitor?.isNativePlatform?.()&&window.Capacitor.Plugins?.Filesystem&&window.Capacitor.Plugins?.FileOpener){
      const file=await window.Capacitor.Plugins.Filesystem.writeFile({path:'nota-'+n.fileId+'.pdf',data:await blobKeBase64(f.data),directory:'CACHE'});
      await window.Capacitor.Plugins.FileOpener.open({filePath:file.uri,contentType:'application/pdf'});
    }else{
      const url=urlMap[n.fileId];
      if(!url)throw new Error('File nota tidak ditemukan.');
      window.open(url,'_blank','noopener');
    }
  }catch(e){$('status').textContent='Gagal membuka PDF: '+e.message}
}
async function siapkanUrl(){
  Object.values(urlMap).forEach(URL.revokeObjectURL);urlMap={};
  for(const n of nota){const f=await ambil('files',n.fileId);if(f&&f.data)urlMap[n.fileId]=URL.createObjectURL(f.data)}
}
async function muat(){
  const [cfg,ns,ps]=await Promise.all([getAll('config'),getAll('nota'),getAll('potong')]);
  const c=cfg.find(x=>x.id==='saldo');
  awal=c&&c.awal!=null?Number(c.awal):null;
  nota=ns;potong=ps;siap=true;
  await siapkanUrl();
  render();rekap();daftar();isiNominal();daftarP();
}

const infoKirim=()=>{const t=$('tglK').value;$('infoK').textContent=t?'Masuk nota '+namaBulan(periode(t))+', dibayar 25 '+namaBulan(periode(t))+'.':''};
$('tglK').onchange=$('tglK').oninput=infoKirim;infoKirim();
function tutupSheet(){document.querySelectorAll('.sheet').forEach(x=>x.classList.add('hidden'));$('pesan').textContent=$('pesanP').textContent=''}
function switchTab(tab){
  tabSekarang=tab;
  document.querySelectorAll('[data-tab]').forEach(x=>{if(x.dataset.tab===tab)x.setAttribute('aria-current','page');else x.removeAttribute('aria-current')});
  document.querySelectorAll('.tab').forEach(t=>t.hidden=t.id!=='t-'+tab);
}
document.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>switchTab(b.dataset.tab));
document.querySelectorAll('[data-sheet]').forEach(b=>b.onclick=()=>{$('pesan').textContent=$('pesanP').textContent='';$(b.dataset.sheet).classList.remove('hidden')});
document.querySelectorAll('[data-tutup]').forEach(b=>b.onclick=tutupSheet);
$('tutup').onclick=()=>$('lihat').classList.add('hidden');
document.addEventListener('backbutton',e=>{
  if(!$('lihat').classList.contains('hidden')){e.preventDefault();$('lihat').classList.add('hidden');return}
  if(document.querySelector('.sheet:not(.hidden)')){e.preventDefault();tutupSheet();return}
  if(tabSekarang!=='beranda'){e.preventDefault();switchTab('beranda');return}
},false);
$('ubah').onclick=()=>{$('fSaldo').classList.toggle('hidden');$('saldo').value=awal?awal.toLocaleString('id-ID'):''};
$('fSaldo').onsubmit=async e=>{
  e.preventDefault();
  try{await tulis('config',{id:'saldo',awal:angka($('saldo').value)});$('fSaldo').classList.add('hidden');await muat()}
  catch(x){$('status').textContent='Gagal menyimpan: '+x.message}
};
$('fNota').onsubmit=async e=>{
  e.preventDefault();
  const P=$('pesan'),f=$('file').files[0],n=angka($('nominal').value),ket=$('ket').value.trim();
  P.textContent='';
  if(!f||!(f.type.startsWith('image/')||f.type==='application/pdf'))return P.textContent='Pilih file nota berupa foto atau PDF.';
  if(!ket||!n)return P.textContent='Keterangan dan nominal wajib diisi.';
  sibuk=true;render();$('kirim').textContent='Mengunggah…';
  try{
    const id=Date.now()+'-'+Math.random().toString(36).slice(2,7),fileId='f-'+id;
    await tulis('files',{id:fileId,tipe:f.type,nama:f.name||'',data:new Blob([f],{type:f.type})});
    await tulis('nota',{id,tgl:$('tgl').value,kirim:$('tglK').value,ket,nominal:n,jenis:$('jenis').value,fileId,tipe:f.type,dibuat:Date.now()});
    $('ket').value=$('nominal').value=$('file').value='';
    tutupSheet();await muat();
  }catch(x){P.textContent='Gagal mengunggah: '+x.message}
  sibuk=false;$('kirim').textContent='Unggah nota';render();
};

$('fPotong').onsubmit=async e=>{
  e.preventDefault();
  const P=$('pesanP'),n=angka($('nomP').value);P.textContent='';
  if(!n)return P.textContent='Isi nominal potongan.';
  if(awal===null)return P.textContent='Isi saldo awal dulu.';
  if(n>awal-total())return P.textContent='Nominal melebihi sisa saldo ('+rp(awal-total())+').';
  sibukP=true;render();
  try{
    const ids=layak().map(x=>x.id);
    await tulis('potong',{id:Date.now()+'-'+Math.random().toString(36).slice(2,7),tgl:$('tglP').value,nominal:n,ket:$('ketP').value.trim(),notaIds:ids,dibuat:Date.now()});
    $('ketP').value='';tutupSheet();isiNominal();await muat();
  }catch(x){P.textContent='Gagal menyimpan: '+x.message}
  sibukP=false;render();
};

function unduh(blob,nama){
  const a=document.createElement('a'),u=URL.createObjectURL(blob);
  a.href=u;a.download=nama;document.body.appendChild(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(u),1000);
}
async function simpanDanBagikan(blob,nama,teks=false){
  if(window.Capacitor?.isNativePlatform?.()&&window.Capacitor.Plugins?.Filesystem&&window.Capacitor.Plugins?.Share){
    const F=window.Capacitor.Plugins.Filesystem,S=window.Capacitor.Plugins.Share;
    const file=await F.writeFile({path:nama,data:teks?await blob.text():await blobKeBase64(blob),directory:'CACHE',...(teks?{encoding:'utf8'}:{})});
    await S.share({title:nama,url:file.uri,dialogTitle:'Bagikan '+nama});
    return;
  }
  unduh(blob,nama);
}
const q=v=>{v=String(v);if(/^[=+\-@]/.test(v))v="'"+v;return '"'+v.replace(/"/g,'""')+'"'};
$('csv').onclick=async()=>{
  const B=$('csv');B.disabled=true;
  try{
    const rows=[['Tanggal','Keterangan','Jenis','Nominal','Dibayar bulan'],...[...nota.map(n=>[n.tgl,n.ket,n.jenis,n.nominal,periode(tglKirim(n))]),...potong.map(p=>[p.tgl,p.ket,'Potongan',p.nominal,p.tgl.slice(0,7)])].sort((a,b)=>a[0].localeCompare(b[0]))];
    await simpanDanBagikan(new Blob(['\ufeff'+rows.map(r=>r.map(q).join(',')).join('\n')],{type:'text/csv;charset=utf-8'}),'beasiswa.csv');
  }catch(e){$('status').textContent='Gagal menyimpan CSV: '+e.message}
  B.disabled=false;
};

function blobKeBase64(b){return new Promise((res,rej)=>{const r=new FileReader();r.onload=()=>res(String(r.result).split(',')[1]||'');r.onerror=()=>rej(r.error);r.readAsDataURL(b)})}
function base64KeBlob(b64,tipe){const s=atob(b64),u=new Uint8Array(s.length);for(let i=0;i<s.length;i++)u[i]=s.charCodeAt(i);return new Blob([u],{type:tipe||'application/octet-stream'})}
$('btnBackup').onclick=async()=>{
  const B=$('btnBackup');B.disabled=true;
  try{
    const [cfg,ns,ps,fs]=await Promise.all([getAll('config'),getAll('nota'),getAll('potong'),getAll('files')]);
    const files=[];for(const f of fs)files.push({id:f.id,tipe:f.tipe,nama:f.nama,data:await blobKeBase64(f.data)});
    const data={versi:1,dibuat:new Date().toISOString(),config:cfg,nota:ns,potong:ps,files};
    await simpanDanBagikan(new Blob([JSON.stringify(data)],{type:'application/json'}),'saldo-beasiswa-backup-'+iso(new Date())+'.json',true);
  }catch(e){$('status').textContent='Gagal backup: '+e.message}
  B.disabled=false;
};
$('btnRestore').onclick=()=>$('fileRestore').click();
$('fileRestore').onchange=async()=>{
  const f=$('fileRestore').files[0];$('fileRestore').value='';if(!f)return;
  let data;
  try{data=JSON.parse(await f.text())}catch(e){alert('File backup tidak valid.');return}
  if(!data||!Array.isArray(data.nota)||!Array.isArray(data.potong)||!Array.isArray(data.files)||!Array.isArray(data.config)){alert('File backup tidak dikenali.');return}
  if(!confirm('Restore akan MENIMPA semua data saat ini: saldo awal, nota, potongan, dan file nota. Lanjutkan?'))return;
  try{
    await Promise.all(['config','nota','potong','files'].map(kosongkan));
    for(const c of data.config)await tulis('config',c);
    for(const n of data.nota)await tulis('nota',n);
    for(const p of data.potong)await tulis('potong',p);
    for(const f of data.files)await tulis('files',{id:f.id,tipe:f.tipe,nama:f.nama,data:base64KeBlob(f.data,f.tipe)});
    await muat();
    $('status').textContent='Restore selesai.';
  }catch(e){$('status').textContent='Gagal restore: '+e.message}
};

(async()=>{
  try{
    db=await bukaDb();
    await muat();
  }catch(e){$('status').textContent='Gagal memuat: '+e.message}
})();
