import {db, shell, esc, money, date, imageUrl, effectivePlan, rpc, busy, message, errorText, statusNames} from './app.js';
shell();
const root = document.querySelector('#merchant-root');
const quarters = ['Déckon','Adidogomé','Hedzranawoé','Tokoin','Agbalépédou','Kodjoviakopé','Bè','Autre'];
const categories = ['Électronique','Mode & Vêtements','Maison & Électroménager','Beauté & Santé','Alimentation','Services','Autres'];
const opts = (arr,selected) => arr.map(v => `<option ${v === selected ? 'selected' : ''}>${esc(v)}</option>`).join('');
let session = null, profile = null, products = [], requests = [], payment = {}, authMode = 'login', editing = null, payPlan = '', recovery = false, generation = 0;
const notice = () => root.querySelector('#feedback');
function flash(text, error = false) { if (notice()) message(notice(),text,error); }
function frame(title, subtitle, content) {
  root.innerHTML = `<div class="page-title"><span class="eyebrow dark">ESPACE MARCHAND</span><h1>${esc(title)}</h1><p class="muted">${esc(subtitle)}</p></div>
    <p id="feedback" class="notice" role="status" hidden></p>${content}`;
}
function authView() {
  if (recovery) {
    frame('Nouveau mot de passe','Choisissez un mot de passe pour votre compte.',
      `<form class="panel stack form-narrow" data-form="password"><label>Mot de passe<input name="password" type="password" minlength="8" required autocomplete="new-password"></label><button class="primary">Enregistrer</button></form>`);
    return;
  }
  const signup = authMode === 'signup', reset = authMode === 'reset';
  frame(signup ? 'Créer un compte' : reset ? 'Réinitialiser le mot de passe' : 'Bienvenue dans votre espace',
    'Publiez vos articles et gérez la visibilité de votre boutique.',
    `<section class="panel form-narrow">
      <div class="tabs"><button class="secondary ${authMode === 'login' ? 'active' : ''}" data-action="login">Connexion</button>
      <button class="secondary ${signup ? 'active' : ''}" data-action="signup">Inscription</button></div>
      <form class="stack" data-form="auth">
        <label>Adresse e-mail<input name="email" type="email" required autocomplete="email"></label>
        ${reset ? '' : `<label>Mot de passe<input name="password" type="password" required minlength="8" autocomplete="${signup ? 'new-password' : 'current-password'}"></label>`}
        <button class="primary">${signup ? 'Créer mon compte' : reset ? 'Envoyer le lien' : 'Se connecter'}</button>
      </form>
      ${authMode === 'login' ? '<button class="secondary" data-action="reset" style="margin-top:12px">Mot de passe oublié</button>' : ''}
    </section>`);
}
function profileForm() {
  return `<form class="stack" data-form="profile">
    <label>Nom de la boutique<input name="name" minlength="2" maxlength="100" required value="${esc(profile?.store_name)}"></label>
    <div class="split"><label>WhatsApp commercial (+228)<input name="whatsapp" type="tel" pattern="[0-9]{8}" maxlength="8" required placeholder="XXXXXXXX" value="${esc(profile?.whatsapp)}"></label>
    <label>Quartier<select name="quarter">${opts([...new Set([...quarters,...(profile?.quarter ? [profile.quarter] : [])])],profile?.quarter)}</select></label></div>
    <p class="muted">Votre numéro commercial sera visible sur les annonces.</p>
    <button class="primary">Enregistrer la boutique</button></form>`;
}
function productForm() {
  const p = products.find(x => x.id === editing);
  return `<form class="stack" data-form="product">
    <label>Titre<input name="title" required minlength="2" maxlength="120" value="${esc(p?.title)}"></label>
    <div class="split"><label>Prix en FCFA<input name="price" type="number" min="1" max="100000000" step="1" required value="${esc(p?.price)}"></label>
    <label>Catégorie<select name="category">${opts([...new Set([...categories,...(p?.category ? [p.category] : [])])],p?.category)}</select></label></div>
    <label>Description<textarea name="description" maxlength="2000">${esc(p?.description)}</textarea></label>
    <label>Photo depuis votre appareil<input name="file" type="file" accept="image/jpeg,image/png,image/webp"></label>
    <label>Ou lien HTTPS de la photo<input name="url" type="url" placeholder="https://…" value="${esc(p?.image?.startsWith('https://') ? p.image : '')}"></label>
    ${p ? '<p class="muted">Sans nouvelle photo, la photo actuelle sera conservée.</p>' : ''}
    <div class="actions"><button class="primary">${p ? 'Enregistrer les modifications' : 'Publier l’article'}</button><button type="button" class="secondary" data-action="cancel-product">Annuler</button></div>
  </form>`;
}
function payForm() {
  const providers = ['tmoney','flooz'].filter(k => payment[k]);
  if (!providers.length) return '<p class="notice">Les coordonnées de paiement ne sont pas encore configurées. Contactez le support.</p>';
  return `<form class="stack" data-form="payment">
    <h3>Demander le Pass ${esc(payPlan)} · ${money(payPlan === 'PRO' ? 3000 : 8000)}</h3>
    <label>Réseau<select name="provider" id="provider">${providers.map(k => `<option value="${k}">${k === 'tmoney' ? 'T-Money' : 'Flooz'}</option>`).join('')}</select></label>
    <p class="notice" id="payment-instructions">Envoyez ${money(payPlan === 'PRO' ? 3000 : 8000)} au numéro ${esc(payment[providers[0]])}, puis saisissez la référence reçue. Le Pass sera activé après vérification du paiement.</p>
    <label>Référence de transaction<input name="reference" minlength="6" maxlength="80" pattern="[A-Za-z0-9-]{6,80}" required placeholder="Référence du reçu"></label>
    <div class="actions"><button class="primary">Soumettre pour vérification</button><button type="button" class="secondary" data-action="cancel-pay">Annuler</button></div>
  </form>`;
}
function dashboard() {
  const plan = effectivePlan(profile), pending = requests.some(r => r.status === 'pending');
  const active = requests.find(r => r.id === profile.active_request_id);
  frame(profile.store_name,'Gérez votre boutique, vos articles et votre Pass.',
    `<div class="row" style="margin-bottom:16px"><span class="badge ${plan === 'VIP' ? 'vip' : ''}">Pass ${plan}</span>
    ${plan !== 'FREE' ? `<span class="muted">Actif jusqu’au ${date(profile.plan_expires_at)}</span>` : ''}
    <button class="secondary" data-action="logout">Déconnexion</button></div>
    <section class="panel"><details><summary>Modifier les informations de la boutique</summary><div style="margin-top:14px">${profileForm()}</div></details></section>
    <h2 style="margin-bottom:12px">Pass de visibilité</h2>
    <div class="plans">
      <article class="plan"><span class="badge">BASIC</span><h3>Gratuit</h3><p class="muted">5 articles maximum</p><p>Visibilité standard</p></article>
      ${[['PRO',3000,'Badge PRO et priorité dans le catalogue'],['VIP',8000,'Badge VIP et mise en avant à la une']].map(([p,price,desc]) =>
        `<article class="plan ${p === 'VIP' ? 'feature' : ''}"><span class="badge ${p === 'VIP' ? 'vip' : ''}">${p}</span>
        <h3>${money(price)} / 30 jours</h3><p class="muted">Articles illimités · ${desc}</p>
        <button class="primary" data-action="pay" data-plan="${p}" ${plan !== 'FREE' || pending ? 'disabled' : ''}>Choisir ${p}</button></article>`).join('')}
    </div>
    ${payPlan ? `<section class="panel">${payForm()}</section>` : ''}
    ${active?.status === 'approved' && new Date(active.approved_at).getTime() + 7*86400000 > Date.now()
      ? '<button class="secondary danger" data-action="refund">Demander un remboursement sous 7 jours</button>' : ''}
    ${requests.length ? `<section class="panel"><h3>Historique des paiements</h3>${requests.map(r =>
      `<div class="item"><strong>${esc(r.plan)} · ${money(r.amount)}</strong><p class="muted">${date(r.created_at)} · ${esc(statusNames[r.status])}</p></div>`).join('')}</section>` : ''}
    <section class="panel"><div class="section-heading"><h2>Mes articles</h2><span class="pill">${products.length}${plan === 'FREE' ? ' / 5' : ''}</span></div>
    <button class="primary" data-action="add" ${plan === 'FREE' && products.length >= 5 ? 'disabled' : ''}>Ajouter un article</button>
    ${editing !== null ? `<div class="panel" style="margin-top:14px">${productForm()}</div>` : ''}
    <div style="margin-top:12px">${products.length ? products.map(p => `<div class="item row">
      ${imageUrl(p.image) ? `<img src="${esc(imageUrl(p.image))}" alt="">` : ''}
      <div class="grow"><strong>${esc(p.title)}</strong><p class="muted">${money(p.price)} · ${esc(p.category)}</p></div>
      <div class="actions"><button class="secondary" data-action="edit" data-id="${esc(p.id)}">Modifier</button>
      <button class="secondary danger" data-action="delete" data-id="${esc(p.id)}">Supprimer</button></div></div>`).join('') : '<p class="muted">Aucun article publié.</p>'}</div></section>`);
  const provider = root.querySelector('#provider');
  provider?.addEventListener('change', () => {
    root.querySelector('#payment-instructions').textContent = `Envoyez ${money(payPlan === 'PRO' ? 3000 : 8000)} au numéro ${payment[provider.value]}, puis saisissez la référence reçue. Le Pass sera activé après vérification du paiement.`;
  });
}
async function refresh() {
  const g = ++generation;
  if (!session || recovery) { authView(); return; }
  try {
    const {data:m,error} = await db.from('merchants').select('*').eq('owner_id',session.user.id).maybeSingle();
    if (error) throw error;
    if (g !== generation) return;
    profile = m;
    if (!m) { frame('Votre boutique','Complétez ces informations pour publier vos articles.',`<section class="panel form-narrow">${profileForm()}<button class="secondary" data-action="logout" style="margin-top:12px">Déconnexion</button></section>`); return; }
    const results = await Promise.all([
      db.from('products').select('*').eq('merchant_id',m.id).order('created_at',{ascending:false}),
      db.from('sb_requests').select('*').eq('merchant_id',m.id).order('created_at',{ascending:false}),
      rpc('sb_payment_options')
    ]);
    if (g !== generation) return;
    for (const r of results.slice(0,2)) if (r.error) throw r.error;
    products = results[0].data; requests = results[1].data; payment = results[2] || {};
    dashboard();
  } catch (e) {
    if (g !== generation) return;
    frame('Espace indisponible','La connexion au service a échoué.','<button class="secondary" data-action="retry">Réessayer</button> <button class="secondary" data-action="logout">Déconnexion</button>');
    flash(errorText(e),true);
  }
}
async function photo(file) {
  if (!['image/jpeg','image/png','image/webp'].includes(file.type) || file.size > 12*1024*1024) throw Error('Choisissez une image JPEG, PNG ou WebP de moins de 12 Mo.');
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1,1200 / Math.max(bitmap.width,bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1,Math.round(bitmap.width*scale)); canvas.height = Math.max(1,Math.round(bitmap.height*scale));
    canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);
    const data = canvas.toDataURL('image/jpeg',0.72);
    if (data.length > 1500000) throw Error('Image trop volumineuse. Choisissez une photo plus petite.');
    return data;
  } finally { bitmap.close(); }
}
root.addEventListener('click', async e => {
  const b = e.target.closest('[data-action]'); if (!b) return;
  const a = b.dataset.action;
  try {
    if (['login','signup','reset'].includes(a)) { authMode = a; authView(); }
    else if (a === 'logout') { await db.auth.signOut(); editing = null; payPlan = ''; }
    else if (a === 'retry') await refresh();
    else if (a === 'add' || a === 'edit' || a === 'cancel-product') {
      editing = a === 'add' ? 'new' : a === 'edit' ? b.dataset.id : null; dashboard();
      root.querySelector('[data-form="product"]')?.scrollIntoView({block:'center'});
    } else if (a === 'delete' && confirm('Supprimer définitivement cet article ?')) {
      const {error} = await db.from('products').delete().eq('id',b.dataset.id).eq('merchant_id',profile.id);
      if (error) throw error; await refresh(); flash('Article supprimé.');
    } else if (a === 'pay' || a === 'cancel-pay') {
      payPlan = a === 'pay' ? b.dataset.plan : ''; dashboard();
    } else if (a === 'refund' && confirm('Envoyer une demande de remboursement de ce Pass ?')) {
      await rpc('sb_request_refund',{p_id:profile.active_request_id}); await refresh(); flash('Demande de remboursement envoyée.');
    }
  } catch (err) { flash(errorText(err),true); }
});
root.addEventListener('submit', e => {
  e.preventDefault();
  const form = e.target, fd = new FormData(form), kind = form.dataset.form;
  busy(form,async () => {
    if (kind === 'auth') {
      const email = String(fd.get('email')), password = String(fd.get('password') || '');
      const result = authMode === 'signup'
        ? await db.auth.signUp({email,password,options:{emailRedirectTo:location.origin + location.pathname}})
        : authMode === 'reset'
          ? await db.auth.resetPasswordForEmail(email,{redirectTo:location.origin + location.pathname})
          : await db.auth.signInWithPassword({email,password});
      if (result.error) throw result.error;
      if (authMode === 'reset' || (authMode === 'signup' && !result.data.session)) flash('Consultez votre e-mail pour continuer.');
    } else if (kind === 'password') {
      const {error} = await db.auth.updateUser({password:fd.get('password')}); if (error) throw error;
      recovery = false; await refresh(); flash('Mot de passe enregistré.');
    } else if (kind === 'profile') {
      await rpc('sb_save_profile',{p_name:fd.get('name'),p_whatsapp:fd.get('whatsapp'),p_quarter:fd.get('quarter')});
      await refresh(); flash('Boutique enregistrée.');
    } else if (kind === 'product') {
      const old = products.find(p => p.id === editing), file = fd.get('file'), url = String(fd.get('url') || '').trim();
      if (url && !/^https:\/\//i.test(url)) throw Error('Le lien de la photo doit utiliser HTTPS.');
      const image = file?.size ? await photo(file) : url || old?.image;
      if (!imageUrl(image)) throw Error('Ajoutez une photo ou un lien HTTPS.');
      const data = {merchant_id:profile.id,title:String(fd.get('title')).trim(),price:Number(fd.get('price')),
        category:fd.get('category'),description:String(fd.get('description')).trim(),image};
      const {merchant_id, ...changes} = data;
      const result = old ? await db.from('products').update(changes).eq('id',old.id).eq('merchant_id',profile.id)
        : await db.from('products').insert(data);
      if (result.error) throw result.error;
      editing = null; await refresh(); flash('Article enregistré dans le catalogue.');
    } else if (kind === 'payment') {
      await rpc('sb_request_pass',{p_plan:payPlan,p_provider:String(fd.get('provider')).toUpperCase(),p_reference:fd.get('reference')});
      payPlan = ''; await refresh(); flash('Demande envoyée. Le Pass sera activé après vérification.');
    }
  },notice());
});
db.auth.onAuthStateChange((event,s) => {
  if (['INITIAL_SESSION','SIGNED_IN','SIGNED_OUT','PASSWORD_RECOVERY'].includes(event)) {
    session = s;
    if (event === 'PASSWORD_RECOVERY') recovery = true;
    if (event === 'SIGNED_OUT') { recovery = false; profile = null; editing = null; payPlan = ''; }
    setTimeout(refresh,0);
  }
});
