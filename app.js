import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js/+esm'

// Configuration propre et correcte de Supabase
const SUPABASE_URL = 'https://btkvexlwkxobuylycnug.supabase.co'
const SUPABASE_ANON_KEY = 'sb_publishable_SsmIsG5aQF9xK3TRZRCdVw_WaQjmlhk'
const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY)

// Canal officiel rattaché
const OFFICIAL_SUPPORT_PHONE = '92485866'

let allProducts = []

// Charger les produits et les marchands depuis Supabase
async function fetchProductsFromSupabase() {
    const { data, error } = await supabase
        .from('products')
        .select(`
            *,
            merchants (
                store_name,
                whatsapp,
                quarter,
                plan_type,
                official_contact
            )
        `)
        .order('created_at', { ascending: false })

    if (error) {
        console.error("Erreur de chargement des produits :", error)
        return
    }

    // Mapper les données pour la grille client
    allProducts = data.map(item => ({
        id: item.id,
        title: item.title,
        price: item.price,
        category: item.category,
        quarter: item.merchants ? item.merchants.quarter : 'Lomé',
        merchant: item.merchants ? item.merchants.store_name : 'Marchand SupplyBox',
        merchantType: item.merchants ? item.merchants.plan_type : 'FREE',
        whatsapp: item.merchants ? item.merchants.whatsapp : OFFICIAL_SUPPORT_PHONE,
        image: item.image,
        description: item.description
    }))

    if (typeof renderVIPCarousel === 'function') renderVIPCarousel()
    if (typeof filterProducts === 'function') filterProducts()
}

// Publication d'un produit par un marchand avec image compressée
async function publishProductToSupabase(productData) {
    const merchantSession = JSON.parse(localStorage.getItem('sb_merchant_session') || '{}')

    if (!merchantSession.id) {
        alert("Veuillez vous connecter à votre compte marchand.")
        return
    }

    const { data, error } = await supabase
        .from('products')
        .insert([
            {
                merchant_id: merchantSession.id,
                title: productData.title,
                price: productData.price,
                category: productData.category,
                image: productData.image,
                description: productData.description
            }
        ])

    if (error) {
        alert("Erreur lors de la publication : " + error.message)
    } else {
        alert("Article publié avec succès sur SupplyBox !")
        fetchProductsFromSupabase()
    }
}

// Envoi d'une demande de support vers le canal officiel 92485866
async function sendSupportRequest(subject) {
    const merchantSession = JSON.parse(localStorage.getItem('sb_merchant_session') || '{}')
    
    const { error } = await supabase
        .from('support_tickets')
        .insert([
            {
                merchant_id: merchantSession.id || null,
                subject: subject,
                assigned_phone: OFFICIAL_SUPPORT_PHONE
            }
        ])

    if (!error) {
        window.open(`https://wa.me/228${OFFICIAL_SUPPORT_PHONE}?text=${encodeURIComponent('Demande de support SupplyBox : ' + subject)}`, '_blank')
    }
}

// Synchronisation temps réel
supabase
  .channel('public:products')
  .on('postgres_changes', { event: '*', schema: 'public', table: 'products' }, payload => {
    fetchProductsFromSupabase()
  })
  .subscribe()

window.addEventListener('DOMContentLoaded', () => {
    fetchProductsFromSupabase()
})