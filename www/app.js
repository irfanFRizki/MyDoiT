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
const acak=()=>Date.now()+'-'+Math.random().toString(36).slice(2,7);

const DB='saldo-beasiswa',VER=5,STORES=['config','nota','potong','files','kantong','masuk','hutang'];
let db=null,awal=null,nota=[],potong=[],masuk=[],hutang=[],semuaNota=[],semuaPotong=[],semuaMasuk=[],kantongMap={},lama=null;
let aktif=null,siap=false,sibuk=false,sibukP=false,sibukM=false,sibukH=false,urlMap={},tabSekarang='beranda',edit=null,editH=null,baru=false,sharedFile=null;

function bukaDb(){
  return new Promise((res,rej)=>{
    const r=indexedDB.open(DB,VER);
    r.onupgradeneeded=e=>{
      const d=r.result,tx=r.transaction;
      STORES.forEach(s=>{if(!d.objectStoreNames.contains(s))d.createObjectStore(s,s==='hutang'?{keyPath:'id',autoIncrement:true}:{keyPath:'id'})});
      if(e.oldVersion<5){
        const ks=tx.objectStore('kantong');
        ks.getAll().onsuccess=ev=>{
          const list=ev.target.result||[];
          let adaBeasiswa=false;
          list.forEach(k=>{
            if(k.id==='beasiswa')adaBeasiswa=true;
            const f=k.id==='beasiswa';
            ks.put({...k,hideMasuk:k.hideMasuk??f,hideHutang:k.hideHutang??f});
          });
          if(!adaBeasiswa){
            tx.objectStore('config').get('saldo').onsuccess=ce=>{
              const c=ce.target.result;
              ks.put({id:'beasiswa',nama:'Beasiswa',awal:c&&c.awal!=null?Number(c.awal):null,dibuat:0,hideMasuk:true,hideHutang:true});
            };
          }
        };
      }
    };
    r.onsuccess=()=>res(r.result);
    r.onerror=()=>rej(r.error);
  });
}
function toko(n,mode){return db.transaction(n,mode||'readonly').objectStore(n)}
function minta(n,fn){return new Promise((res,rej)=>{const r=fn(toko(n));r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)})}
const getAll=n=>minta(n,s=>s.getAll());
const ambil=(n,id)=>minta(n,s=>s.get(id));
function tulis(n,val){return new Promise((res,rej)=>{const r=toko(n,'readwrite').put(val);r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)})}
function hapus(n,id){return new Promise((res,rej)=>{const r=toko(n,'readwrite').delete(id);r.onsuccess=()=>res();r.onerror=()=>rej(r.error)})}
function kosongkan(n){return new Promise((res,rej)=>{const r=toko(n,'readwrite').clear();r.onsuccess=()=>res();r.onerror=()=>rej(r.error)})}

const idK=x=>x.kantongId||x.kantong||'beasiswa';
const fileInputRequired=b=>{$('file').required=b};
const langsung=()=>aktif!==null&&aktif!=='beasiswa';
const jumlah=a=>a.reduce((x,n)=>x+(Number(n.nominal)||0),0);
const modal=k=>{
  const m=semuaMasuk.filter(x=>idK(x)===k.id);
  return k.awal==null&&!m.length?null:(Number(k.awal)||0)+jumlah(m);
};
const keluar=k=>jumlah((k.id==='beasiswa'?semuaPotong:[...semuaNota,...semuaPotong]).filter(x=>idK(x)===k.id));
function saldoKantong(kantongId){
  if(!kantongId)return 0;
  const k=semuaKantong().find(x=>x.id===kantongId);
  if(!k)return 0;
  return (Number(k.awal)||0)+jumlah(semuaMasuk.filter(x=>idK(x)===kantongId))-jumlah(semuaPotong.filter(x=>idK(x)===kantongId));
}
const semuaKantong=()=>{
  const b=kantongMap.beasiswa;
  const m={...kantongMap,beasiswa:{nama:'Beasiswa',awal:lama,dibuat:0,hideMasuk:true,hideHutang:true,...(b||{}),awal:b&&b.awal!=null?b.awal:lama}};
  return Object.entries(m).filter(([,k])=>!k.hapus).map(([id,k])=>({hideMasuk:id==='beasiswa',hideHutang:id==='beasiswa',...k,id})).sort((a,b)=>(a.dibuat||0)-(b.dibuat||0));
};
const kAktif=()=>semuaKantong().find(k=>k.id===aktif);
const LN=()=>kAktif()?.ln||(langsung()?'Pembayaran':'Nota');
const LP=()=>kAktif()?.lp||'Potongan';

const total=()=>langsung()?jumlah(nota)+jumlah(potong):jumlah(potong);
const sudah=()=>new Set(potong.flatMap(p=>p.notaIds||[]));
const menunggu=()=>{const s=sudah();return nota.filter(n=>!s.has(n.id))};
const layak=()=>menunggu().filter(n=>periode(tglKirim(n))<=$('tglP').value.slice(0,7));
function isiNominal(){const t=layak().reduce((a,n)=>a+Number(n.nominal),0);$('nomP').value=t?t.toLocaleString('id-ID'):''}

function setStatus(msg){$('status').textContent=msg;$('statusRumah').textContent=msg}

