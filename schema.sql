-- 1. Table des Marchands (Espace Vendeur)
CREATE TABLE merchants (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()),
    store_name TEXT NOT NULL,
    whatsapp TEXT NOT NULL,
    quarter TEXT NOT NULL, -- Quartier à Lomé (Déckon, Adidogomé, etc.)
    plan_type TEXT DEFAULT 'FREE', -- 'FREE', 'PRO', 'VIP'
    subscription_date TIMESTAMP WITH TIME ZONE,
    refund_deadline TIMESTAMP WITH TIME ZONE,
    refund_requested BOOLEAN DEFAULT false,
    support_contact TEXT DEFAULT '92485866' -- Canal officiel rattaché
);

-- 2. Table des Produits (Publiés par les marchands avec images compressées)
CREATE TABLE products (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()),
    merchant_id UUID REFERENCES merchants(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    price NUMERIC NOT NULL,
    category TEXT NOT NULL,
    image TEXT NOT NULL, -- Image Base64 compressée ou URL
    description TEXT
);

-- 3. Table des Abonnés Push (Pour les notifications VIP sur l'App Client)
CREATE TABLE push_subscriptions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    push_token TEXT UNIQUE NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now())
);

-- 4. Table de Suivi des Demandes et du Canal Officiel (Support / Parrainage)
CREATE TABLE official_support_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()),
    merchant_id UUID REFERENCES merchants(id) ON DELETE CASCADE,
    request_type TEXT NOT NULL, -- 'REFUND', 'SUPPORT', 'PARTNERSHIP'
    status TEXT DEFAULT 'pending', -- 'pending', 'resolved'
    assigned_phone TEXT DEFAULT '92485866' -- Canal officiel de routage
);