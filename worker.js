// Cloudflare Worker: crea una sesión de Stripe Checkout con todo el carrito.
// La clave secreta de Stripe va en una variable secreta del Worker (STRIPE_SECRET_KEY),
// NUNCA en este archivo ni en la web.

// Páginas autorizadas a llamar a este Worker
const ALLOWED_ORIGINS = [
  'https://lomalort.com',
  'https://www.lomalort.com',
  // Para probar en tu computadora (borra estas dos cuando termines de probar):
  'http://127.0.0.1:5500',
  'http://localhost:5500',
];

// A dónde vuelve el cliente después de pagar / cancelar (ajusta el nombre de tu página de tienda)
const SUCCESS_PATH = '/store.html?paid=1';
const CANCEL_PATH = '/store.html';

// ID de cada producto en la web  ->  ID de precio en Stripe (empieza con price_)
// Se copia desde Stripe: Catálogo de productos > tu producto > sección Precios > copiar ID.
const PRODUCTS = {
  'marcux-desk-mat': 'price_1Ucn4FRzNuUQVhIYZFFfAmL3',
  'don-tuch-backpack': 'price_1UdDJXRzNuUQVhIYuQGLWbD2',
  'don-tuch-black-glossy-mug': 'price_1Ucn6hRzNuUQVhIYEELp4f2F',
  'marcux-cap': 'price_1UcseFRzNuUQVhIYDak6zUNZ',
  'spiriat-backpack': 'price_1UdDChRzNuUQVhIYQiNpCJaq',
};

const MAX_LINES = 20;
const MAX_QTY = 10;

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '';
    const allowed = ALLOWED_ORIGINS.includes(origin);

    const cors = {
      'Access-Control-Allow-Origin': allowed ? origin : ALLOWED_ORIGINS[0],
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Vary': 'Origin',
    };

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: cors });
    }
    if (request.method !== 'POST' || !allowed) {
      return json({ error: 'Not allowed' }, 403, cors);
    }

    // 1) Leer y validar el carrito (los precios NO vienen del navegador, solo ids y cantidades)
    let items;
    try {
      ({ items } = await request.json());
    } catch {
      return json({ error: 'Invalid request' }, 400, cors);
    }
    if (!Array.isArray(items) || items.length === 0 || items.length > MAX_LINES) {
      return json({ error: 'Invalid cart' }, 400, cors);
    }

    const params = new URLSearchParams();
    params.set('mode', 'payment');
    params.set('success_url', origin + SUCCESS_PATH);
    params.set('cancel_url', origin + CANCEL_PATH);

    // Opcional, para productos físicos: pedir dirección de envío.
    // Descomenta y ajusta la lista de países a los que envías.
    // ['US', 'AR', 'MX', 'ES'].forEach((c, i) =>
    //   params.set(`shipping_address_collection[allowed_countries][${i}]`, c));

    for (let i = 0; i < items.length; i++) {
      const { id, qty } = items[i] || {};
      const priceId = PRODUCTS[id];
      if (!priceId || !Number.isInteger(qty) || qty < 1 || qty > MAX_QTY) {
        return json({ error: 'Invalid item' }, 400, cors);
      }
      params.set(`line_items[${i}][price]`, priceId);
      params.set(`line_items[${i}][quantity]`, String(qty));
    }

    // 2) Crear la sesión en Stripe
    const res = await fetch('https://api.stripe.com/v1/checkout/sessions', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + env.STRIPE_SECRET_KEY,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: params,
    });
    const data = await res.json();

    if (!res.ok || !data.url) {
      console.log('Stripe error', JSON.stringify(data));
      return json({ error: 'Could not create checkout' }, 502, cors);
    }
    return json({ url: data.url }, 200, cors);
  },
};

function json(body, status, headers) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...headers, 'Content-Type': 'application/json' },
  });
}