function konfirmasi(b,aksi){
  let yakin=false,timer=null;
  const labelAsli=b.id==='kHapus'?'Hapus kantong':'Hapus';
  b.onclick=async()=>{
    if(!yakin){
      yakin=true;b.textContent='Yakin hapus?';b.className='danger';
      timer=setTimeout(()=>{yakin=false;b.textContent=labelAsli;b.className='sec'},4000);
      return;
    }
    clearTimeout(timer);
    b.disabled=true;
    try{await aksi()}
    catch(e){setStatus('Gagal menghapus: '+e.message);b.disabled=false;yakin=false;b.textContent=labelAsli;b.className='sec'}
  };
}

function keRumah(){
  aktif=null;
  $('app').classList.add('hidden');
  $('rumah').classList.remove('hidden');
}

function aturVisibilitasTab(k){
  const hm=!!k?.hideMasuk,hh=!!k?.hideHutang;
  const bm=document.querySelector('[data-tab="masuk"]'),bh=document.querySelector('[data-tab="hutang"]');
  if(bm)bm.classList.toggle('hidden',hm);
  if(bh)bh.classList.toggle('hidden',hh);
  if($('rekapHutangSec'))$('rekapHutangSec').classList.toggle('hidden',hh);
  if((tabSekarang==='masuk'&&hm)||(tabSekarang==='hutang'&&hh))switchTab('beranda');
}

function buka(id){
  aktif=id;
  $('rumah').classList.add('hidden');
  $('app').classList.remove('hidden');
  $('ket').value=$('nominal').value=$('file').value=$('ketP').value=$('mKet').value=$('mNom').value='';
  switchTab('beranda');
  segar();
}

function formKantong(b){
  baru=b;const k=b?null:kAktif();
  $('judulK').textContent=b?'Kantong baru':'Edit kantong';
  $('kNama').value=k?.nama||'';
  $('kAwal').value=$('kCat').value='';
  $('kBaru').classList.toggle('hidden',!b);
  document.body.classList.toggle('langsung',b||langsung());
  $('kLn').value=k?.ln||'';
  $('kLp').value=k?.lp||'';
  $('kHapus').textContent='Hapus kantong';
  $('kHapus').className='sec';
  $('kHapus').disabled=false;
  $('kHapus').classList.toggle('hidden',b||semuaKantong().length<2);
  $('sKantong').classList.remove('hidden');
}

function ubahNama(koleksi,x){
  edit={koleksi,x};
  $('eNama').value=x.ket||'';
  $('sNama').classList.remove('hidden');
}

function daftarM(){
  const L=$('listM');L.textContent='';
  if(kAktif()?.awal!=null){
    const d=el('div','item'),t=el('div','top');
    t.append(el('span','','Saldo awal'),el('span','num',rp(Number(kAktif().awal)||0)));
    d.append(t);L.append(d);
  }
  if(!masuk.length&&kAktif()?.awal==null)L.append(el('p','meta','Belum ada dana masuk. Tekan + Saldo.'));
  [...masuk].sort((a,b)=>String(b.tgl).localeCompare(String(a.tgl))||b.dibuat-a.dibuat).forEach(m=>{
    const d=el('div','item'),top=el('div','top'),aksi=el('div','row'),nm=el('button','sec','Ubah nama'),h=el('button','sec','Hapus');
    top.append(el('span','',m.ket),el('span','num','+'+rp(Number(m.nominal)||0)));
    nm.onclick=()=>ubahNama('masuk',m);
    konfirmasi(h,async()=>{await hapus('masuk',m.id);await muat()});
    aksi.append(nm,h);
    d.append(top,el('div','meta',m.tgl),aksi);
    L.append(d);
  });
}

function daftarP(){
  const L=$('listP');L.textContent='';
  if(!potong.length)L.append(el('p','meta','Belum ada '+LP().toLowerCase()+'.'));
  [...potong].sort((a,b)=>String(b.tgl).localeCompare(String(a.tgl))||b.dibuat-a.dibuat).forEach(p=>{
    const d=el('div','item'),top=el('div','top'),h=el('button','sec','Hapus');
    top.append(el('span','',p.ket||p.catatan||LP()),el('span','num','-'+rp(Number(p.nominal)||0)));
    konfirmasi(h,async()=>{await hapus('potong',p.id);await muat()});
    const nm=el('button','sec','Ubah nama'),aksi=el('div','row');
    nm.onclick=()=>ubahNama('potong',{...p,ket:p.ket||p.catatan||''});
    aksi.append(nm,h);
    d.append(top,el('div','meta',(p.tgl||String(p.tanggal||'').slice(0,10))+' · '+(p.notaIds||[]).length+' '+LN().toLowerCase()),aksi);
    L.append(d);
  });
  const k=tgl25(),ada=potong.some(p=>p.tgl>=iso(k)),next=new Date(k.getFullYear(),k.getMonth()+1,25);
  $('info25').textContent=ada?LP()+' periode ini sudah dicatat. Berikutnya '+next.toLocaleDateString('id-ID',{day:'numeric',month:'long',year:'numeric'})+'.':LP()+' '+k.toLocaleDateString('id-ID',{day:'numeric',month:'long'})+' belum dicatat.';
}

function statusHutang(h,hariIni=hariWIB(Date.now())){
  const sisa=(Number(h.total)||0)-(Number(h.bayar)||0);
  if(sisa<=0)return{label:'Lunas',cls:'lunas',sisa};
  if(h.tempo&&h.tempo<hariIni)return{label:'Terlambat',cls:'terlambat',sisa};
  return{label:'Aktif',cls:'aktif',sisa};
}

