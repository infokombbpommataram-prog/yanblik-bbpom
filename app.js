if (sessionStorage.getItem('yanblik_auth') !== '1') location.replace('login.html');

const FIELDS = ['tglLayanan','nama','jenisKelamin','instansi','jenisPerusahaan','alamat','email','negara','provinsi','kotaKab','noTelp','noFax','pekerjaan','usia','namaDagang','namaGenerik','pabrik','noReg','noBatch','alamatProduk','kotaProduk','negaraProduk','provinsiProduk','tglKadaluarsa','diperolehDi','tglDiperoleh','tglDigunakan','isuTopik','isiLayanan','petugasPenerima','jenisLayanan','jenisKomoditi','layananMelalui','sumberData','shift','klasifikasi','subKlasifikasi','perluRujuk','rujukan1','sla1','rujukan2','sla2','rujukan3','sla3','rujukan4','sla4','rujukan5','sla5','jawaban','keterangan','namaPetugasInput','namaPenjawab','dijawabMelalui'];

let isBusy = false;

function logout(){ sessionStorage.removeItem('yanblik_auth'); location.replace('login.html'); }

function localDateIso(){
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

function toInputDate(val){
  if (!val) return localDateIso();
  const m = String(val).match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})/);
  return m ? `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}` : localDateIso();
}

// text/plain agar request tanpa preflight CORS ke GAS
async function gasPost(body){
  const r = await fetch(GAS_URL, { method:'POST', headers:{'Content-Type':'text/plain'}, body:JSON.stringify(body) });
  return r.json();
}

function renderQuota(q){
  const el = document.getElementById('quotaBadge');
  const btn = document.getElementById('btnAnalyze');
  if (!el || !btn) return;
  el.innerHTML = 'Kuota AI: <b>' + q.rpmUsed + '/' + q.rpmLimit + '/mnt • ' + q.rpdUsed + '/' + q.rpdLimit + '/hari</b>';
  const empty = q.rpmLeft === 0 || q.rpdLeft === 0;
  btn.disabled = empty;
  if (empty) btn.textContent = q.rpdLeft === 0 ? 'Kuota harian habis — pakai isi manual' : 'Kuota menit habis — coba lagi sebentar';
  else btn.textContent = 'Analisis transkrip';
}

async function refreshQuota(){
  if (document.hidden) return;
  try {
    const r = await fetch(GAS_URL + '?action=quota');
    const j = await r.json();
    if (j.ok) renderQuota(j.quota);
  } catch (e) { /* badge tetap apa adanya */ }
}

async function processAnalysis(){
  if (isBusy) return;
  const text = document.getElementById('transcriptInput').value.trim();
  if (!text) { alert('Harap masukkan teks transkrip percakapan!'); return; }
  isBusy = true;
  showLoading('Gemini sedang membaca transkrip & mengidentifikasi 53 kolom data...');
  try {
    const j = await gasPost({ action:'analyze', transcript:text });
    if (j.quota) renderQuota(j.quota);
    if (!j.ok && j.error === 'quota') {
      hideLoading('stepInput');
      alert(j.reason === 'rpd' ? 'Kuota harian habis (20/20). Pakai tombol isi manual.' : `Kuota menit habis. Coba lagi ${j.retryAfterSec||60} detik.`);
      return;
    }
    if (!j.ok) throw new Error(j.error || 'Gagal analisis');
    fillForm(j.data);
  } catch (err) {
    hideLoading('stepInput');
    alert('Error: ' + err.message);
  } finally {
    isBusy = false;
  }
}

function fillForm(data){
  hideLoading('stepReview');
  FIELDS.forEach(f => {
    const el = document.getElementById(f);
    if (!el) return;
    el.value = f === 'tglLayanan' ? toInputDate(data && data[f]) : ((data && data[f]) || '');
  });
  window.scrollTo(0, 0);
}

function showManualForm(){
  const form = document.getElementById('reviewForm');
  if (form) form.reset();
  document.getElementById('stepInput').classList.add('d-none');
  document.getElementById('stepReview').classList.remove('d-none');
  document.getElementById('tglLayanan').value = localDateIso();
  const lm = document.getElementById('layananMelalui');
  const dm = document.getElementById('dijawabMelalui');
  const pr = document.getElementById('perluRujuk');
  if (lm && !lm.value) lm.value = 'WhatsApp';
  if (dm && !dm.value) dm.value = 'WhatsApp';
  if (pr && !pr.value) pr.value = 'Tidak';
  window.scrollTo(0, 0);
}

async function submitToSheet(){
  if (isBusy) return;
  const formData = {};
  FIELDS.forEach(f => { const el = document.getElementById(f); formData[f] = el ? el.value.trim() : ''; });
  // input date HTML selalu ISO; kirim slash agar seragam dengan Sheets.
  if (/^\d{4}-\d{2}-\d{2}$/.test(formData.tglLayanan || '')) formData.tglLayanan = formData.tglLayanan.replace(/-/g, '/');
  isBusy = true;
  showLoading("Sedang menyimpan data ke sheet 'Lembar Kerja'...");
  try {
    const j = await gasPost({ action:'save', formData });
    if (!j.ok) throw new Error(j.error || 'Gagal simpan');
    sessionStorage.removeItem('yanblik_dash_cache');
    alert(j.message || 'Tersimpan.');
    document.getElementById('transcriptInput').value = '';
    const form = document.getElementById('reviewForm');
    if (form) form.reset();
    hideLoading('stepInput');
  } catch (err) {
    hideLoading('stepReview');
    alert('Error: ' + err.message);
  } finally {
    isBusy = false;
  }
}

function resetToInput(){
  document.getElementById('stepReview').classList.add('d-none');
  document.getElementById('stepInput').classList.remove('d-none');
}

function showLoading(t){
  document.getElementById('stepInput').classList.add('d-none');
  document.getElementById('stepReview').classList.add('d-none');
  document.getElementById('loadingText').innerText = t;
  document.getElementById('loading').classList.remove('d-none');
}

function hideLoading(showStepId){
  document.getElementById('loading').classList.add('d-none');
  if (showStepId) document.getElementById(showStepId).classList.remove('d-none');
}

refreshQuota();
setInterval(refreshQuota, 30000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshQuota(); });
