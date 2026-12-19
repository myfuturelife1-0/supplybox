import {db, shell, esc, money, date, effectivePlan, rpc, busy, message, errorText, statusNames} from './app.js';
shell();
const root = document.querySelector('#admin-root');
let session = null, generation = 0;
const feedback = () => root.querySelector('#feedback');
function flash(t,err=false) { if (feedback()) message(feedback(),t,err); }
function frame(content) {
  root.innerHTML = `<div class="page-title"><span class="eyebrow dark">SUPPLYBOX · GESTION</span><h1>Administration</h1>
    <p class="muted">Suivi des boutiques et des paiements.</p></div><p id="feedback" class="notice" role="status" hidden></p>${content}`;
}
function login() {
  frame(`<form class="panel stack form-narrow" data-form="login"><h2>Connexion administrateur</h2>
    <label>Adresse e-mail<input type="email" name="email" autocomplete="email" required></label>
    <label>Mot de passe<input type="password" name="password" autocomplete="current-password" required></label>
    <button class="primary">Se connecter</button></form>`);
}
function show(data) {
  const requests = data.requests || [], merchants = data.merchants || [], s = data.settings || {};
  const revenue = requests.filter(r => ['approved','refund_requested'].includes(r.status)).reduce((n,r) => n + r.amount,0);
  const pending = requests.filter(r => ['pending','refund_requested'].includes(r.status));
  const action = (r,a,label,cls='secondary') => `<button class="${cls}" data-action="review" data-id="${esc(r.id)}" data-review="${a}">${label}</button>`;
  frame(`<div class="row" style="margin-bottom:16px"><button class="secondary" data-action="logout">Déconnexion</button>
    <button class="secondary" data-action="refresh">Actualiser</button></div>
    <div class="plans"><div class="plan"><span class="muted">Paiements validés hors remboursements</span><strong class="price">${money(revenue)}</strong></div>
    <div class="plan"><span class="muted">Boutiques</span><strong class="price">${merchants.length}</strong></div>
    <div class="plan"><span class="muted">Demandes à traiter</span><strong class="price">${pending.length}</strong></div></div>
    <section class="panel"><h2>Coordonnées de paiement</h2><p class="muted">Numéros qui recevront les paiements des marchands. Laissez vide pour désactiver un réseau.</p>
    <form class="stack" data-form="settings"><div class="split">
    <label>T-Money (+228)<input name="tmoney" type="tel" pattern="[0-9]{8}" maxlength="8" value="${esc(s.tmoney)}"></label>
    <label>Flooz (+228)<input name="flooz" type="tel" pattern="[0-9]{8}" maxlength="8" value="${esc(s.flooz)}"></label></div>
    <button class="primary">Enregistrer</button></form></section>
    <section class="panel"><h2>Demandes à traiter</h2>
    <p class="notice">Vérifiez la réception effective des fonds dans votre compte Mobile Money avant de valider. Pour un remboursement, effectuez le transfert avant de le marquer comme remboursé.</p>
    ${pending.length ? pending.map(r => `<div class="item"><strong>${esc(r.store_name)} · ${esc(r.plan)} · ${money(r.amount)}</strong>
      <p class="muted">${esc(statusNames[r.status])} · ${esc(r.provider)} · Référence ${esc(r.reference)} · ${date(r.created_at)}</p>
      <p class="muted">WhatsApp : +228 ${esc(r.whatsapp)}</p><div class="actions">
      ${r.status === 'pending' ? action(r,'approve','Confirmer le paiement','primary') + action(r,'reject','Refuser','secondary danger')
        : action(r,'refund','Marquer remboursé','primary') + action(r,'deny_refund','Refuser la demande','secondary danger')}</div></div>`).join('') : '<p class="muted">Aucune demande en attente.</p>'}</section>
    <section class="panel"><h2>Historique</h2>${requests.length ? requests.map(r =>
      `<div class="item"><strong>${esc(r.store_name)} · ${esc(r.plan)} · ${money(r.amount)}</strong><p class="muted">${date(r.created_at)} · ${esc(statusNames[r.status])}</p></div>`).join('') : '<p class="muted">Aucun paiement.</p>'}</section>
    <section class="panel"><h2>Boutiques</h2>${merchants.length ? merchants.map(m =>
      `<div class="item"><strong>${esc(m.store_name)}</strong><p class="muted">${esc(m.quarter)} · +228 ${esc(m.whatsapp)} · ${esc(effectivePlan(m))} · ${m.product_count} articles</p></div>`).join('') : '<p class="muted">Aucune boutique.</p>'}</section>`);
}
async function refresh() {
  const g = ++generation;
  if (!session) { login(); return; }
  try { const data = await rpc('sb_admin_snapshot'); if (g === generation) show(data); }
  catch (e) {
    if (g !== generation) return;
    frame('<section class="panel"><p>Accès administrateur indisponible pour ce compte.</p><button class="secondary" data-action="logout">Déconnexion</button> <button class="secondary" data-action="refresh">Réessayer</button></section>');
    flash(errorText(e),true);
  }
}
root.addEventListener('submit', e => {
  e.preventDefault(); const form = e.target, fd = new FormData(form);
  busy(form,async () => {
    if (form.dataset.form === 'login') {
      const {error} = await db.auth.signInWithPassword({email:fd.get('email'),password:fd.get('password')});
      if (error) throw error;
    } else {
      await rpc('sb_admin_config',{p_tmoney:fd.get('tmoney'),p_flooz:fd.get('flooz')});
      await refresh(); flash('Coordonnées enregistrées.');
    }
  },feedback());
});
root.addEventListener('click',async e => {
  const b = e.target.closest('[data-action]'); if (!b) return;
  try {
    if (b.dataset.action === 'logout') { const {error} = await db.auth.signOut(); if (error) throw error; }
    else if (b.dataset.action === 'refresh') await refresh();
    else if (b.dataset.action === 'review') {
      const a = b.dataset.review;
      const prompts = {approve:'Confirmez-vous avoir reçu ce paiement ?', reject:'Refuser cette demande de paiement ?',
        refund:'Confirmez-vous avoir déjà remboursé le marchand ?',deny_refund:'Refuser ce remboursement ?'};
      if (!confirm(prompts[a])) return;
      b.disabled = true;
      try { await rpc('sb_admin_review',{p_id:b.dataset.id,p_action:a}); await refresh(); flash('Demande mise à jour.'); }
      finally { b.disabled = false; }
    }
  } catch (err) { flash(errorText(err),true); }
});
db.auth.onAuthStateChange((event,s) => {
  if (['INITIAL_SESSION','SIGNED_IN','SIGNED_OUT'].includes(event)) { session = s; setTimeout(refresh,0); }
});