function daftarH(){
  const L=$('listH');if(!L)return;
  L.textContent='';
  const daftar=hutang.filter(h=>!h.kantongId||h.kantongId===aktif);
  if(!daftar.length){L.append(el('p','meta','Belum ada hutang. Tekan + Tambah Hutang.'));return}
  const hariIni=hariWIB(Date.now()),ks=semuaKantong();
  [...daftar].sort((a,b)=>(statusHutang(a,hariIni).sisa<=0)-(statusHutang(b,hariIni).sisa<=0)||String(a.tempo||'').localeCompare(String(b.tempo||''))).forEach(h=>{
    const tot=Number(h.total)||0,byr=Number(h.bayar)||0,st=statusHutang(h,hariIni);
    const k=h.kantongId?ks.find(x=>x.id===h.kantongId):null;
    const d=el('div','item'),top=el('div','top'),aksi=el('div','row');
    top.append(el('span','',h.nama),el('span','chip '+st.cls,st.label));
    const baris=(a,b)=>{const r=el('div','top');r.append(el('span','',a),el('span','num',b));return r};
    const meta=el('div','meta','Tempo: '+(h.tempo||'-')+' · Sumber: '+(k?k.nama:'-')+' · Cash siap setor: '+(k?rp(saldoKantong(k.id)):'-'));
    const bayarBtn=el('button','','Bayar');
    bayarBtn.disabled=st.sisa<=0;
    bayarBtn.onclick=()=>bukaBayarHutang(h.id);
    const editBtn=el('button','sec','Edit');
    editBtn.onclick=()=>formHutang(h);
    aksi.append(bayarBtn,editBtn);
    if(byr===0){
      const hapusBtn=el('button','sec','Hapus');
      konfirmasi(hapusBtn,()=>hapusHutang(h.id));
      aksi.append(hapusBtn);
    }
    d.append(top,baris('Total',rp(tot)),baris('Terbayar',rp(byr)),baris('Sisa',rp(st.sisa)),meta,aksi);
    L.append(d);
  });
}

async function simpanHutang(nama,total,tempo,kantongId){
  const nm=String(nama||'').trim(),tot=Number(total);
  if(!nm)throw new Error('Nama hutang wajib diisi.');
  if(!(tot>0))throw new Error('Total nominal harus lebih dari 0.');
  if(!tempo)throw new Error('Tanggal jatuh tempo wajib diisi.');
  const id=await tulis('hutang',{nama:nm,total:tot,bayar:0,tempo,kantongId:kantongId||null,created:Date.now()});
  await muat();
  return id;
}

async function editHutang(id,nama,total,tempo,kantongId){
  const h=hutang.find(x=>x.id===id)||await ambil('hutang',id);
  if(!h)throw new Error('Hutang tidak ditemukan.');
  const nm=String(nama||'').trim(),tot=Number(total),byr=Number(h.bayar)||0;
  if(!nm)throw new Error('Nama hutang wajib diisi.');
  if(!(tot>0))throw new Error('Total nominal harus lebih dari 0.');
  if(tot<byr)throw new Error('Total tidak boleh kurang dari yang sudah dibayar ('+rp(byr)+').');
  if(!tempo)throw new Error('Tanggal jatuh tempo wajib diisi.');
  await tulis('hutang',{...h,nama:nm,total:tot,tempo,kantongId:kantongId||null});
  await muat();
}

async function hapusHutang(id){
  const h=hutang.find(x=>x.id===id)||await ambil('hutang',id);
  if(!h)return;
  if((Number(h.bayar)||0)!==0)throw new Error('Hutang yang sudah memiliki pembayaran tidak bisa dihapus.');
  await hapus('hutang',id);
  await muat();
}

async function bayarHutang(hutangId,nominal,kantongId,catatan){
  const id=Number(hutangId),h=hutang.find(x=>x.id===id)||await ambil('hutang',id);
  if(!h)throw new Error('Hutang tidak ditemukan.');
  const nom=Number(nominal);
  if(!(nom>0))throw new Error('Nominal pembayaran harus lebih dari 0.');
  const sisa=(Number(h.total)||0)-(Number(h.bayar)||0);
  if(nom>sisa)throw new Error('Nominal melebihi sisa hutang ('+rp(sisa)+').');
  if(!kantongId)throw new Error('Pilih kantong pembayar.');
  const saldo=saldoKantong(kantongId);
  if(saldo<nom)throw new Error('Saldo kantong tidak mencukupi ('+rp(saldo)+').');
  const ket=(catatan&&String(catatan).trim())||('Bayar hutang '+h.nama);
  const tgl=hariWIB(Date.now()),nowIso=new Date().toISOString();
  await tulis('potong',{id:acak(),kantong:kantongId,kantongId,tgl,tanggal:nowIso,nominal:nom,ket,catatan:ket,notaIds:[],hutangId:h.id,dibuat:Date.now()});
  await tulis('hutang',{...h,bayar:(Number(h.bayar)||0)+nom});
  await muat();
}

const labelSelisih=d=>d>0?'Selisih ('+LP().toLowerCase()+' lebih)':d<0?'Selisih ('+LN().toLowerCase()+' lebih)':'Selisih (pas)';

