import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';

// La clé publique est conçue pour le navigateur. Les droits sont contrôlés par RLS.
export const db = createClient(
  'https://btkvexlwkxobuylycnug.supabase.co',
  'sb_publishable_SsmIsG5aQF9xK3TRZRCdVw_WaQjmlhk'
);
export const support = '22892485866';
export const money = n => new Intl.NumberFormat('fr-FR').format(Number(n)) + ' FCFA';
export const date = s => s ? new Intl.DateTimeFormat('fr-FR', {dateStyle:'medium'}).format(new Date(s)) : '—';
export const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const imageUrl = s => typeof s === 'string' && /^(https:\/\/|data:image\/(jpeg|png|webp);base64,)/i.test(s) ? s : '';
export const statusNames = {pending:'À vérifier', approved:'Activé', rejected:'Refusé', refund_requested:'Remboursement demandé', refunded:'Remboursé'};
export const effectivePlan = m => m?.plan_expires_at && new Date(m.plan_expires_at) > new Date() && ['PRO','VIP'].includes(m.plan_type) ? m.plan_type : 'FREE';
export async function rpc(name, args = {}) {
  const {data,error} = await db.rpc(name,args);
  if (error) throw error;
  return data;
}
export function message(el, text, error = false) {
  el.textContent = text;
  el.className = 'notice' + (error ? ' error' : '');
  el.hidden = !text;
}
export function errorText(e) {
  const msg = e?.message || 'Une erreur est survenue.';
  if (/duplicate key|unique constraint/i.test(msg)) return 'Cette référence ou demande existe déjà.';
  if (/Invalid login credentials/i.test(msg)) return 'Adresse e-mail ou mot de passe incorrect.';
  if (/Email not confirmed/i.test(msg)) return 'Confirmez votre adresse e-mail avant de vous connecter.';
  if (/fetch|network/i.test(msg)) return 'Connexion au service impossible. Réessayez plus tard.';
  return msg;
}
export function shell() {
  const page = document.body.dataset.page;
  const link = (id, href, label) => `<a href="${href}" ${page === id ? 'aria-current="page"' : ''}>${label}</a>`;
  document.querySelector('#site-header').innerHTML = `<nav class="wrap nav" aria-label="Navigation principale">
    <a class="brand" href="index.html"><span class="mark">SB</span>SupplyBox <small>TG</small></a>
    <div class="navlinks">${link('market','index.html','Catalogue')}${link('merchant','supplybox_merchant_app.html','Marchands')}</div>
  </nav>`;
  document.querySelector('#site-footer').innerHTML = `<div class="wrap foot"><span>SupplyBox Togo · Marché local</span>
    <span><a href="https://wa.me/${support}" target="_blank" rel="noopener noreferrer">Support WhatsApp</a> ·
    <a href="supplybox_admin_dashboard.html">Administration</a></span></div>`;
}
export async function busy(form, task, notice) {
  const buttons = [...form.querySelectorAll('button')];
  buttons.forEach(b => b.disabled = true);
  try { await task(); } catch (e) { message(notice,errorText(e),true); }
  finally { buttons.forEach(b => b.disabled = false); }
}
