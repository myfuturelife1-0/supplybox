import {db, shell, esc, money, imageUrl, message, errorText} from './app.js';
shell();
const $ = id => document.getElementById(id);
let products = [];
function card(p) {
  const url = imageUrl(p.image);
  const wa = /^\d{8}$/.test(p.whatsapp || '') ? '228' + p.whatsapp : '';
  const text = encodeURIComponent('Bonjour, votre article « ' + p.title + ' » sur SupplyBox m’intéresse. Est-il disponible ?');
  return `<article class="product">
    ${url ? `<img src="${esc(url)}" alt="" loading="lazy">` : '<div class="notice">Sans photo</div>'}
    <div class="product-body">
      <div class="row"><span class="badge ${p.plan_type === 'VIP' ? 'vip' : ''}">${esc(p.plan_type === 'FREE' ? 'Boutique' : p.plan_type)}</span><span class="muted">${esc(p.quarter)}</span></div>
      <h3>${esc(p.title)}</h3><span class="muted">${esc(p.store_name)}</span>
      <span class="price">${money(p.price)}</span>
      ${wa ? `<a class="btn" href="https://wa.me/${wa}?text=${text}" target="_blank" rel="noopener noreferrer">Contacter sur WhatsApp ↗</a>` : ''}
    </div></article>`;
}
function options(id, values) {
  const select = $(id), previous = select.value;
  while (select.options.length > 1) select.remove(1);
  [...new Set(values.filter(Boolean))].sort((a,b) => a.localeCompare(b,'fr')).forEach(v => select.add(new Option(v,v)));
  if ([...select.options].some(o => o.value === previous)) select.value = previous;
}
function render() {
  const q = $('search').value.trim().toLocaleLowerCase('fr');
  const quarter = $('quarter').value, category = $('category').value;
  const filtered = products.filter(p => (!quarter || p.quarter === quarter) && (!category || p.category === category)
    && [p.title,p.store_name,p.description].some(v => String(v || '').toLocaleLowerCase('fr').includes(q)));
  $('count').textContent = filtered.length + ' article' + (filtered.length === 1 ? '' : 's');
  const vip = !q && !quarter && !category ? filtered.filter(p => p.plan_type === 'VIP').slice(0,4) : [];
  $('vip-section').hidden = !vip.length;
  $('vip-grid').innerHTML = vip.map(card).join('');
  const ranked = [...filtered].sort((a,b) => ({VIP:2,PRO:1}[b.plan_type] || 0) - ({VIP:2,PRO:1}[a.plan_type] || 0));
  $('product-grid').innerHTML = ranked.map(card).join('');
  message($('market-status'), filtered.length ? '' : 'Aucun article pour le moment. Modifiez vos filtres ou revenez bientôt.');
}
async function load() {
  try {
    let rows = [];
    for (let start = 0; ; start += 1000) {
      const {data,error} = await db.from('sb_catalog').select('*').order('created_at',{ascending:false}).order('id').range(start,start+999);
      if (error) throw error;
      rows.push(...data);
      if (data.length < 1000) break;
    }
    products = rows;
    options('quarter',rows.map(p => p.quarter));
    options('category',rows.map(p => p.category));
    render();
  } catch (e) { message($('market-status'),'Catalogue indisponible : ' + errorText(e),true); }
}
['search','quarter','category'].forEach(id => $(id).addEventListener(id === 'search' ? 'input' : 'change',render));
load();