function render(){
  const t=total();
  if(siap){
    $('status').textContent=awal===null?'Tambah dana lewat + Saldo masuk.':awal<t?'Saldo minus. Tambah dana lewat + Saldo masuk.':'';
    $('sisa').textContent=awal===null?'–':rp(awal-t);
    $('sisa').style.color=awal!==null&&awal-t<0?'var(--r)':'';
    $('awal').textContent=awal===null?'–':rp(awal);
    $('pakai').textContent=rp(t);
    const jml=a=>rp(a.reduce((x,n)=>x+(Number(n.nominal)||0),0)),kini=periode(hariWIB(Date.now()));
    $('tunggu').textContent=jml(menunggu());
    $('labelBln').textContent=LN()+' '+namaBulan(kini);
    $('blnIni').textContent=jml(nota.filter(n=>periode(tglKirim(n))===kini));
    $('fill').style.width=awal?Math.min(100,t/awal*100)+'%':'0';
  }
  $('ubah').disabled=!siap;
  $('csv').disabled=!siap;
  $('kirim').disabled=!siap||sibuk;
  $('kirimP').disabled=!siap||awal===null||sibukP;
  $('kirimM').disabled=!siap||sibukM;
}

function rekap(){
  if(langsung()){
    const B=$('bulan');B.textContent='';
    const m={},bln=k=>m[k]??={i:0,o:0};
    masuk.forEach(x=>{bln(String(x.tgl).slice(0,7)).i+=Number(x.nominal)||0});
    nota.forEach(x=>{bln(String(x.tgl).slice(0,7)).o+=Number(x.nominal)||0});
    const baris=(a,b)=>{const d=el('div','top');d.append(el('span','',a),el('span','num',b));return d};
    Object.keys(m).sort().reverse().forEach(k=>{
      const d=el('div','item');
      d.append(el('b','',namaBulan(k)),baris('Saldo masuk',rp(m[k].i)),baris(LN(),rp(m[k].o)));
      B.append(d);
    });
    if(!Object.keys(m).length)B.append(el('p','meta','Belum ada data.'));
    return;
  }
  if(siap){
    const tn=nota.reduce((a,n)=>a+(Number(n.nominal)||0),0),d=total()-tn;
    $('totNota').textContent=rp(tn);
    $('totPot').textContent=rp(total());
    $('labelSel').textContent=labelSelisih(d);
    $('selisih').textContent=rp(Math.abs(d));
  }
  const B=$('bulan');B.textContent='';
  if(!nota.length&&!potong.length){B.append(el('p','meta','Belum ada data.'));return}
  const m={},bln=k=>m[k]??={t:0,j:0,p:0};
  nota.forEach(n=>{const o=bln(periode(tglKirim(n)));o.t+=Number(n.nominal)||0;o.j++});
  potong.forEach(p=>{bln(p.tgl.slice(0,7)).p+=Number(p.nominal)||0});
  const baris=(a,b)=>{const d=el('div','top');d.append(el('span','',a),el('span','num',b));return d};
  Object.keys(m).sort().reverse().forEach(k=>{
    const d=el('div','item');
    const diffBln=m[k].p-m[k].t;
    d.append(
      el('b','',namaBulan(k)),
      baris('Total '+LN().toLowerCase()+' ('+m[k].j+')',rp(m[k].t)),
      baris(LP()+' tgl 25',rp(m[k].p)),
      baris(labelSelisih(diffBln),rp(Math.abs(diffBln)))
    );
    d.lastChild.style.color='var(--c)';
    B.append(d);
  });
}

function rekapHutang(){
  const k=kAktif(),hh=!!k?.hideHutang;
  if($('rekapHutangSec'))$('rekapHutangSec').classList.toggle('hidden',hh);
  if(!$('rhTotal')||hh)return;
  let tot=0,byr=0;
  hutang.filter(h=>!h.kantongId||h.kantongId===aktif).forEach(h=>{tot+=Number(h.total)||0;byr+=Number(h.bayar)||0});
  $('rhTotal').textContent=rp(tot);
  $('rhBayar').textContent=rp(byr);
  $('rhSisa').textContent=rp(tot-byr);
}

function daftar(){
  const L=$('list');L.textContent='';
  if(!nota.length){L.append(el('p','meta','Belum ada '+LN().toLowerCase()+'. Tekan + '+LN()+' untuk menambah.'));return}
  [...nota].sort((a,b)=>String(b.tgl).localeCompare(String(a.tgl))||b.dibuat-a.dibuat).forEach(n=>{
    const d=el('div','item'),top=el('div','top'),aksi=el('div','row');
    top.append(el('span','',n.ket),el('span','num','-'+rp(Number(n.nominal)||0)));
    const url=urlMap[n.fileId];
    let bukaBtn;
    if(n.tipe==='application/pdf'){bukaBtn=el('button','sec','Buka PDF');bukaBtn.onclick=()=>bukaPdf(n)}
    else{bukaBtn=el('button','sec','Lihat foto');bukaBtn.onclick=()=>{if(url){$('foto').src=url;$('lihat').classList.remove('hidden')}}}
    const nm=el('button','sec','Ubah nama');nm.onclick=()=>ubahNama('nota',n);
    const hapusBtn=el('button','sec','Hapus');
    konfirmasi(hapusBtn,async()=>{await hapus('nota',n.id);try{await hapus('files',n.fileId)}catch(e){}await muat()});
    aksi.append(bukaBtn,nm,hapusBtn);
    d.append(top,el('div','meta',n.tgl+' · '+(langsung()?'Sudah dibayar':n.jenis+' · '+(sudah().has(n.id)?'Sudah dipotong':'Menunggu, dibayar 25 '+namaBulan(periode(tglKirim(n)))))),aksi);
    L.append(d);
  });
}

function segar(){
  const semua=semuaKantong(),H=$('kartu');H.textContent='';
  if(!siap)return;
  semua.forEach(k=>{
    const md=modal(k);
    const c=el('button','kartu');
    c.append(el('span','','Saldo '+k.nama),el('b','',md==null?'Belum diisi':rp(md-keluar(k))));
    c.onclick=()=>buka(k.id);
    H.append(c);
  });
  const plus=el('button','plus','+ Tambah kantong');
  plus.onclick=()=>formKantong(true);
  H.append(plus);
  if(aktif&&!kAktif())keRumah();
  const k=kAktif();
  nota=aktif?semuaNota.filter(n=>idK(n)===aktif):[];
  potong=aktif?semuaPotong.filter(p=>idK(p)===aktif):[];
  masuk=aktif?semuaMasuk.filter(m=>idK(m)===aktif):[];
  awal=k?modal(k):null;
  document.body.classList.toggle('langsung',langsung());
  aturVisibilitasTab(k);
  if(k){
    $('judul').textContent='Saldo '+k.nama;
    document.querySelectorAll('.ln').forEach(e=>e.textContent=LN());
    document.querySelectorAll('.lp').forEach(e=>e.textContent=LP());
    rekap();daftar();daftarP();daftarM();isiNominal();
  }
  daftarH();
  rekapHutang();
  render();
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
  }catch(e){setStatus('Gagal membuka PDF: '+e.message)}
}

async function siapkanUrl(){
  Object.values(urlMap).forEach(URL.revokeObjectURL);urlMap={};
  for(const n of semuaNota){
    const f=await ambil('files',n.fileId);
    if(f&&f.data)urlMap[n.fileId]=URL.createObjectURL(f.data);
  }
}

async function muat(){
  const [cfg,ks,ns,ps,ms,hs]=await Promise.all([getAll('config'),getAll('kantong'),getAll('nota'),getAll('potong'),getAll('masuk'),getAll('hutang')]);
  const c=cfg.find(x=>x.id==='saldo');
  lama=c&&c.awal!=null?Number(c.awal):null;
  kantongMap=Object.fromEntries(ks.map(k=>[k.id,k]));
  semuaNota=ns;
  semuaPotong=ps;
  semuaMasuk=ms;
  hutang=hs||[];
  siap=true;
  await siapkanUrl();
  segar();
}

document.querySelectorAll('.rp').forEach(i=>i.addEventListener('input',()=>{const n=angka(i.value);i.value=n?n.toLocaleString('id-ID'):''}));
$('tgl').value=$('tglK').value=$('mTgl').value=hariWIB(Date.now());
$('tglP').value=iso(tgl25());
$('tglP').onchange=isiNominal;

const infoKirim=()=>{const t=$('tglK').value;$('infoK').textContent=t?'Masuk nota '+namaBulan(periode(t))+', dibayar 25 '+namaBulan(periode(t))+'.':''};
$('tglK').onchange=$('tglK').oninput=infoKirim;infoKirim();

function clearSharedFile(){
  const prev=sharedFile;
  sharedFile=null;
  $('fileShareInfo').textContent='';
  $('fileShareInfo').classList.add('hidden');
  fileInputRequired(true);
  if(prev?.cachePath&&window.Capacitor?.isNativePlatform?.()&&window.Capacitor.Plugins?.Filesystem){
    window.Capacitor.Plugins.Filesystem.deleteFile({path:prev.cachePath,directory:'CACHE'}).catch(()=>{});
  }
}

function tutupSheet(){
  document.querySelectorAll('.sheet').forEach(x=>x.classList.add('hidden'));
  $('pesan').textContent=$('pesanP').textContent=$('pesanM').textContent=$('pesanH').textContent=$('pesanBH').textContent='';
  clearSharedFile();
  prosesAntreShare();
}
function switchTab(tab){
  const k=kAktif();
  if((tab==='masuk'&&k?.hideMasuk)||(tab==='hutang'&&k?.hideHutang))tab='beranda';
  tabSekarang=tab;
  document.querySelectorAll('[data-tab]').forEach(x=>{if(x.dataset.tab===tab)x.setAttribute('aria-current','page');else x.removeAttribute('aria-current')});
  document.querySelectorAll('.tab').forEach(t=>t.hidden=t.id!=='t-'+tab);
}
document.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>switchTab(b.dataset.tab));
document.querySelectorAll('[data-sheet]').forEach(b=>b.onclick=()=>{
  $('pesan').textContent=$('pesanP').textContent=$('pesanM').textContent='';
  if(b.dataset.sheet==='sNota')clearSharedFile();
  $(b.dataset.sheet).classList.remove('hidden');
});
document.querySelectorAll('[data-tutup]').forEach(b=>b.onclick=tutupSheet);
$('tutup').onclick=()=>$('lihat').classList.add('hidden');
$('ubah').onclick=()=>formKantong(false);
$('kembali').onclick=()=>{keRumah();segar()};
$('file').onchange=()=>{if($('file').files[0])clearSharedFile()};

document.addEventListener('backbutton',e=>{
  if(!$('lihat').classList.contains('hidden')){e.preventDefault();$('lihat').classList.add('hidden');return}
  if(document.querySelector('.sheet:not(.hidden)')){e.preventDefault();tutupSheet();return}
  if(aktif&&tabSekarang!=='beranda'){e.preventDefault();switchTab('beranda');return}
  if(aktif){e.preventDefault();keRumah();segar();return}
  if(navigator.app?.exitApp){e.preventDefault();navigator.app.exitApp()}
},false);

$('fMasuk').onsubmit=async e=>{
  e.preventDefault();
  const P=$('pesanM'),n=angka($('mNom').value),ket=$('mKet').value.trim();
  P.textContent='';
  if(!n||!ket)return P.textContent='Catatan dan nominal wajib diisi.';
  sibukM=true;render();
  try{
    await tulis('masuk',{id:acak(),kantong:aktif,tgl:$('mTgl').value,ket,nominal:n,dibuat:Date.now()});
    $('mKet').value=$('mNom').value='';
    tutupSheet();
    await muat();
  }catch(x){P.textContent='Gagal menyimpan: '+x.message}
  sibukM=false;render();
};

$('fKantong').onsubmit=async e=>{
  e.preventDefault();
  const nama=$('kNama').value.trim();if(!nama)return;
  const id=baru?acak():aktif,lamaK=baru?null:kAktif();
  try{
    await tulis('kantong',{id,nama,awal:lamaK?lamaK.awal??null:null,ln:$('kLn').value.trim(),lp:$('kLp').value.trim(),dibuat:lamaK?lamaK.dibuat:Date.now(),hideMasuk:lamaK?!!lamaK.hideMasuk:false,hideHutang:lamaK?!!lamaK.hideHutang:false});
    const dn=angka($('kAwal').value);
    if(baru&&dn)await tulis('masuk',{id:acak(),kantong:id,tgl:hariWIB(Date.now()),ket:$('kCat').value.trim()||'Dana awal',nominal:dn,dibuat:Date.now()});
    tutupSheet();
    await muat();
    if(baru)buka(id);
  }catch(x){setStatus('Gagal menyimpan: '+x.message);tutupSheet()}
};

konfirmasi($('kHapus'),async()=>{
  const id=aktif,k=kAktif(),n=nota.slice(),p=potong.slice(),m=masuk.slice();
  if(!k)return;
  await tulis('kantong',{id,nama:k.nama,awal:k.awal??null,dibuat:k.dibuat||0,hapus:true});
  for(const x of n){await hapus('nota',x.id);try{await hapus('files',x.fileId)}catch(e){}}
  for(const x of p)await hapus('potong',x.id);
  for(const x of m)await hapus('masuk',x.id);
  tutupSheet();
  keRumah();
  await muat();
});

$('fNama').onsubmit=async e=>{
  e.preventDefault();
  if(!edit)return;
  const ket=$('eNama').value.trim();
  try{
    await tulis(edit.koleksi,{...edit.x,ket});
    tutupSheet();
    await muat();
  }catch(x){setStatus('Gagal menyimpan: '+x.message);tutupSheet()}
};

$('fNota').onsubmit=async e=>{
  e.preventDefault();
  const P=$('pesan'),f=$('file').files[0]||sharedFile,n=angka($('nominal').value),ket=$('ket').value.trim();
  P.textContent='';
  if(!f||!(f.type?.startsWith('image/')||f.type==='application/pdf'))return P.textContent='Pilih file nota berupa foto atau PDF.';
  if(!ket||!n)return P.textContent='Keterangan dan nominal wajib diisi.';
  if(langsung()&&n>(awal||0)-total())return P.textContent='Nominal melebihi sisa saldo ('+rp((awal||0)-total())+').';
  sibuk=true;render();$('kirim').textContent='Mengunggah…';
  let fileId=null;
  try{
    const blob=f instanceof Blob?new Blob([f],{type:f.type}):f.blob;
    const id=acak();fileId='f-'+id;
    await tulis('files',{id:fileId,tipe:f.type,nama:f.name||'',data:blob});
    await tulis('nota',{id,kantong:aktif,tgl:$('tgl').value,kirim:$('tglK').value,ket,nominal:n,jenis:$('jenis').value,fileId,tipe:f.type,dibuat:Date.now()});
    $('ket').value=$('nominal').value=$('file').value='';
    tutupSheet();
    await muat();
  }catch(x){
    P.textContent='Gagal mengunggah: '+x.message;
    if(fileId)try{await hapus('files',fileId)}catch(y){}
  }
  sibuk=false;$('kirim').textContent='Simpan';render();
};

function isiSelectKantong(sel,kosong){
  sel.textContent='';
  if(kosong){const o=document.createElement('option');o.value='';o.textContent='- Tidak ada -';sel.append(o)}
  semuaKantong().forEach(k=>{
    const o=document.createElement('option');
    o.value=k.id;
    o.textContent=kosong?k.nama:k.nama+' (siap setor '+rp(saldoKantong(k.id))+')';
    sel.append(o);
  });
}

function formHutang(h){
  editH=h||null;
  $('judulH').textContent=h?'Edit Hutang':'Tambah Hutang';
  $('hNama').value=h?.nama||'';
  $('hTotal').value=h?.total?Number(h.total).toLocaleString('id-ID'):'';
  $('hTempo').value=h?.tempo||hariWIB(Date.now());
  isiSelectKantong($('hKantong'),true);
  $('hKantong').value=h?h.kantongId||aktif:(aktif||'');
  $('pesanH').textContent='';
  $('sHutang').classList.remove('hidden');
}

function updateBhInfo(){
  const h=hutang.find(x=>x.id===Number($('bhHutang').value));
  const kId=$('bhKantong').value;
  const sisa=h?(Number(h.total)||0)-(Number(h.bayar)||0):0;
  $('bhInfo').textContent=(h?'Sisa hutang: '+rp(sisa)+' · ':'')+'Cash siap setor: '+rp(saldoKantong(kId));
}

function bukaBayarHutang(hutangId){
  const aktifH=hutang.filter(h=>(!h.kantongId||h.kantongId===aktif)&&(Number(h.total)||0)-(Number(h.bayar)||0)>0);
  const sel=$('bhHutang');sel.textContent='';
  aktifH.forEach(h=>{
    const o=document.createElement('option');
    const sisa=(Number(h.total)||0)-(Number(h.bayar)||0);
    o.value=String(h.id);
    o.textContent=h.nama+' (sisa '+rp(sisa)+')';
    sel.append(o);
  });
  if(hutangId&&aktifH.some(h=>h.id===hutangId))sel.value=String(hutangId);
  isiSelectKantong($('bhKantong'),false);
  const dipilih=aktifH.find(h=>h.id===Number(sel.value));
  if(dipilih?.kantongId)$('bhKantong').value=dipilih.kantongId;
  else if(aktif)$('bhKantong').value=aktif;
  $('bhNominal').value=$('bhCatatan').value=$('pesanBH').textContent='';
  updateBhInfo();
  $('sBayarHutang').classList.remove('hidden');
}

$('btnTambahHutang').onclick=()=>formHutang(null);
$('bhHutang').onchange=()=>{
  const h=hutang.find(x=>x.id===Number($('bhHutang').value));
  if(h?.kantongId)$('bhKantong').value=h.kantongId;
  updateBhInfo();
};
$('bhKantong').onchange=updateBhInfo;

$('fHutang').onsubmit=async e=>{
  e.preventDefault();
  if(sibukH)return;
  const P=$('pesanH');P.textContent='';
  sibukH=true;$('kirimH').disabled=true;
  try{
    const nm=$('hNama').value,tot=angka($('hTotal').value),tmp=$('hTempo').value,kId=$('hKantong').value||null;
    if(editH)await editHutang(editH.id,nm,tot,tmp,kId);
    else await simpanHutang(nm,tot,tmp,kId);
    tutupSheet();
  }catch(x){P.textContent=x.message}
  sibukH=false;$('kirimH').disabled=false;
};

$('fBayarHutang').onsubmit=async e=>{
  e.preventDefault();
  if(sibukH)return;
  const P=$('pesanBH');P.textContent='';
  sibukH=true;$('kirimBH').disabled=true;
  try{
    await bayarHutang($('bhHutang').value,angka($('bhNominal').value),$('bhKantong').value,$('bhCatatan').value);
    tutupSheet();
  }catch(x){P.textContent=x.message}
  sibukH=false;$('kirimBH').disabled=false;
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
    await tulis('potong',{id:acak(),kantong:aktif,tgl:$('tglP').value,nominal:n,ket:$('ketP').value.trim(),notaIds:ids,dibuat:Date.now()});
    $('ketP').value='';tutupSheet();
    await muat();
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
    const k=kAktif();if(!k)return;
    const rows=[
      ['Tanggal','Keterangan','Jenis','Nominal','Dibayar bulan'],
      ...[
        ...nota.map(n=>[n.tgl,n.ket,langsung()?LN():n.jenis,n.nominal,langsung()?'':periode(tglKirim(n))]),
        ...potong.map(p=>[p.tgl,p.ket,'Potongan',p.nominal,p.tgl.slice(0,7)]),
        ...masuk.map(m=>[m.tgl,m.ket,'Saldo masuk',m.nominal,''])
      ].sort((a,b)=>String(a[0]).localeCompare(String(b[0])))
    ];
    const slug=k.nama.replace(/[^\w]+/g,'-').toLowerCase()||'kantong';
    await simpanDanBagikan(new Blob(['\ufeff'+rows.map(r=>r.map(q).join(',')).join('\n')],{type:'text/csv;charset=utf-8'}),'mydoit-'+slug+'.csv');
  }catch(e){setStatus('Gagal menyimpan CSV: '+e.message)}
  B.disabled=false;
};

function blobKeBase64(b){return new Promise((res,rej)=>{const r=new FileReader();r.onload=()=>res(String(r.result).split(',')[1]||'');r.onerror=()=>rej(r.error);r.readAsDataURL(b)})}
function base64KeBlob(b64,tipe){const s=atob(b64),u=new Uint8Array(s.length);for(let i=0;i<s.length;i++)u[i]=s.charCodeAt(i);return new Blob([u],{type:tipe||'application/octet-stream'})}
$('btnBackup').onclick=async()=>{
  const B=$('btnBackup');B.disabled=true;
  try{
    const [cfg,ks,ns,ps,ms,fs,hs]=await Promise.all([getAll('config'),getAll('kantong'),getAll('nota'),getAll('potong'),getAll('masuk'),getAll('files'),getAll('hutang')]);
    const files=[];for(const f of fs)files.push({id:f.id,tipe:f.tipe,nama:f.nama,data:await blobKeBase64(f.data)});
    const data={versi:5,dibuat:new Date().toISOString(),config:cfg,kantong:ks,nota:ns,potong:ps,masuk:ms,hutang:hs,files};
    await simpanDanBagikan(new Blob([JSON.stringify(data)],{type:'application/json'}),'mydoit-backup-'+iso(new Date())+'.json',true);
  }catch(e){setStatus('Gagal backup: '+e.message)}
  B.disabled=false;
};
$('btnRestore').onclick=()=>$('fileRestore').click();
$('fileRestore').onchange=async()=>{
  const f=$('fileRestore').files[0];$('fileRestore').value='';if(!f)return;
  let data;
  try{data=JSON.parse(await f.text())}catch(e){alert('File backup tidak valid.');return}
  if(!data||!Array.isArray(data.nota)||!Array.isArray(data.potong)||!Array.isArray(data.files)||!Array.isArray(data.config)){alert('File backup tidak dikenali.');return}
  if(!confirm('Restore akan MENIMPA semua data saat ini: kantong, saldo awal, saldo masuk, nota, potongan, hutang, dan file nota. Lanjutkan?'))return;
  try{
    await Promise.all(STORES.map(kosongkan));
    for(const c of data.config)await tulis('config',c);
    if(Array.isArray(data.kantong))for(const k of data.kantong){
      const d=Number(data.versi)<5?(k.id==='beasiswa'):false;
      await tulis('kantong',{...k,hideMasuk:k.hideMasuk??d,hideHutang:k.hideHutang??d});
    }
    for(const n of data.nota)await tulis('nota',n);
    for(const p of data.potong)await tulis('potong',p);
    if(Array.isArray(data.masuk))for(const m of data.masuk)await tulis('masuk',m);
    if(Array.isArray(data.hutang))for(const h of data.hutang)await tulis('hutang',h);
    for(const f of data.files)await tulis('files',{id:f.id,tipe:f.tipe,nama:f.nama,data:base64KeBlob(f.data,f.tipe)});
    keRumah();
    await muat();
    setStatus('Restore selesai.');
  }catch(e){setStatus('Gagal restore: '+e.message)}
};

async function bacaFileShare(payload){
  if(!payload||!payload.cachePath)return null;
  const tipe=payload.mimeType||'';
  if(!(tipe.startsWith('image/')||tipe==='application/pdf'))throw new Error('Hanya foto atau PDF yang didukung.');
  const F=window.Capacitor?.Plugins?.Filesystem;
  if(!F)throw new Error('Plugin Filesystem tidak tersedia.');
  const res=await F.readFile({path:payload.cachePath,directory:'CACHE'});
  const blob=res.data instanceof Blob?res.data:base64KeBlob(String(res.data||''),tipe);
  return{name:payload.name||'nota-bagikan',type:tipe,blob,cachePath:payload.cachePath};
}

const shareAntre=[];

function tampilkanNotaDariShare(item){
  sharedFile=item;
  $('file').value='';
  fileInputRequired(false);
  $('fileShareInfo').textContent='Lampiran diterima: '+item.name+' ('+item.type+')';
  $('fileShareInfo').classList.remove('hidden');
  $('pesan').textContent='';
  $('sNota').classList.remove('hidden');
}

function prosesAntreShare(){
  if(!siap||sharedFile||!shareAntre.length)return;
  const item=shareAntre.shift();
  const semua=semuaKantong();
  if(aktif&&kAktif()){
    tampilkanNotaDariShare(item);
    return;
  }
  if(semua.length===1){
    buka(semua[0].id);
    tampilkanNotaDariShare(item);
    return;
  }
  sharedFile=item;
  $('sharePilihInfo').textContent='Lampiran: '+item.name+' ('+item.type+'). Pilih kantong tujuan:';
  const L=$('listPilihKantong');L.textContent='';
  semua.forEach(k=>{
    const b=el('button','kartu');
    const md=modal(k);
    b.append(el('span','','Saldo '+k.nama),el('b','',md==null?'Belum diisi':rp(md-keluar(k))));
    b.onclick=()=>{
      const picked=sharedFile;
      sharedFile=null;
      $('sPilihKantong').classList.add('hidden');
      buka(k.id);
      if(picked)tampilkanNotaDariShare(picked);
    };
    L.append(b);
  });
  $('sPilihKantong').classList.remove('hidden');
}

async function tanganiShare(payload){
  try{
    const item=await bacaFileShare(payload);
    if(!item)return;
    shareAntre.push(item);
    prosesAntreShare();
  }catch(e){
    setStatus('Gagal menerima file bagikan: '+e.message);
  }
}

async function muatShareTertunda(){
  const S=window.Capacitor?.Plugins?.ShareReceiver;
  if(!S)return;
  try{
    await S.addListener('shareReceived',data=>{if(siap)tanganiShare(data)});
    let p=await S.consumePendingShare();
    while(p&&p.cachePath){
      await tanganiShare(p);
      p=await S.consumePendingShare();
    }
  }catch(e){setStatus('Gagal memeriksa file bagikan: '+e.message)}
}

(async()=>{
  try{
    db=await bukaDb();
    await muat();
    await muatShareTertunda();
  }catch(e){setStatus('Gagal memuat: '+e.message)}
})();
